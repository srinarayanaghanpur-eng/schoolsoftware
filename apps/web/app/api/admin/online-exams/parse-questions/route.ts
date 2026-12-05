import { z } from "zod";
import { createAiClient } from "@/lib/ai/geminiClient";
import {
  generateFallbackText,
  getFallbackProvider,
  isTransientAiError
} from "@/lib/ai/fallbackClient";
import { aiLog } from "@/lib/ai/aiLogger";
import { enforceBodyLimit, json, requireAnyPermission } from "@/lib/apiUtils";
import {
  buildOnlineExamParsePrompt,
  parseGeminiExamJsonResponse
} from "@/lib/onlineExamAiParser";
import { getCacheTtlForFeature, getCachedResponse, setCachedResponse } from "@/lib/quota/cacheManager";
import { checkGeminiQuota, estimateTokens, recordGeminiCall, truncatePrompt } from "@/lib/quota/geminiQuotaGuard";
import { getSchoolId } from "@/lib/schoolScope";

const BINARY_INLINE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp"
]);

const TEXT_MIME_TYPES = new Set([
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json"
]);

const parseQuestionsRequestSchema = z.object({
  rawText: z.string().max(150_000, "Pasted text is too large (max 150,000 characters)").optional().default(""),
  defaultMarks: z.coerce.number().min(1).max(100).optional().default(1),
  autoSolveMissing: z.boolean().optional().default(false),
  subject: z.string().trim().max(120).optional().default(""),
  className: z.string().trim().max(80).optional().default(""),
  file: z
    .object({
      name: z.string().trim().min(1).max(200),
      mimeType: z.string().trim().min(1).max(120),
      dataBase64: z.string().min(1).max(4_200_000, "File exceeds 3 MB upload limit")
    })
    .optional()
});

export async function POST(req: Request) {
  const token = await requireAnyPermission(req, ["exams.create", "exams.edit"]);
  if (!token) {
    return json({ ok: false, error: "Access denied. Exam creation or edit permission required." }, { status: 403 });
  }

  const tooLarge = enforceBodyLimit(req, 4 * 1024 * 1024);
  if (tooLarge) return tooLarge;

  const schoolId = getSchoolId(token);
  const userName = (typeof token.name === "string" && token.name) || "Admin";
  const role = (typeof token.role === "string" && token.role) || "admin";

  try {
    const parsed = parseQuestionsRequestSchema.parse(await req.json());
    let combinedText = parsed.rawText.trim();
    let inlineAttachment: { mimeType: string; data: string } | null = null;

    if (parsed.file) {
      const mime = parsed.file.mimeType.toLowerCase();
      if (BINARY_INLINE_MIME_TYPES.has(mime)) {
        inlineAttachment = { mimeType: mime, data: parsed.file.dataBase64 };
      } else if (TEXT_MIME_TYPES.has(mime)) {
        const decodedText = Buffer.from(parsed.file.dataBase64, "base64").toString("utf8").trim();
        combinedText = [combinedText, decodedText].filter(Boolean).join("\n\n");
      } else {
        return json(
          {
            ok: false,
            error: "Unsupported file format. Upload PDF, PNG, JPG, WEBP, TXT, MD, CSV, JSON, or Excel (.xlsx/.xls)."
          },
          { status: 400 }
        );
      }
    }

    if (!combinedText && !inlineAttachment) {
      return json(
        { ok: false, error: "Paste questions or upload a file before running Gemini AI." },
        { status: 400 }
      );
    }

    const feature = "online_exam_parser";
    const cacheTtl = getCacheTtlForFeature(feature);
    const cacheInputKey =
      !inlineAttachment && combinedText
        ? JSON.stringify({
            rawText: combinedText,
            defaultMarks: parsed.defaultMarks,
            autoSolveMissing: parsed.autoSolveMissing,
            subject: parsed.subject,
            className: parsed.className
          })
        : "";

    if (cacheInputKey) {
      const cached = await getCachedResponse({
        schoolId,
        input: cacheInputKey,
        feature,
        ttlMinutes: cacheTtl
      });
      if (cached.output) {
        try {
          const cachedResult = JSON.parse(cached.output);
          if (cachedResult?.questions?.length) {
            return json({
              ok: true,
              ...cachedResult,
              fromCache: true
            });
          }
        } catch {
          // Ignore malformed cache entry and re-run cleanly
        }
      }
    }

    const quotaCheck = await checkGeminiQuota({
      schoolId,
      userId: token.uid,
      userName,
      role,
      feature
    });
    if (!quotaCheck.allowed) {
      return json(
        {
          ok: false,
          error: quotaCheck.message || "AI quota limit reached.",
          mode: quotaCheck.mode
        },
        { status: 429 }
      );
    }

    const prompt = truncatePrompt(
      buildOnlineExamParsePrompt({
        rawText: combinedText,
        defaultMarks: parsed.defaultMarks,
        autoSolveMissing: parsed.autoSolveMissing,
        subject: parsed.subject,
        className: parsed.className,
        hasAttachment: Boolean(inlineAttachment)
      }),
      35_000
    );

    const estimatedIn = estimateTokens(prompt) + (inlineAttachment ? 1000 : 0);

    let providerUsed = "gemini";
    let outputText = "";

    try {
      const { client, config } = await createAiClient();

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: prompt }
      ];
      if (inlineAttachment) {
        parts.push({ inlineData: inlineAttachment });
      }

      const response = await client.models.generateContent({
        model: config.model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          maxOutputTokens: Math.max(config.maxOutputTokens || 0, 8192),
          responseMimeType: "application/json"
        }
      });

      outputText = response.text || "";
    } catch (geminiError) {
      const fallback = getFallbackProvider();
      const canFallback = Boolean(fallback) && (!inlineAttachment || Boolean(combinedText.trim()));

      if (!isTransientAiError(geminiError) || !canFallback) {
        if (isTransientAiError(geminiError) && !fallback) {
          throw new Error(
            "Gemini is currently overloaded (503) and no fallback AI provider is configured. Add AI_FALLBACK_PROVIDER and AI_FALLBACK_API_KEY, or try again shortly."
          );
        }
        if (isTransientAiError(geminiError) && inlineAttachment && !combinedText.trim()) {
          throw new Error(
            "Gemini is currently overloaded (503). Fallback providers cannot read the attached file, so please retry shortly or paste the questions as text."
          );
        }
        throw geminiError;
      }

      providerUsed = fallback!.name;
      outputText = await generateFallbackText({
        messages: [
          {
            role: "system",
            content:
              "You are an expert academic exam formatter for a school MCQ portal. Return only a single valid JSON object."
          },
          { role: "user", content: prompt }
        ],
        json: true,
        temperature: 0.1,
        maxOutputTokens: 8192
      });
    }

    const structured = parseGeminiExamJsonResponse(outputText, parsed.defaultMarks);

    await recordGeminiCall({
      schoolId,
      userId: token.uid,
      userName,
      role,
      feature,
      inputTokens: estimatedIn,
      outputTokens: estimateTokens(outputText),
      success: true
    });

    if (cacheInputKey) {
      await setCachedResponse({
        schoolId,
        input: cacheInputKey,
        output: JSON.stringify(structured),
        feature,
        ttlMinutes: cacheTtl
      });
    }

    await aiLog({
      schoolId,
      userId: token.uid,
      userName,
      role,
      feature,
      promptType: "online_exam_restructure",
      inputPreview: parsed.file
        ? `File: ${parsed.file.name} (${parsed.file.mimeType}) + ${combinedText.slice(0, 120)}`
        : combinedText.slice(0, 200),
      outputPreview: `Parsed ${structured.summary.totalQuestions} question(s), ${structured.summary.needsReviewCount} needing review via ${providerUsed}`,
      status: "success"
    });

    return json({
      ok: true,
      ...structured,
      provider: providerUsed,
      fromCache: false
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to parse questions with Gemini AI";
    await aiLog({
      schoolId,
      userId: token.uid,
      userName,
      role,
      feature: "online_exam_parser",
      promptType: "online_exam_restructure",
      inputPreview: "Online exam AI parse failed",
      outputPreview: "",
      status: "failed",
      errorMessage: message
    }).catch(() => undefined);
    const status = message.includes("not configured") ? 400 : 400;
    return json({ ok: false, error: message }, { status });
  }
}
