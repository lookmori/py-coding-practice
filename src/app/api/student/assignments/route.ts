import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, submissions } from "@/lib/db/schema";
import { isLegacyHintAttempt } from "@/lib/ai/legacy-hint-attempt";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生账号可以查看练习。" }, { status: 403 });
  try {
    const db = requireDatabase();
    const assignments = await db.select({
      id: practiceAssignments.id,
      classroomId: classrooms.id,
      classroomName: classrooms.name,
      exerciseId: exercises.id,
      batchId: exercises.batchId,
      batchTitle: exercises.batchTitle,
      title: exercises.title,
      prompt: exercises.prompt,
      statement: exercises.statement,
      difficulty: exercises.difficulty,
      language: exercises.language,
      assignedAt: practiceAssignments.createdAt,
    }).from(practiceAssignments)
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(classroomStudents, eq(classroomStudents.classroomId, classrooms.id))
      .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .where(and(eq(classroomStudents.studentId, user.id), eq(classroomStudents.active, true), ne(exercises.status, "archived")))
      .orderBy(asc(practiceAssignments.createdAt), asc(exercises.createdAt));
    const submitted = assignments.length ? await db.select({ assignmentId: submissions.assignmentId, state: submissions.state, aiAnalysis: submissions.aiAnalysis })
      .from(submissions)
      .where(and(eq(submissions.studentId, user.id), inArray(submissions.assignmentId, assignments.map((item) => item.id))))
      .orderBy(desc(submissions.submittedAt)) : [];
    const stateByAssignment = new Map<string, "confirmed" | "submitted">();
    for (const row of submitted) {
      if (!row.assignmentId || stateByAssignment.has(row.assignmentId) || isLegacyHintAttempt(row.aiAnalysis)) continue;
      stateByAssignment.set(row.assignmentId, row.state === "confirmed" ? "confirmed" : "submitted");
    }
    return NextResponse.json({ assignments: assignments.map((item) => ({ ...item, progress: stateByAssignment.get(item.id) ?? "todo" })) });
  } catch (error) {
    console.error("Could not load student assignments", error);
    return NextResponse.json({ error: "暂时无法读取练习列表。" }, { status: 503 });
  }
}
