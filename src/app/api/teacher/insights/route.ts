import { and, asc, count, eq, gte, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, submissions, users } from "@/lib/db/schema";

function mean(values: number[]) {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

export async function GET(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看学习分析。" }, { status: 403 });

  const url = new URL(request.url);
  const classroomId = url.searchParams.get("classroomId") ?? "";
  const requestedDays = Number(url.searchParams.get("days") ?? "30");
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;

  try {
    const db = requireDatabase();
    const classRows = await db.select({ id: classrooms.id, name: classrooms.name, studentCount: count(classroomStudents.studentId) })
      .from(classrooms)
      .leftJoin(classroomStudents, and(eq(classroomStudents.classroomId, classrooms.id), eq(classroomStudents.active, true)))
      .where(and(eq(classrooms.teacherId, teacher.id), eq(classrooms.archived, false)))
      .groupBy(classrooms.id).orderBy(asc(classrooms.name));

    if (!classroomId) return NextResponse.json({ classrooms: classRows, analytics: null });
    const classroom = classRows.find((row) => row.id === classroomId);
    if (!classroom) return NextResponse.json({ error: "找不到该班级，或你没有查看权限。" }, { status: 404 });

    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const roster = await db.select({ id: users.id, name: users.displayName })
      .from(classroomStudents).innerJoin(users, eq(classroomStudents.studentId, users.id))
      .where(and(eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.active, true)))
      .orderBy(asc(users.displayName));
    const assignments = await db.select({ id: practiceAssignments.id, exerciseId: exercises.id, title: exercises.title, createdAt: practiceAssignments.createdAt })
      .from(practiceAssignments).innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .where(and(eq(practiceAssignments.teacherId, teacher.id), eq(practiceAssignments.classroomId, classroomId), gte(practiceAssignments.createdAt, start)))
      .orderBy(asc(practiceAssignments.createdAt));
    const assignmentIds = assignments.map((assignment) => assignment.id);
    const rows = assignmentIds.length ? await db.select({
      studentId: users.id,
      studentName: users.displayName,
      assignmentId: submissions.assignmentId,
      exerciseId: exercises.id,
      exerciseTitle: exercises.title,
      state: submissions.state,
      teacherScore: submissions.teacherScore,
      aiScore: submissions.aiCorrectness,
      aiAnalysis: submissions.aiAnalysis,
      submittedAt: submissions.submittedAt,
    }).from(submissions)
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(exercises, eq(submissions.exerciseId, exercises.id))
      .innerJoin(users, eq(submissions.studentId, users.id))
      .innerJoin(classroomStudents, and(eq(classroomStudents.studentId, submissions.studentId), eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.active, true)))
      .where(and(eq(practiceAssignments.classroomId, classroomId), inArray(practiceAssignments.id, assignmentIds), gte(submissions.submittedAt, start)))
      .orderBy(asc(submissions.submittedAt)).limit(10_000) : [];
    const meaningfulRows = rows.filter((row) => !isLegacyHintAttempt(row.aiAnalysis));

    const scoresByStudent = new Map<string, number[]>();
    const assignmentsByStudent = new Map<string, Set<string>>();
    const lastActiveByStudent = new Map<string, Date>();
    const pendingByStudent = new Map<string, number>();
    const submissionCountByStudent = new Map<string, number>();
    const scoreByDay = new Map<string, number[]>();
    const submissionsByDay = new Map<string, typeof rows>();
    const scoreByExercise = new Map<string, { title: string; scores: number[]; count: number }>();

    for (const row of meaningfulRows) {
      submissionCountByStudent.set(row.studentId, (submissionCountByStudent.get(row.studentId) ?? 0) + 1);
      const score = row.teacherScore ?? row.aiScore;
      if (score !== null) {
        scoresByStudent.set(row.studentId, [...(scoresByStudent.get(row.studentId) ?? []), score]);
        const dayKey = row.submittedAt.toISOString().slice(0, 10);
        scoreByDay.set(dayKey, [...(scoreByDay.get(dayKey) ?? []), score]);
        const questionStats = scoreByExercise.get(row.exerciseId) ?? { title: row.exerciseTitle, scores: [], count: 0 };
        questionStats.scores.push(score);
        scoreByExercise.set(row.exerciseId, questionStats);
      }
      const questionStats = scoreByExercise.get(row.exerciseId) ?? { title: row.exerciseTitle, scores: [], count: 0 };
      questionStats.count += 1;
      scoreByExercise.set(row.exerciseId, questionStats);
      if (row.assignmentId) assignmentsByStudent.set(row.studentId, new Set([...(assignmentsByStudent.get(row.studentId) ?? []), row.assignmentId]));
      lastActiveByStudent.set(row.studentId, row.submittedAt);
      if (row.state !== "confirmed") pendingByStudent.set(row.studentId, (pendingByStudent.get(row.studentId) ?? 0) + 1);
      const dayKey = row.submittedAt.toISOString().slice(0, 10);
      submissionsByDay.set(dayKey, [...(submissionsByDay.get(dayKey) ?? []), row]);
    }

    const totalScoreList = meaningfulRows.map((row) => row.teacherScore ?? row.aiScore).filter((value): value is number => value !== null);
    const denominator = assignments.length * roster.length;
    const completed = new Set(meaningfulRows.filter((row) => row.assignmentId).map((row) => `${row.assignmentId}:${row.studentId}`)).size;
    const studentRows = roster.map((student) => {
      const scores = scoresByStudent.get(student.id) ?? [];
      const completedAssignments = assignmentsByStudent.get(student.id)?.size ?? 0;
      return {
        id: student.id,
        name: student.name,
        submissions: submissionCountByStudent.get(student.id) ?? 0,
        averageScore: mean(scores),
        completionRate: assignments.length ? Math.round(completedAssignments / assignments.length * 100) : 0,
        pendingReview: pendingByStudent.get(student.id) ?? 0,
        lastActiveAt: lastActiveByStudent.get(student.id)?.toISOString() ?? null,
      };
    }).sort((a, b) => (a.averageScore ?? 101) - (b.averageScore ?? 101) || b.submissions - a.submissions);

    const trend = Array.from({ length: days }, (_, index) => {
      const day = new Date(start.getTime() + index * 24 * 60 * 60 * 1000);
      const key = day.toISOString().slice(0, 10);
      const dailyRows = submissionsByDay.get(key) ?? [];
      return { date: key, submissions: dailyRows.length, activeStudents: new Set(dailyRows.map((row) => row.studentId)).size, averageScore: mean(scoreByDay.get(key) ?? []) };
    });

    const exercisePerformance = [...scoreByExercise.entries()].map(([id, item]) => ({ id, title: item.title, submissions: item.count, averageScore: mean(item.scores) }))
      .sort((a, b) => (a.averageScore ?? 101) - (b.averageScore ?? 101) || b.submissions - a.submissions);
    const scoredStudents = studentRows.filter((student) => student.averageScore !== null);
    return NextResponse.json({ classrooms: classRows, analytics: {
      classroom: { id: classroom.id, name: classroom.name }, periodDays: days, studentCount: roster.length,
      assignmentCount: assignments.length, submissionCount: meaningfulRows.length, averageScore: mean(totalScoreList),
      completionRate: denominator ? Math.min(100, Math.round(completed / denominator * 100)) : 0,
      pendingReview: meaningfulRows.filter((row) => row.state !== "confirmed").length,
      studentsNeedingAttention: scoredStudents.filter((student) => student.averageScore !== null && student.averageScore < 60).length,
      trend, students: studentRows, exercisePerformance,
    } });
  } catch (error) {
    console.error("Could not load teacher learning insights", error);
    return NextResponse.json({ error: "暂时无法读取学习分析，请稍后重试。" }, { status: 503 });
  }
}
