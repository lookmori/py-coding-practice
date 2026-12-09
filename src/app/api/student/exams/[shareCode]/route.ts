import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, examAttempts, exams } from "@/lib/db/schema";
import { deadlineFor, finalizeExpiredExamAttempt, gradeExamAttempt } from "@/lib/exams/finalize";

type Context = { params: Promise<{ shareCode: string }> };
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("save"), answers: z.record(z.string(), z.unknown()) }),
  z.object({ action: z.literal("submit"), answers: z.record(z.string(), z.unknown()) }),
]);

async function getOwnedExam(shareCode: string, studentId: string) {
  const db = requireDatabase();
  const [exam] = await db.select().from(exams).innerJoin(classroomStudents, eq(classroomStudents.classroomId, exams.classroomId))
    .where(and(eq(exams.shareCode, shareCode), eq(classroomStudents.studentId, studentId), eq(classroomStudents.active, true))).limit(1);
  if (!exam || exam.exams.state === "archived") return null;
  return exam.exams;
}

function currentState(exam: typeof import("@/lib/db/schema").exams.$inferSelect, now: Date) {
  if (exam.state === "draft" || exam.state === "archived") return exam.state;
  if (exam.startsAt && exam.startsAt > now) return "scheduled";
  if (exam.endsAt && exam.endsAt <= now) return "ended";
  return "open";
}

export async function GET(_request: Request, context: Context) {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以访问学生考试。" }, { status: 403 });
  try {
    const { shareCode } = await context.params;
    const exam = await getOwnedExam(shareCode, student.id);
    if (!exam) return NextResponse.json({ error: "考试链接无效，或该考试不属于你的班级。" }, { status: 404 });
    const db = requireDatabase(); const now = new Date(); const state = currentState(exam, now);
    let [attempt] = await db.select().from(examAttempts).where(and(eq(examAttempts.examId, exam.id), eq(examAttempts.studentId, student.id))).limit(1);
    if (attempt) attempt = await finalizeExpiredExamAttempt(exam, attempt, now);
    const ended = state === "ended";
    const releaseAt = exam.solutionsReleaseAt ?? exam.endsAt;
    const solutionsReleased = ended && (!releaseAt || releaseAt <= now);
    const submittedAnalysis = solutionsReleased && attempt?.submittedAt && attempt.aiSummary?.startsWith("{") ? (() => { try { return JSON.parse(attempt.aiSummary) as { explanations?: string[] }; } catch { return null; } })() : null;
    const questions = exam.questionsSnapshot.map((question) => {
      if (!question || typeof question !== "object") return question;
      const copy = { ...question };
      if (!solutionsReleased) { delete copy.explanation; delete copy.tests; delete copy.rubric; delete copy.starterCode; }
      else if (Array.isArray(copy.tests)) copy.tests = copy.tests.map((test) => test && typeof test === "object" ? { ...test, visible: true } : test);
      return copy;
    });
    const deadline = attempt ? deadlineFor(exam, attempt.startedAt) : null;
    return NextResponse.json({
      exam: { id: exam.id, title: exam.title, description: exam.description, durationMinutes: exam.durationMinutes, startsAt: exam.startsAt, endsAt: exam.endsAt, state, ended, solutionsReleased, questions },
      attempt: attempt ? { id: attempt.id, startedAt: attempt.startedAt, deadline, submittedAt: attempt.submittedAt, answers: attempt.answers, score: solutionsReleased && attempt.submittedAt ? attempt.score : null, summary: solutionsReleased && attempt.submittedAt ? attempt.aiSummary : null, explanations: solutionsReleased && attempt.submittedAt ? (submittedAnalysis?.explanations ?? exam.questionsSnapshot.map(() => "本题分析暂不可用，等待老师复核。")) : [] } : null,
      releasedQuestions: solutionsReleased ? questions : [],
    });
  } catch (error) {
    console.error("Could not load student exam", error);
    return NextResponse.json({ error: "暂时无法读取考试。" }, { status: 503 });
  }
}

export async function POST(request: Request, context: Context) {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以参加考试。" }, { status: 403 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "答题内容无效。" }, { status: 400 });
  try {
    const { shareCode } = await context.params;
    const exam = await getOwnedExam(shareCode, student.id);
    if (!exam) return NextResponse.json({ error: "考试链接无效，或该考试不属于你的班级。" }, { status: 404 });
    const db = requireDatabase(); const now = new Date(); const state = currentState(exam, now);
    let [attempt] = await db.select().from(examAttempts).where(and(eq(examAttempts.examId, exam.id), eq(examAttempts.studentId, student.id))).limit(1);
    if (attempt && !attempt.submittedAt && now >= deadlineFor(exam, attempt.startedAt)) {
      await finalizeExpiredExamAttempt(exam, attempt, now);
      return NextResponse.json({ error: "答题时间已结束，系统已提交最后保存的答案。" }, { status: 410 });
    }
    if (state !== "open") return NextResponse.json({ error: state === "scheduled" ? "考试尚未开始。" : "考试已结束或未开放。" }, { status: 409 });
    if (parsed.data.action === "start") {
      if (!attempt) {
        await db.insert(examAttempts).values({ examId: exam.id, studentId: student.id }).onConflictDoNothing({ target: [examAttempts.examId, examAttempts.studentId] });
        [attempt] = await db.select().from(examAttempts).where(and(eq(examAttempts.examId, exam.id), eq(examAttempts.studentId, student.id))).limit(1);
      }
      return NextResponse.json({ attempt: { id: attempt.id, startedAt: attempt.startedAt, deadline: deadlineFor(exam, attempt.startedAt), answers: attempt.answers, submittedAt: attempt.submittedAt } });
    }
    if (!attempt) return NextResponse.json({ error: "请先开始考试。" }, { status: 409 });
    if (attempt.submittedAt) return NextResponse.json({ error: "答案已经提交，不能再修改。" }, { status: 409 });
    if (parsed.data.action === "save") {
      const [saved] = await db.update(examAttempts).set({ answers: parsed.data.answers })
        .where(and(eq(examAttempts.id, attempt.id), isNull(examAttempts.submittedAt)))
        .returning({ id: examAttempts.id });
      if (!saved) return NextResponse.json({ error: "答案已经提交，不能再修改。" }, { status: 409 });
      return NextResponse.json({ saved: true, savedAt: now });
    }

    const [submitted] = await db.update(examAttempts).set({ answers: parsed.data.answers, submittedAt: now })
      .where(and(eq(examAttempts.id, attempt.id), isNull(examAttempts.submittedAt)))
      .returning({ id: examAttempts.id });
    if (!submitted) return NextResponse.json({ error: "答案已经提交，不能再修改。" }, { status: 409 });
    await gradeExamAttempt(exam, submitted.id, parsed.data.answers);
    return NextResponse.json({ submitted: true, message: "答卷已提交。考试结束后可以查看成绩。" });
  } catch (error) {
    console.error("Could not save exam attempt", error);
    return NextResponse.json({ error: "无法保存答题内容，请稍后重试。" }, { status: 503 });
  }
}
