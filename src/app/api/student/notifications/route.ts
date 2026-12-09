import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms, exercises, practiceAssignments, studentNotifications, submissions } from "@/lib/db/schema";

export async function GET() {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以查看消息。" }, { status: 403 });
  try {
    const db = requireDatabase();
    const notifications = await db.select({
      id: studentNotifications.id,
      kind: studentNotifications.kind,
      createdAt: studentNotifications.createdAt,
      readAt: studentNotifications.readAt,
      assignmentId: practiceAssignments.id,
      exerciseTitle: exercises.title,
      classroomName: classrooms.name,
      teacherScore: submissions.teacherScore,
      aiScore: submissions.aiCorrectness,
    }).from(studentNotifications)
      .innerJoin(submissions, eq(studentNotifications.submissionId, submissions.id))
      .innerJoin(practiceAssignments, eq(submissions.assignmentId, practiceAssignments.id))
      .innerJoin(exercises, eq(submissions.exerciseId, exercises.id))
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .where(eq(studentNotifications.studentId, student.id))
      .orderBy(desc(studentNotifications.createdAt)).limit(100);
    return NextResponse.json({ notifications, unreadCount: notifications.filter((item) => !item.readAt).length });
  } catch (error) {
    console.error("Could not load student notifications", error);
    return NextResponse.json({ error: "暂时无法读取消息。" }, { status: 503 });
  }
}

const readSchema = z.object({ notificationId: z.string().uuid() });

export async function PATCH(request: Request) {
  const student = await getSession();
  if (!student) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (student.role !== "student") return NextResponse.json({ error: "只有学生账号可以处理消息。" }, { status: 403 });
  const parsed = readSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "消息编号无效。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const [updated] = await db.update(studentNotifications).set({ readAt: new Date() }).where(and(
      eq(studentNotifications.id, parsed.data.notificationId),
      eq(studentNotifications.studentId, student.id),
    )).returning({ id: studentNotifications.id });
    if (!updated) return NextResponse.json({ error: "找不到这条消息。" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Could not mark student notification as read", error);
    return NextResponse.json({ error: "暂时无法更新消息。" }, { status: 503 });
  }
}
