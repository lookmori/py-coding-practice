import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, exercises, practiceAssignments, wrongBookAttempts } from "@/lib/db/schema";
import { getEffectiveModelConfig } from "@/lib/ai/provider";
import { answerAnalysisSkill } from "@/lib/ai/answer-analysis-skill";
import { decryptSecret } from "@/lib/security/secret";
import { isAllowedProviderUrl } from "@/lib/security/provider-url";
import { runIsolatedPython } from "@/lib/runner";
import { getStudentWrongBookRound } from "@/lib/wrong-book";

const input = z.object({ assignmentId: z.string().uuid(), code: z.string().trim().min(1).max(100_000) });
const verdictSchema = z.object({
  correctness: z.enum(["correct", "incorrect", "uncertain"]),
  confidence: z.number().min(0).max(1),
  score: z.number().int().min(0).max(100),
  explanation: z.string().min(1).max(8_000),
  questionAnalysis: z.string().max(8_000).default(""),
  studentApproach: z.string().max(8_000).default(""),
  issues: z.array(z.string().max(500)).max(20),
  suggestions: z.array(z.string().max(500)).max(20),
});

export async function POST(request: Request, context: { params: Promise<{ shareCode: string }> }) {
  const user = await getSession();
  if (!user || user.role !== "student") return NextResponse.json({ error: "请使用学生账号登录。" }, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请提交有效的题目和代码。" }, { status: 400 });
  try {
    const { shareCode } = await context.params;
    const round = await getStudentWrongBookRound(user.id, shareCode);
    if (!round || !round.questions.some((item) => item.assignmentId === parsed.data.assignmentId)) return NextResponse.json({ error: "这道题不在当前错题本中。" }, { status: 404 });
    const db = requireDatabase();
    const [assignment] = await db.select({
      title: exercises.title, statement: exercises.statement, tests: exercises.tests, rubric: exercises.rubric,
      teacherId: practiceAssignments.teacherId,
    }).from(practiceAssignments)
      .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .innerJoin(classroomStudents, eq(classroomStudents.classroomId, practiceAssignments.classroomId))
      .where(and(eq(practiceAssignments.id, parsed.data.assignmentId), eq(classroomStudents.studentId, user.id), eq(classroomStudents.active, true), ne(exercises.status, "archived"))).limit(1);
    if (!assignment) return NextResponse.json({ error: "练习已不可访问。" }, { status: 404 });
    const [attempt] = await db.insert(wrongBookAttempts).values({
      roundId: round.id, assignmentId: parsed.data.assignmentId, studentId: user.id, code: parsed.data.code,
    }).onConflictDoNothing().returning({ id: wrongBookAttempts.id });
    if (!attempt) return NextResponse.json({ error: "本轮这道题已经提交，只能查看。请生成下一轮错题本。" }, { status: 409 });

    try {
      const effectiveModel = await getEffectiveModelConfig(assignment.teacherId, true);
      const model = effectiveModel?.config;
      if (!model) throw new Error("AI model is not configured.");
      const base = model.baseUrl ?? (model.provider === "deepseek" ? "https://api.deepseek.com" : "https://api.openai.com/v1");
      if (!isAllowedProviderUrl(base)) throw new Error("Model provider URL is not allowlisted.");
      const execution = await runIsolatedPython(parsed.data.code, assignment.tests).catch(() => ({ configured: false as const }));
      const runtimeResult = execution.configured ? execution.result : null;
      const response = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(45_000),
        headers: { authorization: `Bearer ${decryptSecret(model.encryptedApiKey)}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: model.model, temperature: 0.1, response_format: { type: "json_object" },
          messages: [
            { role: "system", content: answerAnalysisSkill.systemPrompt },
            { role: "user", content: JSON.stringify({ task: assignment.title, requirements: assignment.statement, rubric: assignment.rubric, visibleExamples: assignment.tests.filter((test) => test.visible), runtimeResult, studentCode: parsed.data.code }) },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Model provider returned HTTP ${response.status}.`);
      const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const content = body.choices?.[0]?.message?.content;
      if (!content || content.length > 12_000) throw new Error("Model provider returned an invalid response.");
      const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("AI response did not contain JSON.");
      const raw = verdictSchema.parse(JSON.parse(cleaned.slice(start, end + 1)));
      // A solution judged incorrect must remain in the notebook even if the model's raw numeric score is high.
      const review = { ...raw, score: raw.correctness === "incorrect" ? Math.min(59, raw.score + 5) : raw.score };
      const state = review.correctness === "uncertain" || review.confidence < 0.65 ? "needs_teacher" : "confirmed";
      await db.update(wrongBookAttempts).set({ aiCorrectness: review.score, aiAnalysis: JSON.stringify(review), state }).where(eq(wrongBookAttempts.id, attempt.id));
      return NextResponse.json({ state, review }, { status: 201 });
    } catch (error) {
      console.error("Wrong book AI review failed", error);
      await db.update(wrongBookAttempts).set({ state: "needs_teacher", aiAnalysis: "AI 暂时无法评分。本题仍保留在错题本中。" }).where(eq(wrongBookAttempts.id, attempt.id));
      return NextResponse.json({ state: "needs_teacher", message: "作答已保存。AI 暂时无法评分，本题仍保留在错题本中。" }, { status: 201 });
    }
  } catch (error) {
    console.error("Could not submit wrong book attempt", error);
    return NextResponse.json({ error: "提交失败，请稍后重试。" }, { status: 503 });
  }
}
