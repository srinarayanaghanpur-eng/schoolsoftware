export type ParsedAnswerStatus = "verified" | "uncertain" | "missing_in_input" | "mismatch";
export type ParsedConfidence = "high" | "medium" | "low";

export type ParsedExamQuestion = {
  prompt: string;
  options: string[];
  correctIndex: number;
  marks: number;
  answerStatus: ParsedAnswerStatus;
  confidence: ParsedConfidence;
  reviewNote: string;
};

export type ParsedExamSummary = {
  totalQuestions: number;
  verifiedCount: number;
  needsReviewCount: number;
  warnings: string[];
};

export type ParsedExamResult = {
  questions: ParsedExamQuestion[];
  summary: ParsedExamSummary;
};

const VALID_ANSWER_STATUS = new Set<ParsedAnswerStatus>([
  "verified",
  "uncertain",
  "missing_in_input",
  "mismatch"
]);
const VALID_CONFIDENCE = new Set<ParsedConfidence>(["high", "medium", "low"]);

export function buildOnlineExamParsePrompt(params: {
  rawText?: string;
  defaultMarks?: number;
  autoSolveMissing?: boolean;
  subject?: string;
  className?: string;
  hasAttachment?: boolean;
}): string {
  const defaultMarks = Math.max(1, Math.min(100, Math.round(Number(params.defaultMarks) || 1)));
  const contextBits = [
    params.className ? `Class: ${params.className}` : "",
    params.subject ? `Subject: ${params.subject}` : ""
  ]
    .filter(Boolean)
    .join(" | ");

  const instructions = [
    "You are an expert academic exam formatter for a school MCQ portal.",
    "Extract and restructure ALL multiple-choice questions, options, and answers from the provided text and/or attached question paper into clean JSON.",
    contextBits ? `Exam context: ${contextBits}` : "",
    "",
    "STRICT RULES:",
    "1. Return ONLY a single valid JSON object matching this exact structure:",
    '{"questions":[{"prompt":"string","options":["opt A","opt B","opt C","opt D"],"correctIndex":0,"marks":1,"answerStatus":"verified|uncertain|missing_in_input|mismatch","confidence":"high|medium|low","reviewNote":"short check note"}],"warnings":["optional global warning"]}',
    "2. Clean leading numbering/labels from prompt (remove 'Q1.', '1)', etc.) and from options (remove 'A.', '(a)', '1)', etc.), preserving math/scientific content accurately.",
    "3. Each question MUST have between 2 and 6 non-empty options. Keep options in order (A=0, B=1, C=2, D=3, ...).",
    `4. Match answers whether written inline (e.g. 'Ans: C', '*B', '[Correct: D]') or in a separate Answer Key table at the end (e.g. '1. B  2. C'). Set correctIndex as the 0-based index into options.`,
    `5. Use parsed question marks if specified (e.g. '[2 marks]'), otherwise ${defaultMarks}.`,
    params.autoSolveMissing
      ? "6. Check every provided answer for obvious factual/key errors. If an answer is missing in the input, solve it, set answerStatus='missing_in_input', and explain in reviewNote. If the provided answer conflicts with factual truth or option text, flag answerStatus='mismatch' and explain."
      : "6. Check every provided answer against the question and options. If an answer is clearly given and consistent, set answerStatus='verified'. If the answer is missing from input, pick 0 or best guess and mark answerStatus='missing_in_input'. If the provided answer conflicts with the options or looks factually wrong/ambiguous, mark answerStatus='mismatch' or 'uncertain' and explain clearly in reviewNote.",
    "7. Include at most 100 questions.",
    params.hasAttachment && !params.rawText?.trim()
      ? "8. Read all questions, options, and any answer key directly from the attached file."
      : "",
    "",
    params.rawText?.trim() ? `INPUT CONTENT:\n${params.rawText.trim()}` : ""
  ].filter(Boolean);

  return instructions.join("\n");
}

function stripJsonCodeFence(rawText: string): string {
  const trimmed = String(rawText ?? "").trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const firstBracket = trimmed.indexOf("[");
  if (firstBrace >= 0 && (firstBracket === -1 || firstBrace < firstBracket)) {
    const lastBrace = trimmed.lastIndexOf("}");
    if (lastBrace > firstBrace) return trimmed.slice(firstBrace, lastBrace + 1);
  } else if (firstBracket >= 0) {
    const lastBracket = trimmed.lastIndexOf("]");
    if (lastBracket > firstBracket) return trimmed.slice(firstBracket, lastBracket + 1);
  }
  return trimmed;
}

export function parseGeminiExamJsonResponse(rawOutput: string, defaultMarks = 1): ParsedExamResult {
  const cleaned = stripJsonCodeFence(rawOutput);
  if (!cleaned) {
    throw new Error("The AI model returned an empty response. Please try again.");
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(cleaned);
  } catch {
    throw new Error("The AI model output was not valid JSON. Try pasting a smaller batch of questions.");
  }

  const rawList: unknown[] = Array.isArray(parsedUnknown)
    ? parsedUnknown
    : parsedUnknown && typeof parsedUnknown === "object" && Array.isArray((parsedUnknown as { questions?: unknown }).questions)
      ? ((parsedUnknown as { questions: unknown[] }).questions)
      : [];

  const modelWarnings: string[] =
    parsedUnknown && typeof parsedUnknown === "object" && Array.isArray((parsedUnknown as { warnings?: unknown }).warnings)
      ? (parsedUnknown as { warnings: unknown[] }).warnings
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];

  const warnings: string[] = [...modelWarnings];
  const questions: ParsedExamQuestion[] = [];
  const seenPrompts = new Map<string, number>();
  const safeDefaultMarks = Math.max(1, Math.round(Number(defaultMarks) || 1));

  rawList.slice(0, 100).forEach((entry, rawIdx) => {
    if (!entry || typeof entry !== "object") return;
    const item = entry as Record<string, unknown>;
    const prompt = String(item.prompt ?? item.question ?? "").trim();
    if (!prompt) return;

    const rawOptions = Array.isArray(item.options)
      ? item.options.map((opt) => String(opt ?? "").trim()).filter(Boolean)
      : [];

    if (rawOptions.length < 2) {
      warnings.push(`Skipped question ${rawIdx + 1} ("${prompt.slice(0, 40)}...") because fewer than 2 options were found.`);
      return;
    }

    const options = rawOptions.slice(0, 6);
    const uniqueOptions = new Set(options.map((opt) => opt.toLowerCase()));
    const hasDuplicateOptions = uniqueOptions.size < options.length;

    const rawCorrect = Number(item.correctIndex);
    const validIndex = Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length;
    const correctIndex = validIndex ? rawCorrect : 0;

    const rawMarks = Number(item.marks);
    const marks = Number.isFinite(rawMarks) && rawMarks > 0 ? Math.min(100, Math.round(rawMarks * 100) / 100) : safeDefaultMarks;

    let answerStatus: ParsedAnswerStatus = VALID_ANSWER_STATUS.has(item.answerStatus as ParsedAnswerStatus)
      ? (item.answerStatus as ParsedAnswerStatus)
      : "verified";
    let confidence: ParsedConfidence = VALID_CONFIDENCE.has(item.confidence as ParsedConfidence)
      ? (item.confidence as ParsedConfidence)
      : "high";

    const noteParts: string[] = [];
    const modelNote = String(item.reviewNote ?? "").trim();
    if (modelNote) noteParts.push(modelNote);

    if (!validIndex) {
      answerStatus = "uncertain";
      confidence = "low";
      noteParts.push("Answer index from AI was out of range; defaulted to Option 1 — please verify.");
    }
    if (hasDuplicateOptions) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      confidence = "low";
      noteParts.push("Duplicate option text detected.");
    }

    const promptKey = prompt.toLowerCase().replace(/\s+/g, " ");
    const prevIdx = seenPrompts.get(promptKey);
    if (prevIdx !== undefined) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      noteParts.push(`Possible duplicate of question ${prevIdx + 1}.`);
    } else {
      seenPrompts.set(promptKey, questions.length);
    }

    questions.push({
      prompt,
      options,
      correctIndex,
      marks,
      answerStatus,
      confidence,
      reviewNote: noteParts.join(" ") || (answerStatus === "verified" ? "Restructured cleanly and answer key matched." : "Please verify this question.")
    });
  });

  if (rawList.length > 100) {
    warnings.push(`Only the first 100 of ${rawList.length} questions were kept (maximum per online exam is 100).`);
  }

  if (questions.length === 0) {
    throw new Error("No valid MCQ questions with at least 2 options could be extracted.");
  }

  const verifiedCount = questions.filter((q) => q.answerStatus === "verified").length;
  const needsReviewCount = questions.length - verifiedCount;

  return {
    questions,
    summary: {
      totalQuestions: questions.length,
      verifiedCount,
      needsReviewCount,
      warnings
    }
  };
}
