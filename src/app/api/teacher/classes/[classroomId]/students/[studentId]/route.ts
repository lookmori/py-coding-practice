import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, users } from "@/lib/db/schema";

type Context = { params: Promise<{ classroomId: string; studentId: string }> };
const schema = z.object({
  username: z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}._-]+$/u),
  displayName: z.string().trim().min(1).max(100),
});

async function findMembership(classroomId: string, studentId: string, teacherId: string) {
  const [row] = await requireDatabase().select({ studentId: classroomStudents.studentId })
    .from(classroomStudents).innerJoin(classrooms, eq(classrooms.id, classroomStudents.classroomId))
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.teacherId, teacherId), eq(classrooms.archived, false), eq(classroomStudents.studentId, studentId), eq(classroomStudents.active, true))).limit(1);
  return row;
}

export async function PATCH(request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以编辑学生资料。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写有效的登录名和学生姓名。" }, { status: 400 });
  try {
    const { classroomId, studentId } = await context.params;
    if (!await findMembership(classroomId, studentId, teacher.id)) return NextResponse.json({ error: "学生不在这个班级中。" }, { status: 404 });
    const [student] = await requireDatabase().update(users).set({ username: parsed.data.username, displayName: parsed.data.displayName })
      .where(and(eq(users.id, studentId), eq(users.role, "student"))).returning({ id: users.id, username: users.username, displayName: users.displayName });
    return NextResponse.json({ student });
  } catch (error) {
    console.error("Could not update student", error);
    return NextResponse.json({ error: "更新学生失败，登录名可能已被使用。" }, { status: 409 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以移出学生。" }, { status: 403 });
  try {
    const { classroomId, studentId } = await context.params;
    if (!await findMembership(classroomId, studentId, teacher.id)) return NextResponse.json({ error: "学生不在这个班级中。" }, { status: 404 });
    await requireDatabase().update(classroomStudents).set({ active: false, leftAt: new Date() })
      .where(and(eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.studentId, studentId)));
    return NextResponse.json({ removed: true });
  } catch (error) {
    console.error("Could not remove student from classroom", error);
    return NextResponse.json({ error: "移出学生失败，请稍后重试。" }, { status: 503 });
  }
}
