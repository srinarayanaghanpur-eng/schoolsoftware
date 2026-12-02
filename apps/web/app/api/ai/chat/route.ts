import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiUtils";
import { createAiClient } from "@/lib/ai/geminiClient";
import { aiLog } from "@/lib/ai/aiLogger";
import { SYSTEM_PROMPT } from "@/lib/ai/aiPrompts";
import { AI_PERMISSIONS } from "@/lib/ai/aiPermissions";
import { buildLiveErpContext } from "@/lib/ai/liveContext";
import { getSchoolId } from "@/lib/schoolScope";
import { checkGeminiQuota, recordGeminiCall, estimateTokens, truncatePrompt } from "@/lib/quota/geminiQuotaGuard";
import { getCachedResponse, setCachedResponse, getCacheTtlForFeature } from "@/lib/quota/cacheManager";
import { checkQuotaBeforeOp } from "@/lib/quota/firebaseQuotaGuard";

export async function POST(req: Request) {
  try {
    const token = await requirePermission(req, AI_PERMISSIONS.CHAT);
    if (!token) {
      return NextResponse.json({ ok: false, error: "Access denied. Missing permission: ai_agent.chat" }, { status: 403 });
    }

    const body = await req.json();
    const { prompt, feature = "chat", useErpData = true, erpContext, academicYearId } = body as {
      prompt?: string;
      feature?: string;
      useErpData?: boolean;
      erpContext?: unknown;
      academicYearId?: string;
    };

    if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
      return NextResponse.json({ ok: false, error: "Prompt is required" }, { status: 400 });
    }

    if (prompt.length > 10000) {
      return NextResponse.json({ ok: false, error: "Prompt is too long" }, { status: 400 });
    }

    const schoolId = getSchoolId(token);
    const cacheTtl = getCacheTtlForFeature(feature);

    // Only reuse cached answers for pure drafting prompts (not live ERP queries).
    if (!useErpData) {
      const cached = await getCachedResponse({
        schoolId,
        input: prompt,
        feature,
        ttlMinutes: cacheTtl
      });
      if (cached.output) {
        return NextResponse.json({
          ok: true,
          response: cached.output,
          fromCache: true,
          hitCount: cached.hitCount,
          message: "Cached response used. No Gemini request consumed."
        });
      }
    }

    const quotaCheck = await checkGeminiQuota({
      schoolId,
      userId: token.uid,
      userName: (token.name as string) || "Unknown",
      role: (token.role as string) || "unknown",
      feature
    });

    if (!quotaCheck.allowed) {
      return NextResponse.json({
        ok: false,
        error: quotaCheck.message || "AI quota limit reached.",
        mode: quotaCheck.mode
      }, { status: 429 });
    }

    const fbQuota = await checkQuotaBeforeOp(schoolId, 2);
    if (!fbQuota.allowed) {
      return NextResponse.json({
        ok: false,
        error: fbQuota.message || "Firebase quota protection active.",
        mode: fbQuota.mode
      }, { status: 429 });
    }

    const liveContext = useErpData
      ? await buildLiveErpContext({ schoolId, academicYearId }).catch(() => null)
      : null;

    const safePrompt = truncatePrompt(prompt, 2500);
    let systemInstruction = SYSTEM_PROMPT;
    const contextPayload = liveContext ?? erpContext;
    if (useErpData && contextPayload) {
      const contextStr = typeof contextPayload === "string" ? contextPayload : JSON.stringify(contextPayload, null, 2);
      systemInstruction += `\n\nHere is the live synced NarayanaOS ERP data you MUST use:\n${contextStr}`;
    }

    const estimatedTokens = estimateTokens(safePrompt + systemInstruction);
    const { client, config } = await createAiClient();

    const response = await client.models.generateContent({
      model: config.model,
      contents: [{ role: "user", parts: [{ text: safePrompt }] }],
      config: {
        systemInstruction: { text: systemInstruction },
        temperature: config.temperature,
        maxOutputTokens: Math.min(config.maxOutputTokens, 1024)
      }
    });

    const outputText = response.text || "";

    await recordGeminiCall({
      schoolId,
      userId: token.uid,
      userName: (token.name as string) || "Unknown",
      role: (token.role as string) || "unknown",
      feature,
      inputTokens: estimatedTokens,
      outputTokens: estimateTokens(outputText),
      success: true
    });

    if (!useErpData && outputText) {
      await setCachedResponse({
        schoolId,
        input: prompt,
        output: outputText,
        feature,
        ttlMinutes: cacheTtl
      });
    }

    await aiLog({
      schoolId,
      userId: token.uid,
      userName: (token.name as string) || "Unknown",
      role: (token.role as string) || "unknown",
      feature,
      promptType: feature,
      inputPreview: safePrompt.slice(0, 300),
      outputPreview: outputText.slice(0, 500),
      status: "success"
    });

    return NextResponse.json({
      ok: true,
      response: outputText,
      syncedAt: liveContext?.syncedAt ?? null,
      fromCache: false
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to process AI request";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
