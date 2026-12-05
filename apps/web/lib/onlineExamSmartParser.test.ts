import test from "node:test";
import assert from "node:assert/strict";
import { parseOnlineExamInput } from "./onlineExamSmartParser";

test("parses multi-line numbered MCQs with inline Answer lines and marks", () => {
  const input = `
1. Which gas do plants absorb for photosynthesis? [2 marks]
A) Oxygen
B) Nitrogen
C) Carbon dioxide
D) Argon
Answer: C

2. Largest planet in the solar system?
(a) Earth
(b) Jupiter
(c) Mars
(d) Venus
Ans: b
`;

  const result = parseOnlineExamInput(input, 1);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].prompt, "Which gas do plants absorb for photosynthesis?");
  assert.deepEqual(result.questions[0].options, ["Oxygen", "Nitrogen", "Carbon dioxide", "Argon"]);
  assert.equal(result.questions[0].correctIndex, 2);
  assert.equal(result.questions[0].marks, 2);
  assert.equal(result.questions[0].answerStatus, "verified");

  assert.equal(result.questions[1].correctIndex, 1);
  assert.equal(result.questions[1].marks, 1);
  assert.equal(result.questions[1].answerStatus, "verified");
  assert.equal(result.summary.needsReviewCount, 0);
});

test("parses single-line options with a separate bottom Answer Key block", () => {
  const input = `
1. SI unit of force? A) Joule  B) Newton  C) Watt  D) Pascal
2. Speed of light is measured in? (a) m/s  (b) kg  (c) mol  (d) candela

Answer Key:
1-B, 2-A
`;

  const result = parseOnlineExamInput(input, 1);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].prompt, "SI unit of force?");
  assert.deepEqual(result.questions[0].options, ["Joule", "Newton", "Watt", "Pascal"]);
  assert.equal(result.questions[0].correctIndex, 1);
  assert.equal(result.questions[1].correctIndex, 0);
  assert.equal(result.summary.verifiedCount, 2);
});

test("supports starred/tagged correct options and detects missing or mismatched answers", () => {
  const input = `
Q1. Water freezes at:
A) 10 C
*B) 0 C
C) 50 C
D) 100 C

Q2. Capital of Telangana?
A) Warangal
B) Hyderabad (Correct)
C) Karimnagar
D) Nizamabad

Q3. Question missing an answer key?
A) First
B) Second
C) Third
D) Fourth

Q4. Question with invalid answer option?
A) Alpha
B) Beta
Ans: D
`;

  const result = parseOnlineExamInput(input, 1);
  assert.equal(result.questions.length, 4);
  assert.equal(result.questions[0].correctIndex, 1);
  assert.equal(result.questions[0].answerStatus, "verified");
  assert.equal(result.questions[1].correctIndex, 1);
  assert.equal(result.questions[1].answerStatus, "verified");
  assert.equal(result.questions[2].answerStatus, "missing_in_input");
  assert.equal(result.questions[3].answerStatus, "mismatch");
  assert.equal(result.summary.needsReviewCount, 2);
});

test("parses CSV / Excel-extracted rows with quoted commas and text answers", () => {
  const csv = `Sheet: MCQs
Question,Option A,Option B,Option C,Option D,Answer,Marks
"What is the unit of force?","Joule, J","Newton, N","Watt, W","Pascal, Pa",B,3
"Capital of India?",Mumbai,Chennai,New Delhi,Kolkata,New Delhi,1
`;

  const result = parseOnlineExamInput(csv, 1);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].options[1], "Newton, N");
  assert.equal(result.questions[0].correctIndex, 1);
  assert.equal(result.questions[0].marks, 3);
  assert.equal(result.questions[1].correctIndex, 2);
  assert.equal(result.summary.verifiedCount, 2);
});
