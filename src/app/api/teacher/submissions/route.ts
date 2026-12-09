import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";
import { classroomStudents, classrooms, exercises, practiceAssignments, studentNotifications, submissionComments, submissions, users } from "@/lib/db/schema";

export async function GET() {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看学生作答。" }, { status: 403 });
  try {
    const db = requireDatabase();
    const loadedRows = await db.select({
      id: submissions.id,
      state: submissions.state,
      code: submissions.code,
      aiCorrectness: submissions.aiCorrectness,
      aiAnalysis: submissions.aiAnalysis,
      runtimeResult: submissions.runtimeResult,
      teacherScore: submissions.teacherScore,
      teacherFeedback: submissions.teacherFeedback,
      submittedAt: submissions.submittedAt,
      assignmentId: practiceAssignments.id,
      exerciseId: exercises.id,
      studentId: users.id,
      studentName: users.displayName,
      studentUsername: users.username,
      exerciseTitle: exercises.title,
      exerciseStatement: exercises.statement,
      classroomName: classrooms.name,
      classroomId: classrooms.id,
    }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(exercises, eq(submissions.exerciseId, exercises.id))
      .innerJoin(users, eq(submissions.studentId, users.id))
      .where(eq(classrooms.teacherId, teacher.id))
      .orderBy(desc(submissions.submittedAt));
    const rows = loadedRows.filter((row) => !isLegacyHintAttempt(row.aiAnalysis));
    const comments = rows.length ? await db.select({ submissionId: submissionComments.submissionId, body: submissionComments.body, createdAt: submissionComments.createdAt, authorName: users.displayName })
      .from(submissionComments).innerJoin(users, eq(submissionComments.authorId, users.id))
      .where(inArray(submissionComments.submissionId, rows.map((row) => row.id))).orderBy(submissionComments.createdAt) : [];
    const bySubmission = new Map<string, typeof comments>();
    for (const comment of comments) bySubmission.set(comment.submissionId, [...(bySubmission.get(comment.submissionId) ?? []), comment]);
    const roster = await db.select({ classroomId: classrooms.id, studentId: users.id, studentName: users.displayName, studentUsername: users.username })
      .from(classroomStudents).innerJoin(classrooms, eq(classroomStudents.classroomId, classrooms.id))
      .innerJoin(users, eq(classroomStudents.studentId, users.id))
      .where(and(eq(classrooms.teacherId, teacher.id), eq(classroomStudents.active, true), eq(users.active, true)));
    return NextResponse.json({ submissions: rows.map((row) => ({ ...row, comments: bySubmission.get(row.id) ?? [] })), roster });
  } catch (error) {
    console.error("Could not load teacher submissions", error);
    return NextResponse.json({ error: "暂时无法读取学生作答。" }, { status: 503 });
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("comment"), submissionId: z.string().uuid(), body: z.string().trim().min(1).max(4_000) }),
  z.object({ action: z.literal("review"), submissionId: z.string().uuid(), score: z.number().int().min(0).max(100), feedback: z.string().trim().max(4_000) }),
]);

export async function POST(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以回复学生作答。" }, { status: 403 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "反馈内容无效。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const [ownedSubmission] = await db.select({ id: submissions.id, studentId: submissions.studentId }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .where(and(eq(submissions.id, parsed.data.submissionId), eq(classrooms.teacherId, teacher.id))).limit(1);
    if (!ownedSubmission) return NextResponse.json({ error: "找不到作答，或你没有复核权限。" }, { status: 404 });
    if (parsed.data.action === "comment") {
      const [comment] = await db.insert(submissionComments).values({ submissionId: ownedSubmission.id, authorId: teacher.id, body: parsed.data.body }).returning({ id: submissionComments.id, body: submissionComments.body, createdAt: submissionComments.createdAt });
      await db.insert(studentNotifications).values({ studentId: ownedSubmission.studentId, submissionId: ownedSubmission.id, kind: "comment" });
      return NextResponse.json({ comment }, { status: 201 });
    }
    const [updated] = await db.update(submissions).set({
      teacherScore: parsed.data.score,
      teacherFeedback: parsed.data.feedback,
      reviewedBy: teacher.id,
      reviewedAt: new Date(),
      state: "confirmed",
    }).where(eq(submissions.id, ownedSubmission.id)).returning({ id: submissions.id, teacherScore: submissions.teacherScore, state: submissions.state, teacherFeedback: submissions.teacherFeedback });
    await db.insert(studentNotifications).values({ studentId: ownedSubmission.studentId, submissionId: ownedSubmission.id, kind: "review" });
    return NextResponse.json({ submission: updated });
  } catch (error) {
    console.error("Could not save teacher feedback", error);
    return NextResponse.json({ error: "保存老师反馈失败。" }, { status: 503 });
  }
}
