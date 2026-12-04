import test from "node:test";
import assert from "node:assert/strict";
import { buildOnlineExamParsePrompt, parseGeminiExamJsonResponse } from "./onlineExamAiParser";

test("buildOnlineExamParsePrompt includes exam context, default marks, and pasted content", () => {
  const prompt = buildOnlineExamParsePrompt({
    rawText: "1. Capital of India?\nA) Mumbai B) New Delhi\nAns: B",
    defaultMarks: 2,
    autoSolveMissing: true,
    className: "Class 7",
    subject: "Social Studies"
  });

  assert.equal(prompt.includes("Class: Class 7 | Subject: Social Studies"), true);
  assert.equal(prompt.includes("otherwise 2"), true);
  assert.equal(prompt.includes("Capital of India"), true);
});

test("parseGeminiExamJsonResponse unwraps fenced JSON and calculates review summary", () => {
  const fenced = [
    "```json",
    JSON.stringify({
      questions: [
        {
          prompt: "SI unit of force?",
          options: ["Joule", "Newton", "Watt", "Pascal"],
          correctIndex: 1,
          marks: 2,
          answerStatus: "verified",
          confidence: "high",
          reviewNote: "Matched Answer: B"
        },
        {
          prompt: "Boiling point of water?",
          options: ["50 C", "100 C", "150 C", "200 C"],
          correctIndex: 1,
          answerStatus: "missing_in_input",
          confidence: "medium",
          reviewNote: "No answer key provided; suggested B."
        }
      ],
      warnings: ["Check Q2 answer manually."]
    }),
    "```"
  ].join("\n");

  const result = parseGeminiExamJsonResponse(fenced, 1);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].marks, 2);
  assert.equal(result.questions[1].marks, 1);
  assert.equal(result.summary.totalQuestions, 2);
  assert.equal(result.summary.verifiedCount, 1);
  assert.equal(result.summary.needsReviewCount, 1);
  assert.deepEqual(result.summary.warnings, ["Check Q2 answer manually."]);
});

test("parseGeminiExamJsonResponse clamps invalid answer indices, flags duplicate options/prompts, and skips <2 option rows", () => {
  const raw = JSON.stringify({
    questions: [
      {
        prompt: "Only one option?",
        options: ["Single"],
        correctIndex: 0
      },
      {
        prompt: "What is 2 + 2?",
        options: ["3", "4", "4", "5"],
        correctIndex: 9,
        answerStatus: "verified",
        confidence: "high"
      },
      {
        prompt: "What is 2 + 2?",
        options: ["2", "4", "6", "8"],
        correctIndex: 1,
        answerStatus: "verified",
        confidence: "high"
      }
    ]
  });

  const result = parseGeminiExamJsonResponse(raw, 1);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].correctIndex, 0);
  assert.equal(result.questions[0].answerStatus, "uncertain");
  assert.equal(result.questions[0].confidence, "low");
  assert.equal(result.questions[0].reviewNote.includes("Duplicate option text"), true);
  assert.equal(result.questions[1].answerStatus, "uncertain");
  assert.equal(result.questions[1].reviewNote.includes("Possible duplicate of question 1"), true);
  assert.equal(result.summary.warnings.some((w) => w.includes("fewer than 2 options")), true);
});
