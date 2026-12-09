import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms } from "@/lib/db/schema";

const schema = z.object({
  classrooms: z.array(z.object({
    name: z.string().trim().min(1).max(100),
    grade: z.string().trim().max(50).optional().default(""),
  })).min(1).max(200),
});

export async function POST(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以导入班级。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "名单格式不正确，请检查班级名称和年级。" }, { status: 400 });

  const keys = parsed.data.classrooms.map((row) => `${row.name}\u0000${row.grade.trim()}`);
  if (new Set(keys).size !== keys.length) return NextResponse.json({ error: "导入文件中存在重复班级，请先去重。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const names = [...new Set(parsed.data.classrooms.map((row) => row.name))];
    const existing = await db.select({ name: classrooms.name, grade: classrooms.grade }).from(classrooms)
      .where(and(eq(classrooms.teacherId, teacher.id), eq(classrooms.archived, false), inArray(classrooms.name, names)));
    const existingKeys = new Set(existing.map((row) => `${row.name}\u0000${row.grade ?? ""}`));
    const toCreate = parsed.data.classrooms.filter((row) => !existingKeys.has(`${row.name}\u0000${row.grade.trim()}`));
    const created = toCreate.length ? await db.insert(classrooms).values(toCreate.map((row) => ({ teacherId: teacher.id, name: row.name, grade: row.grade.trim() || null }))).returning({ id: classrooms.id, name: classrooms.name, grade: classrooms.grade }) : [];
    return NextResponse.json({ created: created.length, skipped: parsed.data.classrooms.length - created.length, classrooms: created }, { status: 201 });
  } catch (error) {
    console.error("Class import failed", error);
    return NextResponse.json({ error: "班级导入失败，请稍后重试。" }, { status: 503 });
  }
}
