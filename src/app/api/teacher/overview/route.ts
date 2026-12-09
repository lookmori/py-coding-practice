import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, submissions, users } from "@/lib/db/schema";

export async function GET(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看教学概况。" }, { status: 403 });
  try {
    const db = requireDatabase();
    const periodDays = new URL(request.url).searchParams.get("days") === "30" ? 30 : 7;
    const periodStart = new Date(); periodStart.setUTCHours(0, 0, 0, 0); periodStart.setUTCDate(periodStart.getUTCDate() - (periodDays - 1));
    const teacherClasses = await db.select({ id: classrooms.id }).from(classrooms).where(and(eq(classrooms.teacherId, teacher.id), eq(classrooms.archived, false)));
    const classIds = teacherClasses.map((row) => row.id);
    const members = classIds.length ? await db.select({ studentId: classroomStudents.studentId, classroomId: classroomStudents.classroomId }).from(classroomStudents)
      .where(and(inArray(classroomStudents.classroomId, classIds), eq(classroomStudents.active, true))) : [];
    const totalStudents = new Set(members.map((member) => member.studentId)).size;
    const assignments = classIds.length ? await db.select({ id: practiceAssignments.id, classroomId: practiceAssignments.classroomId, createdAt: practiceAssignments.createdAt }).from(practiceAssignments)
      .where(and(eq(practiceAssignments.teacherId, teacher.id), inArray(practiceAssignments.classroomId, classIds))) : [];
    const activeAssignments = assignments.filter((assignment) => assignment.createdAt >= periodStart);
    const loadedSubmissions = assignments.length ? await db.select({
      id: submissions.id,
      assignmentId: submissions.assignmentId,
      studentId: submissions.studentId,
      state: submissions.state,
      score: submissions.teacherScore,
      aiScore: submissions.aiCorrectness,
      aiAnalysis: submissions.aiAnalysis,
      submittedAt: submissions.submittedAt,
      studentName: users.displayName,
      exerciseTitle: exercises.title,
      classroomName: classrooms.name,
    }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(exercises, eq(submissions.exerciseId, exercises.id))
      .innerJoin(users, eq(submissions.studentId, users.id))
      .where(and(eq(practiceAssignments.teacherId, teacher.id), inArray(practiceAssignments.id, assignments.map((assignment) => assignment.id)), gte(submissions.submittedAt, periodStart)))
      .orderBy(desc(submissions.submittedAt)) : [];
    const submissionsRows = loadedSubmissions.filter((row) => !isLegacyHintAttempt(row.aiAnalysis));
    const activeStudents = new Set(submissionsRows.map((row) => row.studentId)).size;
    const pendingRows = assignments.length ? await db.select({ aiAnalysis: submissions.aiAnalysis }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .where(and(eq(practiceAssignments.teacherId, teacher.id), ne(submissions.state, "confirmed"))) : [];
    const pendingReview = pendingRows.filter((row) => !isLegacyHintAttempt(row.aiAnalysis)).length;
    const scores = submissionsRows.map((row) => row.score ?? row.aiScore).filter((score): score is number => score !== null);
    const averageAccuracy = scores.length ? Math.round(scores.reduce((total, score) => total + score, 0) / scores.length) : null;
    const membersByClass = new Map<string, Set<string>>();
    for (const member of members) membersByClass.set(member.classroomId, new Set([...(membersByClass.get(member.classroomId) ?? []), member.studentId]));
    const expected = activeAssignments.reduce((total, assignment) => total + (membersByClass.get(assignment.classroomId)?.size ?? 0), 0);
    const completed = new Set(submissionsRows.filter((row) => row.assignmentId && activeAssignments.some((assignment) => assignment.id === row.assignmentId)).map((row) => `${row.assignmentId}:${row.studentId}`)).size;
    const activity = Array.from({ length: periodDays }, (_, index) => {
      const day = new Date(periodStart.getTime() + index * 24 * 60 * 60 * 1000);
      const dayKey = day.toISOString().slice(0, 10);
      const dayRows = submissionsRows.filter((row) => row.submittedAt.toISOString().slice(0, 10) === dayKey);
      return { date: dayKey, submissions: dayRows.length, activeStudents: new Set(dayRows.map((row) => row.studentId)).size };
    });
    return NextResponse.json({
      periodDays,
      metrics: { activeStudents, totalStudents, completionRate: expected ? Math.round(completed / expected * 100) : 0, pendingReview, averageAccuracy, hasAssignments: activeAssignments.length > 0 },
      activity,
      recentSubmissions: submissionsRows.slice(0, 8).map((row) => ({ id: row.id, studentName: row.studentName, exerciseTitle: row.exerciseTitle, classroomName: row.classroomName, score: row.score ?? row.aiScore, state: row.state, submittedAt: row.submittedAt })),
    });
  } catch (error) {
    console.error("Could not load teacher overview", error);
    return NextResponse.json({ error: "暂时无法读取班级概况。" }, { status: 503 });
  }
}
