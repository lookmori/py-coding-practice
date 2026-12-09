import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, studentNotifications, submissions } from "@/lib/db/schema";
import { getEffectiveModelConfig } from "@/lib/ai/provider";
import { decryptSecret } from "@/lib/security/secret";
import { isAllowedProviderUrl } from "@/lib/security/provider-url";
import { runIsolatedPython } from "@/lib/runner";
import { answerAnalysisSkill } from "@/lib/ai/answer-analysis-skill";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";

const submissionSchema = z.object({
  assignmentId: z.string().uuid(),
  code: z.string().max(100_000).default(""),
});
const reviewSchema = z.object({
  correctness: z.enum(["correct", "incorrect", "uncertain"]),
  confidence: z.number().min(0).max(1),
  score: z.number().int().min(0).max(100),
  explanation: z.string().min(1).max(8_000),
  questionAnalysis: z.string().max(8_000).default(""),
  studentApproach: z.string().max(8_000).default(""),
  issues: z.array(z.string().max(500)).max(20),
  suggestions: z.array(z.string().max(500)).max(20),
});

function extractJson(value: string) {
  const cleaned = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI response did not contain a JSON object.");
  return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生账号可以提交练习。" }, { status: 403 });
  const parsed = submissionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "练习提交内容无效。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const [assignment] = await db.select({
      assignmentId: practiceAssignments.id,
      exerciseId: exercises.id,
      teacherId: classrooms.teacherId,
      title: exercises.title,
      statement: exercises.statement,
      tests: exercises.tests,
      rubric: exercises.rubric,
    }).from(practiceAssignments)
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(classroomStudents, eq(classroomStudents.classroomId, classrooms.id))
      .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .where(and(
        eq(practiceAssignments.id, parsed.data.assignmentId),
        eq(classroomStudents.studentId, user.id),
        eq(classroomStudents.active, true),
        ne(exercises.status, "archived"),
      )).limit(1);
    if (!assignment) return NextResponse.json({ error: "找不到这项练习，或你没有访问权限。" }, { status: 404 });

    const existingSubmissions = await db.select({ id: submissions.id, aiAnalysis: submissions.aiAnalysis }).from(submissions).where(and(
      eq(submissions.assignmentId, assignment.assignmentId),
      eq(submissions.studentId, user.id),
    )).orderBy(desc(submissions.submittedAt));
    const existingSubmission = existingSubmissions[0];
    const replacingLegacyHint = existingSubmission && isLegacyHintAttempt(existingSubmission.aiAnalysis);
    if (existingSubmissions.some((item) => !isLegacyHintAttempt(item.aiAnalysis))) return NextResponse.json({ error: "这道题已经提交，答案已锁定，只能查看。" }, { status: 409 });

    const execution = parsed.data.code.trim() ? await runIsolatedPython(parsed.data.code, assignment.tests).catch((error: unknown) => {
      console.error("Sandbox execution failed during submission", error);
      return { configured: false as const };
    }) : { configured: false as const };
    const runtimeResult = execution.configured ? execution.result : null;

    const effectiveModel = await getEffectiveModelConfig(assignment.teacherId, true);
    const model = effectiveModel?.config;
    let submissionId: string;
    if (replacingLegacyHint && existingSubmission) {
      submissionId = existingSubmission.id;
      await db.update(submissions).set({
        code: parsed.data.code,
        state: "ai_review",
        aiCorrectness: null,
        aiAnalysis: null,
        runtimeResult,
        teacherScore: null,
        teacherFeedback: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: new Date(),
      }).where(eq(submissions.id, submissionId));
    } else {
      const [submission] = await db.insert(submissions).values({
        assignmentId: assignment.assignmentId,
        exerciseId: assignment.exerciseId,
        studentId: user.id,
        code: parsed.data.code,
        state: "ai_review",
        runtimeResult,
      }).returning({ id: submissions.id });
      submissionId = submission.id;
    }

    if (!model) {
      const message = effectiveModel?.source === "expired"
        ? "教师的管理员临时模型已到期，AI 判题已暂停，老师配置个人 API Key 后可恢复。答案已提交，等待老师复核。"
        : "老师尚未配置 AI 模型，请老师复核这份答案。";
      await db.update(submissions).set({ state: "needs_teacher", aiAnalysis: message }).where(eq(submissions.id, submissionId));
      return NextResponse.json({ submissionId, state: "needs_teacher", message }, { status: 201 });
    }

    try {
      const apiKey = decryptSecret(model.encryptedApiKey);
      const base = model.baseUrl ?? (model.provider === "deepseek" ? "https://api.deepseek.com" : "https://api.openai.com/v1");
      if (!isAllowedProviderUrl(base)) throw new Error("Model provider URL is not allowlisted.");
      const endpoint = `${base.replace(/\/+$/, "")}/chat/completions`;
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(45_000),
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: model.model,
          temperature: 0.1,
          response_format: { type: "json_object" },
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
      const rawVerdict = reviewSchema.parse(extractJson(content));
      // Give a small process-credit lift without changing a failing grade into a pass.
      const verdict = {
        ...rawVerdict,
        score: rawVerdict.correctness === "incorrect" && parsed.data.code.trim()
          ? Math.min(rawVerdict.score < 60 ? 59 : 89, rawVerdict.score + 5)
          : rawVerdict.score,
      };
      const needsTeacher = verdict.correctness === "uncertain" || verdict.confidence < 0.65;
      const state = needsTeacher ? "needs_teacher" : "confirmed";
      await db.update(submissions).set({
        state,
        aiCorrectness: verdict.score,
        aiAnalysis: JSON.stringify(verdict),
      }).where(eq(submissions.id, submissionId));
      try {
        await db.insert(studentNotifications).values({ studentId: user.id, submissionId, kind: "ai_review" });
      } catch (notificationError) {
        console.error("Could not create AI review notification", notificationError);
      }
      return NextResponse.json({ submissionId, state, review: verdict }, { status: 201 });
    } catch (error) {
      console.error("AI review failed", error);
      await db.update(submissions).set({ state: "needs_teacher", aiAnalysis: "AI 判题暂不可用，请老师复核这份答案。" }).where(eq(submissions.id, submissionId));
      return NextResponse.json({ submissionId, state: "needs_teacher", message: "答案已保存，AI 判题暂不可用，已转交老师复核。" }, { status: 201 });
    }
  } catch (error) {
    console.error("Could not save student submission", error);
    return NextResponse.json({ error: "提交失败，请稍后重试。" }, { status: 503 });
  }
}
