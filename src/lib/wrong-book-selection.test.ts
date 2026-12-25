import { test } from "node:test";
import assert from "node:assert/strict";
import { latestWrongScores } from "./wrong-book-selection";

const early = new Date("2026-12-01T00:00:00Z");
const later = new Date("2026-12-02T00:00:00Z");
const original = (score: number, teacherScore: number | null = null) => ({ assignmentId: "question-1", score, teacherScore, analysis: null, submittedAt: early });
const retry = (score: number | null, state = "confirmed") => ({ assignmentId: "question-1", score, state, submittedAt: later });

test("scores below 60 enter the wrong book; teacher grade takes priority", () => {
  assert.equal(latestWrongScores([original(80, 45)], []).get("question-1")?.score, 45);
  assert.equal(latestWrongScores([original(59)], []).get("question-1")?.score, 59);
});

test("latest confirmed retry determines the next round", () => {
  assert.equal(latestWrongScores([original(40)], [retry(85)]).get("question-1")?.score, 85);
  assert.equal(latestWrongScores([original(40)], [retry(55)]).get("question-1")?.score, 55);
});

test("failed or uncertain grading preserves the previous wrong score", () => {
  assert.equal(latestWrongScores([original(40)], [retry(null, "needs_teacher")]).get("question-1")?.score, 40);
  assert.equal(latestWrongScores([original(40)], [retry(80, "needs_teacher")]).get("question-1")?.score, 40);
});
