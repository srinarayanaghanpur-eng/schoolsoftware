import {
  parseGeminiExamJsonResponse,
  type ParsedAnswerStatus,
  type ParsedConfidence,
  type ParsedExamQuestion,
  type ParsedExamResult
} from "./onlineExamAiParser";

type WorkingQuestion = {
  questionNumber?: number;
  promptLines: string[];
  options: string[];
  markedCorrectIndex: number | null;
  inlineAnswer: string | null;
  marks: number | null;
};

const INLINE_CORRECT_PREFIX = /^(?:\*|✓|✅)\s*/;
const INLINE_CORRECT_SUFFIX = /\s*(?:\*|\(\s*correct\s*\)|\[\s*correct\s*\]|✓|✅)\s*$/i;
const INLINE_MARKS_PATTERN = /\s*(?:\[\s*(\d+(?:\.\d+)?)\s*(?:marks?|m|pts?)\s*\]|\(\s*(\d+(?:\.\d+)?)\s*(?:marks?|m|pts?)\s*\))\s*$/i;
const STANDALONE_MARKS_LINE = /^(?:marks?|score|points?)\s*[:=\-]\s*(\d+(?:\.\d+)?)$/i;
const ANSWER_LINE_PATTERN = /^(?:correct\s+answer|correct\s+option|answer|ans|key|sol(?:ution)?)\s*(?:[:.\-=]\s*|\s+)(.+)$/i;
const ANSWER_KEY_HEADING = /^(?:answer\s*key|answers|correct\s*answers|key)\s*[:\-]?\s*$/i;
const ANSWER_KEY_INLINE_HEADING = /^(?:answer\s*key|answers|correct\s*answers|key)\s*[:\-]\s*(.+)$/i;

function extractInlineMarks(text: string): { cleaned: string; marks: number | null } {
  const match = text.match(INLINE_MARKS_PATTERN);
  if (!match) return { cleaned: text, marks: null };
  const val = Number(match[1] || match[2]);
  return {
    cleaned: text.replace(INLINE_MARKS_PATTERN, "").trim(),
    marks: Number.isFinite(val) && val > 0 ? val : null
  };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && ch === delimiter) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function cleanOptionText(raw: string): { text: string; markedCorrect: boolean } {
  let text = raw.trim();
  let markedCorrect = false;

  if (INLINE_CORRECT_PREFIX.test(text)) {
    markedCorrect = true;
    text = text.replace(INLINE_CORRECT_PREFIX, "").trim();
  }
  if (INLINE_CORRECT_SUFFIX.test(text)) {
    markedCorrect = true;
    text = text.replace(INLINE_CORRECT_SUFFIX, "").trim();
  }
  text = text.replace(/^[\(\[]?[A-Fa-f1-6][\)\].:-]\s+/, "").trim();
  return { text, markedCorrect };
}

function resolveAnswerIndex(
  rawAnswer: string,
  options: string[]
): { index: number; matched: boolean; reason?: string } {
  const clean = rawAnswer.trim();
  if (!clean) return { index: 0, matched: false };

  // Strip leading option word or parentheses: "Option B", "(b)", "[C]", "B) Newton", "B."
  const strippedOptionPrefix = clean.replace(/^option\s+/i, "").trim();
  const letterMatch = strippedOptionPrefix.match(/^[\(\[]?([A-Fa-f])(?:[\)\].:\s\-]|$)/);
  if (letterMatch) {
    const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
    if (idx >= 0 && idx < options.length) {
      return { index: idx, matched: true, reason: `Matched answer "${clean}" to Option ${String.fromCharCode(65 + idx)}.` };
    }
    return {
      index: 0,
      matched: false,
      reason: `Answer "${clean}" points outside the ${options.length} available options — defaulted to Option A, please check.`
    };
  }

  // Exact numeric index (1-based)
  if (/^\d+$/.test(strippedOptionPrefix)) {
    const num = Number(strippedOptionPrefix);
    if (num >= 1 && num <= options.length) {
      return {
        index: num - 1,
        matched: true,
        reason: `Matched answer "${clean}" to Option ${String.fromCharCode(65 + (num - 1))}.`
      };
    }
    return {
      index: 0,
      matched: false,
      reason: `Answer "${clean}" is outside 1–${options.length} — defaulted to Option A, please check.`
    };
  }

  // Match full or partial option text case-insensitively
  const lower = clean.toLowerCase();
  const exactIdx = options.findIndex((opt) => opt.toLowerCase() === lower);
  if (exactIdx >= 0) {
    return {
      index: exactIdx,
      matched: true,
      reason: `Matched answer text to Option ${String.fromCharCode(65 + exactIdx)}.`
    };
  }

  return {
    index: 0,
    matched: false,
    reason: `Provided answer "${clean}" did not match any option — defaulted to Option A, please check.`
  };
}

function tryParseJson(rawText: string, defaultMarks: number): ParsedExamResult | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const hasQuestions =
      Array.isArray(parsed) ||
      (parsed && typeof parsed === "object" && Array.isArray((parsed as { questions?: unknown }).questions));
    if (!hasQuestions) return null;
    return parseGeminiExamJsonResponse(trimmed, defaultMarks);
  } catch {
    return null;
  }
}

function tryParseTabular(rawText: string, defaultMarks: number): ParsedExamResult | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^Sheet:\s+/i.test(l));
  if (lines.length < 1) return null;

  const firstTabCount = (lines[0].match(/\t/g) ?? []).length;
  const firstCommaCount = (lines[0].match(/,/g) ?? []).length;
  const delimiter = firstTabCount >= 3 ? "\t" : firstCommaCount >= 3 ? "," : "";
  if (!delimiter) return null;

  const rows = lines.map((line) => parseCsvLine(line, delimiter));
  if (rows.some((r) => r.length < 3)) {
    // Allow header/trailing rows only if most rows look tabular
    const tabularCount = rows.filter((r) => r.length >= 4).length;
    if (tabularCount < Math.max(1, Math.floor(rows.length * 0.6))) return null;
  }

  const header = rows[0].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const qCol = header.findIndex((h) => /^(question|prompt|q|questiontext)$/.test(h));
  const looksLikeHeader =
    qCol >= 0 ||
    header.some((h) => /^(optiona|opta|opt1|answer|correctanswer|correct)$/.test(h));

  let startRow = 0;
  let promptIdx = 0;
  let optionIndices: number[] = [];
  let answerIdx = -1;
  let marksIdx = -1;

  if (looksLikeHeader) {
    startRow = 1;
    promptIdx = qCol >= 0 ? qCol : 0;
    header.forEach((h, i) => {
      if (i === promptIdx) return;
      if (/^(option[a-f1-6]|opt[a-f1-6]|[a-f])$/.test(h)) {
        optionIndices.push(i);
      } else if (/^(answer|ans|correct|correctanswer|correctoption|correctindex|key)$/.test(h) && answerIdx === -1) {
        answerIdx = i;
      } else if (/^(marks?|score|points?)$/.test(h) && marksIdx === -1) {
        marksIdx = i;
      }
    });
  } else {
    // Headerless CSV: require at least 2 rows with >= 4 columns so normal comma-filled prose isn't misread
    if (rows.filter((r) => r.length >= 4).length < 2) return null;
  }

  const questions: ParsedExamQuestion[] = [];
  const warnings: string[] = [];
  const seenPrompts = new Map<string, number>();
  const safeDefaultMarks = Math.max(1, Math.round(Number(defaultMarks) || 1));

  for (let r = startRow; r < rows.length && questions.length < 100; r++) {
    const row = rows[r];
    if (row.every((c) => !c)) continue;

    const prompt = String(row[promptIdx] ?? "").replace(/^(?:Q\.?\s*)?\d+[\.\)\:]\s+/i, "").trim();
    if (!prompt) continue;

    let rawOpts: string[] = [];
    let rawAnswer = "";
    let rawMarks = "";

    if (looksLikeHeader && optionIndices.length >= 2) {
      rawOpts = optionIndices.map((idx) => row[idx] ?? "");
      rawAnswer = answerIdx >= 0 ? row[answerIdx] ?? "" : "";
      rawMarks = marksIdx >= 0 ? row[marksIdx] ?? "" : "";
    } else {
      // Positional fallback: col 0 = prompt, up to 4..6 options, last columns answer/marks
      const rest = row.slice(1);
      if (rest.length >= 6 && /^\d+(?:\.\d+)?$/.test(rest[rest.length - 1]) && rest[rest.length - 2]) {
        rawMarks = rest.pop() ?? "";
        rawAnswer = rest.pop() ?? "";
      } else if (rest.length >= 3) {
        const last = rest[rest.length - 1];
        if (/^(?:option\s+)?[A-Fa-f]$|^[1-6]$/i.test(last) || rest.some((c, idx) => idx < rest.length - 1 && c.toLowerCase() === last.toLowerCase())) {
          rawAnswer = rest.pop() ?? "";
        }
      }
      rawOpts = rest;
    }

    const cleanedOpts = rawOpts.map(cleanOptionText).filter((o) => o.text);
    if (cleanedOpts.length < 2) {
      warnings.push(`Row ${r + 1} skipped: fewer than 2 options found.`);
      continue;
    }

    const options = cleanedOpts.slice(0, 6).map((o) => o.text);
    const markedIdx = cleanedOpts.slice(0, 6).findIndex((o) => o.markedCorrect);
    const marksNum = Number(rawMarks);
    const marks = Number.isFinite(marksNum) && marksNum > 0 ? Math.min(100, marksNum) : safeDefaultMarks;

    let correctIndex = 0;
    let answerStatus: ParsedAnswerStatus = "missing_in_input";
    let confidence: ParsedConfidence = "medium";
    const notes: string[] = [];

    if (markedIdx >= 0) {
      correctIndex = markedIdx;
      answerStatus = "verified";
      confidence = "high";
      notes.push(`Marked correct at Option ${String.fromCharCode(65 + markedIdx)}.`);
    } else if (rawAnswer.trim()) {
      const resolved = resolveAnswerIndex(rawAnswer, options);
      correctIndex = resolved.index;
      if (resolved.matched) {
        answerStatus = "verified";
        confidence = "high";
      } else {
        answerStatus = "mismatch";
        confidence = "low";
      }
      if (resolved.reason) notes.push(resolved.reason);
    } else {
      notes.push("No answer column/value found — defaulted to Option A, please check.");
    }

    const duplicateOpts = new Set(options.map((o) => o.toLowerCase())).size < options.length;
    if (duplicateOpts) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      confidence = "low";
      notes.push("Duplicate option text detected.");
    }

    const promptKey = prompt.toLowerCase().replace(/\s+/g, " ");
    const prevIdx = seenPrompts.get(promptKey);
    if (prevIdx !== undefined) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      notes.push(`Possible duplicate of question ${prevIdx + 1}.`);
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
      reviewNote: notes.join(" ")
    });
  }

  if (questions.length === 0) return null;

  const verifiedCount = questions.filter((q) => q.answerStatus === "verified").length;
  return {
    questions,
    summary: {
      totalQuestions: questions.length,
      verifiedCount,
      needsReviewCount: questions.length - verifiedCount,
      warnings
    }
  };
}

function parseAnswerKeyPairs(text: string, answerKeyMap: Map<number, string>): boolean {
  // Matches pairs like "1. B", "1) C", "1-A", "Q1: D", "1: Newton"
  const pairRegex = /(?:^|[\s,;])(?:Q\.?\s*)?(\d{1,3})\s*[\.\)\:\-\=]\s*([A-Fa-f](?![A-Za-z])|\(\s*[A-Fa-f]\s*\)|\d(?![\d])|[^,;\n]+?)(?=(?:\s+(?:Q\.?\s*)?\d{1,3}\s*[\.\)\:\-\=])|[,;\n]|$)/gi;
  let foundAny = false;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(text)) !== null) {
    const qNum = Number(match[1]);
    const ans = match[2].trim();
    if (qNum >= 1 && qNum <= 200 && ans) {
      answerKeyMap.set(qNum, ans);
      foundAny = true;
    }
  }
  return foundAny;
}

function expandInlineOptions(line: string): string[] {
  // Only split inline options when sequential markers A and B appear on the same line
  const markerRegex = /(?:^|\s)([\*✓✅]?\s*[\(\[]?[A-Fa-f][\)\].:])\s+/g;
  const hits: Array<{ index: number; letter: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(line)) !== null) {
    const letterMatch = match[1].match(/([A-Fa-f])/);
    if (!letterMatch) continue;
    const rawMatchStart = match.index + (line[match.index] === " " || line[match.index] === "\t" ? 1 : 0);
    hits.push({ index: rawMatchStart, letter: letterMatch[1].toUpperCase() });
  }

  if (hits.length < 2) return [line];

  // Find first run starting at A followed by B
  const startIdx = hits.findIndex((h, i) => h.letter === "A" && hits[i + 1]?.letter === "B");
  if (startIdx === -1) return [line];

  const validHits = [hits[startIdx]];
  for (let i = startIdx + 1; i < hits.length; i++) {
    const expectedCharCode = 65 + validHits.length;
    if (hits[i].letter.charCodeAt(0) === expectedCharCode) {
      validHits.push(hits[i]);
    } else {
      break;
    }
  }

  if (validHits.length < 2) return [line];

  const out: string[] = [];
  const prefixText = line.slice(0, validHits[0].index).trim();
  if (prefixText) out.push(prefixText);

  for (let i = 0; i < validHits.length; i++) {
    const start = validHits[i].index;
    const end = i + 1 < validHits.length ? validHits[i + 1].index : line.length;
    const seg = line.slice(start, end).trim();
    if (seg) out.push(seg);
  }
  return out;
}

export function parseOnlineExamInput(rawText: string, defaultMarks = 1): ParsedExamResult {
  const input = String(rawText ?? "").trim();
  if (!input) {
    throw new Error("Paste questions or upload a file before running the parser.");
  }

  const jsonParsed = tryParseJson(input, defaultMarks);
  if (jsonParsed) return jsonParsed;

  const tabularParsed = tryParseTabular(input, defaultMarks);
  if (tabularParsed) return tabularParsed;

  const rawLines = input.split(/\r?\n/);
  const answerKeyMap = new Map<number, string>();
  const bodyLines: string[] = [];

  // Extract trailing/standalone Answer Key blocks first
  let inAnswerKeyBlock = false;
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (ANSWER_KEY_HEADING.test(trimmed)) {
      inAnswerKeyBlock = true;
      continue;
    }
    const inlineKey = trimmed.match(ANSWER_KEY_INLINE_HEADING);
    if (inlineKey) {
      parseAnswerKeyPairs(inlineKey[1], answerKeyMap);
      inAnswerKeyBlock = true;
      continue;
    }
    if (inAnswerKeyBlock) {
      if (!trimmed) {
        inAnswerKeyBlock = false;
        continue;
      }
      if (parseAnswerKeyPairs(trimmed, answerKeyMap)) {
        continue;
      }
      inAnswerKeyBlock = false;
    }
    bodyLines.push(trimmed);
  }

  const expandedLines: string[] = [];
  for (const line of bodyLines) {
    if (!line) {
      expandedLines.push("");
      continue;
    }
    expandedLines.push(...expandInlineOptions(line));
  }

  const working: WorkingQuestion[] = [];
  let current: WorkingQuestion | null = null;
  let lastWasBlank = false;
  let currentUsedNumericQuestions = false;

  const flushCurrent = () => {
    if (!current) return;
    if (current.promptLines.length > 0 || current.options.length > 0) {
      working.push(current);
    }
    current = null;
  };

  for (const line of expandedLines) {
    if (!line) {
      lastWasBlank = true;
      continue;
    }

    // Check answer line
    const ansMatch = line.match(ANSWER_LINE_PATTERN);
    if (ansMatch && current && current.options.length >= 1) {
      current.inlineAnswer = ansMatch[1].trim();
      lastWasBlank = false;
      continue;
    }

    // Check standalone marks line
    const marksLineMatch = line.match(STANDALONE_MARKS_LINE);
    if (marksLineMatch && current) {
      const m = Number(marksLineMatch[1]);
      if (Number.isFinite(m) && m > 0) current.marks = m;
      lastWasBlank = false;
      continue;
    }

    // Check lettered option line: A) ..., (a) ..., *B. ...
    const letterOptMatch = line.match(/^([\*✓✅]?\s*[\(\[]?[A-Fa-f][\)\].:-]\s+.+)$/);
    if (letterOptMatch && current) {
      const cleaned = cleanOptionText(letterOptMatch[1]);
      if (cleaned.text) {
        if (cleaned.markedCorrect) current.markedCorrectIndex = current.options.length;
        current.options.push(cleaned.text);
      }
      lastWasBlank = false;
      continue;
    }

    // Check numbered question header: "1. ...", "Q1) ...", "Question 2: ...", "(3) ..."
    const qHeaderMatch = line.match(/^(?:(?:Q(?:uestion)?\.?\s*)(\d{1,3})|[\(\[]?(\d{1,3}))[\)\].:\-]\s+(.+)$/i);
    if (qHeaderMatch) {
      const num = Number(qHeaderMatch[1] || qHeaderMatch[2]);
      const rest = qHeaderMatch[3].trim();

      // If we are right below a question prompt with 0 options and the line starts with "1)" (not Q1),
      // and we haven't already marked numeric questions, treat 1)..6) as numbered options.
      const isExplicitQ = Boolean(qHeaderMatch[1]);
      const looksLikeSubOption =
        !isExplicitQ &&
        !currentUsedNumericQuestions &&
        current !== null &&
        current.promptLines.length > 0 &&
        current.options.length === num - 1 &&
        num >= 1 &&
        num <= 6 &&
        working.length === 0;

      if (looksLikeSubOption && current) {
        const cleaned = cleanOptionText(rest);
        if (cleaned.text) {
          if (cleaned.markedCorrect) current.markedCorrectIndex = current.options.length;
          current.options.push(cleaned.text);
        }
        lastWasBlank = false;
        continue;
      }

      if (!isExplicitQ) currentUsedNumericQuestions = true;
      flushCurrent();
      const { cleaned, marks } = extractInlineMarks(rest);
      current = {
        questionNumber: num,
        promptLines: cleaned ? [cleaned] : [],
        options: [],
        markedCorrectIndex: null,
        inlineAnswer: null,
        marks
      };
      lastWasBlank = false;
      continue;
    }

    // Unnumbered question support: if blank line or completed options came before a non-option line, start next question
    if (!current || (current.options.length >= 2 && (lastWasBlank || current.inlineAnswer !== null))) {
      flushCurrent();
      const { cleaned, marks } = extractInlineMarks(line);
      current = {
        promptLines: cleaned ? [cleaned] : [],
        options: [],
        markedCorrectIndex: null,
        inlineAnswer: null,
        marks
      };
    } else if (current.options.length === 0) {
      const { cleaned, marks } = extractInlineMarks(line);
      if (marks && !current.marks) current.marks = marks;
      if (cleaned) current.promptLines.push(cleaned);
    } else {
      // Continuation line of last option
      const lastOptIdx = current.options.length - 1;
      current.options[lastOptIdx] = `${current.options[lastOptIdx]} ${line}`.trim();
    }

    lastWasBlank = false;
  }

  flushCurrent();

  const safeDefaultMarks = Math.max(1, Math.round(Number(defaultMarks) || 1));
  const warnings: string[] = [];
  const questions: ParsedExamQuestion[] = [];
  const seenPrompts = new Map<string, number>();

  working.slice(0, 100).forEach((item, idx) => {
    const prompt = item.promptLines.join(" ").trim();
    if (!prompt) return;

    if (item.options.length < 2) {
      warnings.push(
        `Skipped item ${item.questionNumber ?? idx + 1} ("${prompt.slice(0, 40)}..."): fewer than 2 options detected.`
      );
      return;
    }

    const options = item.options.slice(0, 6);
    const marks = item.marks && item.marks > 0 ? Math.min(100, item.marks) : safeDefaultMarks;
    const keyNum = item.questionNumber ?? idx + 1;
    const answerFromKey = answerKeyMap.get(keyNum) ?? null;

    let correctIndex = 0;
    let answerStatus: ParsedAnswerStatus = "missing_in_input";
    let confidence: ParsedConfidence = "medium";
    const notes: string[] = [];

    if (item.markedCorrectIndex !== null && item.markedCorrectIndex < options.length) {
      correctIndex = item.markedCorrectIndex;
      answerStatus = "verified";
      confidence = "high";
      notes.push(`Marked correct at Option ${String.fromCharCode(65 + correctIndex)}.`);
    } else {
      const candidateAnswer = item.inlineAnswer ?? answerFromKey;
      if (candidateAnswer) {
        const resolved = resolveAnswerIndex(candidateAnswer, options);
        correctIndex = resolved.index;
        if (resolved.matched) {
          answerStatus = "verified";
          confidence = "high";
        } else {
          answerStatus = "mismatch";
          confidence = "low";
        }
        if (resolved.reason) notes.push(resolved.reason);
      } else {
        notes.push("No answer key found — defaulted to Option A, please select the right option.");
      }
    }

    const uniqueOpts = new Set(options.map((o) => o.toLowerCase()));
    if (uniqueOpts.size < options.length) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      confidence = "low";
      notes.push("Duplicate option text detected.");
    }

    const promptKey = prompt.toLowerCase().replace(/\s+/g, " ");
    const prevIdx = seenPrompts.get(promptKey);
    if (prevIdx !== undefined) {
      if (answerStatus === "verified") answerStatus = "uncertain";
      notes.push(`Possible duplicate of question ${prevIdx + 1}.`);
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
      reviewNote: notes.join(" ")
    });
  });

  if (working.length > 100) {
    warnings.push(`Only the first 100 of ${working.length} questions were kept (maximum per online exam is 100).`);
  }

  if (questions.length === 0) {
    throw new Error(
      "Could not detect structured MCQs. Format each question with numbered text and options A), B), C), D), or upload a CSV / Excel file."
    );
  }

  const verifiedCount = questions.filter((q) => q.answerStatus === "verified").length;
  return {
    questions,
    summary: {
      totalQuestions: questions.length,
      verifiedCount,
      needsReviewCount: questions.length - verifiedCount,
      warnings
    }
  };
}
