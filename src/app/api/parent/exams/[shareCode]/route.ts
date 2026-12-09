import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, examAttempts, exams } from "@/lib/db/schema";
import { finalizeExpiredExamAttempt } from "@/lib/exams/finalize";

type Context = { params: Promise<{ shareCode: string }> };

export async function GET(_request: Request, context: Context) {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录学生账号。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "请使用学生账号查看考试结果。" }, { status: 403 });
  try {
    const { shareCode } = await context.params; const db = requireDatabase();
    const [owned] = await db.select().from(exams).innerJoin(classroomStudents, eq(classroomStudents.classroomId, exams.classroomId))
      .where(and(eq(exams.parentShareCode, shareCode), eq(classroomStudents.studentId, student.id), eq(classroomStudents.active, true))).limit(1);
    if (!owned || owned.exams.state === "archived") return NextResponse.json({ error: "结果链接无效，或该学生不属于此考试班级。" }, { status: 404 });
    const exam = owned.exams; const now = new Date();
    if (!exam.endsAt || exam.endsAt > now) return NextResponse.json({ error: "考试结束后才能查看成绩。" }, { status: 403 });
    let [attempt] = await db.select()
      .from(examAttempts).where(and(eq(examAttempts.examId, exam.id), eq(examAttempts.studentId, student.id))).limit(1);
    if (attempt) attempt = await finalizeExpiredExamAttempt(exam, attempt, now);
    return NextResponse.json({ result: { title: exam.title, description: exam.description, endedAt: exam.endsAt, submitted: Boolean(attempt?.submittedAt), score: attempt?.score ?? null } });
  } catch (error) {
    console.error("Could not load parent exam result", error);
    return NextResponse.json({ error: "暂时无法读取考试成绩。" }, { status: 503 });
  }
}
