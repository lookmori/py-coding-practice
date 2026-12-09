import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requestTeacherModel } from "@/lib/ai/provider";
import { requireDatabase } from "@/lib/db";
import { examAttempts, exams } from "@/lib/db/schema";

type Exam = typeof exams.$inferSelect;
type Attempt = typeof examAttempts.$inferSelect;

const scoreSchema = z.object({ score: z.number().int().min(0).max(100), summary: z.string().max(4_000), explanations: z.array(z.string().max(2_000)).max(100) });

export function deadlineFor(exam: Exam, startedAt: Date) {
  const ownDeadline = new Date(startedAt.getTime() + exam.durationMinutes * 60_000);
  return exam.endsAt && exam.endsAt < ownDeadline ? exam.endsAt : ownDeadline;
}

export async function gradeExamAttempt(exam: Exam, attemptId: string, answers: Record<string, unknown>) {
  const db = requireDatabase();
  try {
    const raw = await requestTeacherModel(exam.teacherId, [
      { role: "system", content: `你是 Python 教师的考试判分助手。逐题根据评分标准分析学生答案的含义与逻辑，不要核对答案字符串是否一致。不同变量名、格式或正确实现路径都应接受。对编程题分析代码逻辑；没有运行结果时不得假装执行过。按题目给定分值与答案解释公平评分。explanations 必须按题目顺序恰好返回 ${exam.questionsSnapshot.length} 条，每题一条，说明学生此题做对/错的依据、关键思路和需要改进之处；不得省略或合并。只返回 JSON: score(0到100整数), summary(总体评价), explanations(逐题分析字符串数组)。如果信息不足，在该题分析和 summary 中说明需老师复核。` },
      { role: "user", content: JSON.stringify({ title: exam.title, questions: exam.questionsSnapshot, answers }) },
    ], 6_000);
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const start = cleaned.indexOf("{"); const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Invalid exam score response.");
    const result = scoreSchema.parse(JSON.parse(cleaned.slice(start, end + 1)) as unknown);
    result.explanations = exam.questionsSnapshot.map((_, index) => result.explanations[index]?.trim() || "本题分析暂不可用，等待老师复核。");
    await db.update(examAttempts).set({ score: result.score, aiSummary: JSON.stringify(result) }).where(eq(examAttempts.id, attemptId));
  } catch (error) {
    console.error("AI exam scoring failed", error);
    await db.update(examAttempts).set({ aiSummary: "AI 判分暂不可用，等待老师复核。" }).where(eq(examAttempts.id, attemptId));
  }
}

export async function finalizeExpiredExamAttempt(exam: Exam, attempt: Attempt, now = new Date()) {
  if (attempt.submittedAt || now < deadlineFor(exam, attempt.startedAt)) return attempt;
  const db = requireDatabase();
  const deadline = deadlineFor(exam, attempt.startedAt);
  const [claimed] = await db.update(examAttempts).set({ submittedAt: deadline })
    .where(and(eq(examAttempts.id, attempt.id), isNull(examAttempts.submittedAt)))
    .returning({ id: examAttempts.id });
  if (claimed) await gradeExamAttempt(exam, attempt.id, attempt.answers);
  const [latest] = await db.select().from(examAttempts).where(eq(examAttempts.id, attempt.id)).limit(1);
  return latest;
}
