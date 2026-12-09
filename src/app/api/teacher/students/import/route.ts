import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms } from "@/lib/db/schema";

const importSchema = z.object({
  classroomId: z.string().uuid(),
  students: z.array(z.object({
    username: z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}._-]+$/u),
    displayName: z.string().trim().min(1).max(100),
  })).min(1).max(500),
});

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以导入学生。" }, { status: 403 });
  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "名单格式不正确，请检查班级、登录名和姓名。" }, { status: 400 });

  const seen = new Set<string>();
  const duplicatesInFile = new Set<string>();
  for (const item of parsed.data.students) {
    if (seen.has(item.username)) duplicatesInFile.add(item.username);
    seen.add(item.username);
  }
  if (duplicatesInFile.size) {
    return NextResponse.json({ error: "名单中有重复登录名，请修改后重新导入。", duplicateUsernames: [...duplicatesInFile] }, { status: 400 });
  }

  try {
    const db = requireDatabase();
    const [classroom] = await db.select({ id: classrooms.id }).from(classrooms)
      .where(and(eq(classrooms.id, parsed.data.classroomId), eq(classrooms.teacherId, user.id), eq(classrooms.archived, false))).limit(1);
    if (!classroom) return NextResponse.json({ error: "找不到这个班级，或你没有管理权限。" }, { status: 404 });

    const defaultPasswordHash = await hash("123456", 12);
    const input = parsed.data.students.map((student) => ({
      username: student.username,
      display_name: student.displayName,
      password_hash: defaultPasswordHash,
      created_by: user.id,
    }));
    const inserted = await db.execute(sql`
      WITH incoming AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(input)}::jsonb)
          AS row_data(username text, display_name text, password_hash text, created_by uuid)
      ), created AS (
        INSERT INTO users (username, display_name, password_hash, role, created_by)
        SELECT username, display_name, password_hash, 'student'::user_role, created_by FROM incoming
        ON CONFLICT (username) DO NOTHING
        RETURNING id, username
      ), linked AS (
        INSERT INTO classroom_students (classroom_id, student_id)
        SELECT ${classroom.id}::uuid, id FROM created
        ON CONFLICT (classroom_id, student_id) DO NOTHING
        RETURNING student_id
      )
      SELECT created.username FROM created
      INNER JOIN linked ON linked.student_id = created.id
    `);
    const createdUsernames = new Set(inserted.rows.map((row) => String(row.username)));
    const skipped = parsed.data.students.filter((student) => !createdUsernames.has(student.username)).map((student) => student.username);
    return NextResponse.json({ created: createdUsernames.size, skipped, defaultPassword: "123456" }, { status: 201 });
  } catch (error) {
    console.error("Student import failed", error);
    return NextResponse.json({ error: "名单导入失败，请稍后重试。" }, { status: 503 });
  }
}
