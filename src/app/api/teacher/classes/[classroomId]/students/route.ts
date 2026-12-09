import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, users } from "@/lib/db/schema";

type Context = { params: Promise<{ classroomId: string }> };
const schema = z.object({
  username: z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}._-]+$/u),
  displayName: z.string().trim().min(1).max(100),
});

async function getOwnedClassroom(classroomId: string, teacherId: string) {
  const [classroom] = await requireDatabase().select({ id: classrooms.id }).from(classrooms)
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.teacherId, teacherId), eq(classrooms.archived, false))).limit(1);
  return classroom;
}

export async function GET(_request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看班级学生。" }, { status: 403 });
  try {
    const { classroomId } = await context.params;
    if (!await getOwnedClassroom(classroomId, teacher.id)) return NextResponse.json({ error: "班级不存在或无权管理。" }, { status: 404 });
    const rows = await requireDatabase().select({ id: users.id, username: users.username, displayName: users.displayName, joinedAt: classroomStudents.joinedAt })
      .from(classroomStudents).innerJoin(users, eq(users.id, classroomStudents.studentId))
      .where(and(eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.active, true), eq(users.role, "student")))
      .orderBy(users.displayName);
    return NextResponse.json({ students: rows });
  } catch (error) {
    console.error("Could not load classroom roster", error);
    return NextResponse.json({ error: "暂时无法读取学生名单。" }, { status: 503 });
  }
}

export async function POST(request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以添加学生。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写有效的登录名和学生姓名。" }, { status: 400 });
  try {
    const { classroomId } = await context.params;
    if (!await getOwnedClassroom(classroomId, teacher.id)) return NextResponse.json({ error: "班级不存在或无权管理。" }, { status: 404 });
    const db = requireDatabase();
    const [existing] = await db.select({ id: users.id, username: users.username, displayName: users.displayName, createdBy: users.createdBy })
      .from(users).where(and(eq(users.username, parsed.data.username), eq(users.role, "student"))).limit(1);
    if (existing) {
      if (existing.createdBy !== teacher.id) return NextResponse.json({ error: "登录名已被使用。" }, { status: 409 });
      const [membership] = await db.select({ active: classroomStudents.active }).from(classroomStudents)
        .where(and(eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.studentId, existing.id))).limit(1);
      if (membership?.active) return NextResponse.json({ error: "这个学生已经在当前班级中。" }, { status: 409 });
      if (membership) {
        await db.update(classroomStudents).set({ active: true, leftAt: null, joinedAt: new Date() })
          .where(and(eq(classroomStudents.classroomId, classroomId), eq(classroomStudents.studentId, existing.id)));
      } else {
        await db.insert(classroomStudents).values({ classroomId, studentId: existing.id });
      }
      await db.update(users).set({ displayName: parsed.data.displayName }).where(eq(users.id, existing.id));
      return NextResponse.json({ student: { id: existing.id, username: existing.username, displayName: parsed.data.displayName }, reactivated: true }, { status: 201 });
    }
    const passwordHash = await hash("123456", 12);
    const inserted = await db.execute(sql`
      WITH created AS (
        INSERT INTO users (username, display_name, password_hash, role, created_by)
        VALUES (${parsed.data.username}, ${parsed.data.displayName}, ${passwordHash}, 'student'::user_role, ${teacher.id}::uuid)
        ON CONFLICT (username) DO NOTHING
        RETURNING id, username, display_name
      ), linked AS (
        INSERT INTO classroom_students (classroom_id, student_id)
        SELECT ${classroomId}::uuid, id FROM created
        RETURNING student_id
      )
      SELECT created.id, created.username, created.display_name AS "displayName"
      FROM created INNER JOIN linked ON linked.student_id = created.id
    `);
    const student = inserted.rows[0];
    if (!student) return NextResponse.json({ error: "登录名已被使用，请换一个登录名。" }, { status: 409 });
    return NextResponse.json({ student }, { status: 201 });
  } catch (error) {
    console.error("Could not add classroom student", error);
    return NextResponse.json({ error: "添加学生失败，登录名可能已被使用。" }, { status: 409 });
  }
}
