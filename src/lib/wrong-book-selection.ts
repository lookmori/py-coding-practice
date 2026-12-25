import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";

type Original = { assignmentId: string | null; score: number | null; teacherScore: number | null; analysis: string | null; submittedAt: Date };
type Retry = { assignmentId: string; score: number | null; state: string; submittedAt: Date };

export function latestWrongScores(originals: Original[], retries: Retry[]) {
  const latest = new Map<string, { score: number | null; submittedAt: Date }>();
  for (const row of originals) {
    if (!row.assignmentId || isLegacyHintAttempt(row.analysis) || latest.has(row.assignmentId)) continue;
    latest.set(row.assignmentId, { score: row.teacherScore ?? row.score, submittedAt: row.submittedAt });
  }
  for (const row of retries) {
    // Unavailable or uncertain AI grading cannot remove an existing wrong question.
    if (row.score === null || row.state !== "confirmed") continue;
    const prior = latest.get(row.assignmentId);
    if (!prior || row.submittedAt > prior.submittedAt) latest.set(row.assignmentId, { score: row.score, submittedAt: row.submittedAt });
  }
  return latest;
}
