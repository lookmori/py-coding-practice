import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";
import { requestTeacherModel } from "@/lib/ai/provider";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, studentFeedbackReports, submissions, users } from "@/lib/db/schema";
import { narrativeSchema, parseAnswerAnalysis, type StudentFeedbackReport } from "@/lib/reports/student-feedback";

const inputSchema = z.object({ classroomId: z.string().uuid(), studentId: z.string().uuid(), days: z.union([z.literal(7), z.literal(30), z.literal(90)]) });

async function authorizedStudent(teacherId: string, classroomId: string, studentId: string) {
  const db = requireDatabase();
  const [row] = await db.select({ classroomName: classrooms.name, studentName: users.displayName })
    .from(classroomStudents)
    .innerJoin(classrooms, eq(classroomStudents.classroomId, classrooms.id))
    .innerJoin(users, eq(classroomStudents.studentId, users.id))
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.teacherId, teacherId), eq(classrooms.archived, false), eq(classroomStudents.studentId, studentId), eq(classroomStudents.active, true), eq(users.active, true)))
    .limit(1);
  return row;
}

export async function GET(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看阶段反馈。" }, { status: 403 });
  const classroomId = new URL(request.url).searchParams.get("classroomId") ?? "";
  const studentId = new URL(request.url).searchParams.get("studentId") ?? "";
  if (!z.string().uuid().safeParse(classroomId).success || !z.string().uuid().safeParse(studentId).success) return NextResponse.json({ error: "班级或学生无效。" }, { status: 400 });
  try {
    if (!await authorizedStudent(teacher.id, classroomId, studentId)) return NextResponse.json({ error: "找不到该学生，或你没有查看权限。" }, { status: 404 });
    const db = requireDatabase();
    const reports = await db.select({ id: studentFeedbackReports.id, shareCode: studentFeedbackReports.shareCode, periodDays: studentFeedbackReports.periodDays, periodStart: studentFeedbackReports.periodStart, periodEnd: studentFeedbackReports.periodEnd, createdAt: studentFeedbackReports.createdAt })
      .from(studentFeedbackReports).where(and(eq(studentFeedbackReports.teacherId, teacher.id), eq(studentFeedbackReports.classroomId, classroomId), eq(studentFeedbackReports.studentId, studentId)))
      .orderBy(desc(studentFeedbackReports.createdAt)).limit(30);
    return NextResponse.json({ reports });
  } catch (error) {
    console.error("Could not list student feedback reports", error);
    return NextResponse.json({ error: "读取阶段反馈失败。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以生成阶段反馈。" }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请选择班级、学生和有效的统计周期。" }, { status: 400 });

  const { classroomId, studentId, days } = parsed.data;
  try {
    const student = await authorizedStudent(teacher.id, classroomId, studentId);
    if (!student) return NextResponse.json({ error: "找不到该学生，或你没有生成权限。" }, { status: 404 });
    const db = requireDatabase();
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd);
    periodStart.setUTCHours(0, 0, 0, 0);
    periodStart.setUTCDate(periodStart.getUTCDate() - (days - 1));

    const assignments = await db.select({ id: practiceAssignments.id }).from(practiceAssignments)
      .where(and(eq(practiceAssignments.classroomId, classroomId), eq(practiceAssignments.teacherId, teacher.id)));
    const rows = assignments.length ? await db.select({
      id: submissions.id, exerciseId: exercises.id, title: exercises.title, statement: exercises.statement,
      score: submissions.teacherScore, aiScore: submissions.aiCorrectness, aiAnalysis: submissions.aiAnalysis,
      teacherFeedback: submissions.teacherFeedback, state: submissions.state, submittedAt: submissions.submittedAt,
    }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(exercises, eq(submissions.exerciseId, exercises.id))
      .where(and(eq(submissions.studentId, studentId), inArray(submissions.assignmentId, assignments.map((row) => row.id)), gte(submissions.submittedAt, periodStart)))
      .orderBy(desc(submissions.submittedAt)) : [];
    const meaningful = rows.filter((row) => !isLegacyHintAttempt(row.aiAnalysis));
    if (!meaningful.length) return NextResponse.json({ error: `这位学生最近 ${days} 天没有正式练习作答，暂时无法生成有依据的阶段反馈。` }, { status: 409 });

    const latestByExercise = new Map<string, typeof meaningful[number]>();
    for (const row of meaningful) if (!latestByExercise.has(row.exerciseId)) latestByExercise.set(row.exerciseId, row);
    const latest = [...latestByExercise.values()];
    const scores = meaningful.map((row) => row.score ?? row.aiScore).filter((score): score is number => score !== null);
    const mistakenRows = latest.filter((row) => (row.score ?? row.aiScore) !== null && (row.score ?? row.aiScore)! < 60);
    const contextRows = [...mistakenRows.slice(0, 20), ...latest.filter((row) => !mistakenRows.includes(row)).slice(0, Math.max(0, 35 - mistakenRows.length))];
    const context = contextRows.map((row) => ({ submissionId: row.id, title: row.title.slice(0, 100), question: row.statement.slice(0, 350), score: row.score ?? row.aiScore, diagnosis: parseAnswerAnalysis(row.aiAnalysis).slice(0, 650), teacherFeedback: row.teacherFeedback?.slice(0, 350) ?? null }));
    const stats = { submissions: meaningful.length, attemptedQuestions: latest.length, averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null, correctCount: latest.filter((row) => (row.score ?? row.aiScore) !== null && (row.score ?? row.aiScore)! >= 80).length, needsReviewCount: meaningful.filter((row) => row.state !== "confirmed").length };
    const messages: Array<{ role: "system" | "user"; content: string }> = [
      { role: "system", content: "你是一位温暖、准确的 Python 老师。根据真实的学生作答记录生成阶段成长反馈，只返回 JSON 对象，字段：encouragement 字符串、highlights 字符串数组、weakPoints 数组（每项 title/evidence/advice）、nextSteps 字符串数组，以及 mistakeReviews 数组（每项 submissionId/analysis）。mistakeReviews 针对输入中低于60分的作答，最多20题，每题用2至3句概括错误原因和改进方向；必须结合该题老师评语，若老师评语与AI初判不同，以老师复核意见为准；不要复述完整题目、代码或标准答案。以鼓励为主，只依据输入中的题目、评分、已有解析和老师评语，不得编造进步趋势、学习态度、未提供的知识点或考试表现。评分待复核时明确属于 AI 初判。若证据不足，少写薄弱点并说明需更多练习。" },
      { role: "user", content: JSON.stringify({ studentName: student.studentName, classroomName: student.classroomName, periodDays: days, stats, exercises: context }) },
    ];
    let narrative: z.infer<typeof narrativeSchema> | null = null;
    for (const maxTokens of [5_000, 7_000]) {
      try {
        const raw = await requestTeacherModel(teacher.id, messages, maxTokens);
        narrative = narrativeSchema.parse(JSON.parse(raw));
        break;
      } catch (error) {
        if (maxTokens === 7_000 || !(error instanceof SyntaxError || error instanceof z.ZodError || (error instanceof Error && ["MODEL_OUTPUT_TRUNCATED", "MODEL_RESPONSE_INVALID"].includes(error.message)))) throw error;
      }
    }
    if (!narrative) throw new Error("MODEL_RESPONSE_INVALID");
    const reviews = new Map(narrative.mistakeReviews?.map((item) => [item.submissionId, item.analysis]) ?? []);
    const mistakes = mistakenRows.map((row) => ({ title: row.title, score: row.score ?? row.aiScore, submittedAt: row.submittedAt.toISOString(), question: row.statement, diagnosis: parseAnswerAnalysis(row.aiAnalysis), teacherFeedback: row.teacherFeedback, analysis: reviews.get(row.id) }));
    const reportData: StudentFeedbackReport = {
      studentName: student.studentName, classroomName: student.classroomName, teacherName: teacher.displayName,
      periodDays: days, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString(), generatedAt: new Date().toISOString(),
      stats, narrative, mistakes,
    };
    const [report] = await db.insert(studentFeedbackReports).values({ teacherId: teacher.id, studentId, classroomId, shareCode: randomBytes(24).toString("hex"), periodDays: days, periodStart, periodEnd, reportData: reportData as unknown as Record<string, unknown> })
      .returning({ id: studentFeedbackReports.id, shareCode: studentFeedbackReports.shareCode, createdAt: studentFeedbackReports.createdAt });
    return NextResponse.json({ report }, { status: 201 });
  } catch (error) {
    console.error("Could not generate student feedback report", error);
    if (error instanceof Error && error.message === "ADMIN_MODEL_FALLBACK_EXPIRED") return NextResponse.json({ error: "管理员模型试用期已结束，请先配置老师自己的 API Key。" }, { status: 403 });
    if (error instanceof Error && error.message === "NO_MODEL_CONFIGURED") return NextResponse.json({ error: "请先在模型设置中配置可用的 AI 模型。" }, { status: 409 });
    if (error instanceof Error && error.message === "MODEL_HTTP_401") return NextResponse.json({ error: "模型 API Key 未通过验证，请在模型设置中重新测试。" }, { status: 502 });
    if (error instanceof Error && error.message === "MODEL_HTTP_429") return NextResponse.json({ error: "模型服务请求过多或额度不足，请稍后再试。" }, { status: 502 });
    if (error instanceof Error && ["MODEL_OUTPUT_TRUNCATED", "MODEL_RESPONSE_INVALID"].includes(error.message) || error instanceof SyntaxError || error instanceof z.ZodError) return NextResponse.json({ error: "模型返回的报告内容不完整，请缩短统计周期后重试。" }, { status: 502 });
    return NextResponse.json({ error: "生成阶段反馈失败，请检查模型配置后重试。" }, { status: 503 });
  }
}
