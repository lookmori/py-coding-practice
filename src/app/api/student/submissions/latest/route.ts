import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";
import { classroomStudents, classrooms, practiceAssignments, submissionComments, submissions, users } from "@/lib/db/schema";

export async function GET(request: Request) {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以查看自己的反馈。" }, { status: 403 });
  const assignmentId = new URL(request.url).searchParams.get("assignmentId");
  if (!assignmentId) return NextResponse.json({ error: "缺少练习编号。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const [assignment] = await db.select({ id: practiceAssignments.id }).from(practiceAssignments)
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(classroomStudents, eq(classroomStudents.classroomId, classrooms.id))
      .where(and(eq(practiceAssignments.id, assignmentId), eq(classroomStudents.studentId, student.id), eq(classroomStudents.active, true))).limit(1);
    if (!assignment) return NextResponse.json({ error: "找不到这项练习，或你没有访问权限。" }, { status: 404 });
    const [submission] = await db.select({ id: submissions.id, state: submissions.state, code: submissions.code, aiAnalysis: submissions.aiAnalysis, aiCorrectness: submissions.aiCorrectness, teacherScore: submissions.teacherScore, teacherFeedback: submissions.teacherFeedback, submittedAt: submissions.submittedAt })
      .from(submissions).where(and(eq(submissions.assignmentId, assignment.id), eq(submissions.studentId, student.id))).orderBy(desc(submissions.submittedAt)).limit(1);
    if (!submission) return NextResponse.json({ submission: null, comments: [] });
    if (isLegacyHintAttempt(submission.aiAnalysis)) return NextResponse.json({ submission: null, comments: [], legacyHint: true });
    const comments = await db.select({ body: submissionComments.body, authorName: users.displayName, createdAt: submissionComments.createdAt })
      .from(submissionComments).innerJoin(users, eq(submissionComments.authorId, users.id)).where(eq(submissionComments.submissionId, submission.id)).orderBy(submissionComments.createdAt);
    let review = null;
    try { review = submission.aiAnalysis ? JSON.parse(submission.aiAnalysis) : null; } catch { /* Preserve legacy plain-text analysis for the status message. */ }
    return NextResponse.json({ submission: { ...submission, review }, comments });
  } catch (error) {
    console.error("Could not load student feedback", error);
    return NextResponse.json({ error: "暂时无法读取答题反馈。" }, { status: 503 });
  }
}
