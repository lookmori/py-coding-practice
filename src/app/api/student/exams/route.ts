import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, examAttempts, exams } from "@/lib/db/schema";

export async function GET() {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以查看考试。" }, { status: 403 });
  try {
    const rows = await requireDatabase().select({ id: exams.id, shareCode: exams.shareCode, title: exams.title, description: exams.description, state: exams.state, durationMinutes: exams.durationMinutes, startsAt: exams.startsAt, endsAt: exams.endsAt, attemptStartedAt: examAttempts.startedAt, attemptSubmittedAt: examAttempts.submittedAt })
      .from(exams).innerJoin(classroomStudents, eq(classroomStudents.classroomId, exams.classroomId))
      .leftJoin(examAttempts, and(eq(examAttempts.examId, exams.id), eq(examAttempts.studentId, student.id)))
      .where(and(eq(classroomStudents.studentId, student.id), eq(classroomStudents.active, true)));
    const now = new Date();
    const available = rows.map((exam) => {
      const effectiveState = exam.state === "archived" || exam.state === "draft" ? exam.state : exam.startsAt && exam.startsAt > now ? "scheduled" : exam.endsAt && exam.endsAt <= now ? "ended" : "open";
      const personalDeadline = exam.attemptStartedAt ? new Date(exam.attemptStartedAt.getTime() + exam.durationMinutes * 60_000) : null;
      const deadline = personalDeadline && exam.endsAt && exam.endsAt < personalDeadline ? exam.endsAt : personalDeadline;
      const attemptStatus = exam.attemptSubmittedAt ? "submitted" : exam.attemptStartedAt ? deadline && deadline <= now ? "expired" : "in_progress" : "not_started";
      return { ...exam, effectiveState, attemptStatus, attemptDeadline: deadline };
    });
    return NextResponse.json({ exams: available.filter((exam) => exam.effectiveState !== "draft" && exam.effectiveState !== "archived") });
  } catch (error) {
    console.error("Could not load student exams", error);
    return NextResponse.json({ error: "暂时无法读取考试。" }, { status: 503 });
  }
}
