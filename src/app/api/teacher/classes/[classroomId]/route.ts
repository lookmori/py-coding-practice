import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms } from "@/lib/db/schema";

type Context = { params: Promise<{ classroomId: string }> };
const schema = z.object({ name: z.string().trim().min(1).max(100), grade: z.string().trim().max(50).optional().default("") });

async function authorize(classroomId: string, teacherId: string) {
  const [classroom] = await requireDatabase().select().from(classrooms).where(and(eq(classrooms.id, classroomId), eq(classrooms.teacherId, teacherId), eq(classrooms.archived, false))).limit(1);
  return classroom;
}

export async function PATCH(request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以编辑班级。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写有效的班级名称和年级。" }, { status: 400 });
  try {
    const { classroomId } = await context.params;
    const classroom = await authorize(classroomId, teacher.id);
    if (!classroom) return NextResponse.json({ error: "班级不存在或无权管理。" }, { status: 404 });
    const [updated] = await requireDatabase().update(classrooms).set({ name: parsed.data.name, grade: parsed.data.grade || null }).where(eq(classrooms.id, classroomId)).returning();
    return NextResponse.json({ classroom: updated });
  } catch (error) {
    console.error("Could not update classroom", error);
    return NextResponse.json({ error: "更新班级失败，请稍后重试。" }, { status: 503 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以删除班级。" }, { status: 403 });
  try {
    const { classroomId } = await context.params;
    const classroom = await authorize(classroomId, teacher.id);
    if (!classroom) return NextResponse.json({ error: "班级不存在或无权管理。" }, { status: 404 });
    await requireDatabase().update(classrooms).set({ archived: true }).where(eq(classrooms.id, classroomId));
    return NextResponse.json({ archived: true });
  } catch (error) {
    console.error("Could not archive classroom", error);
    return NextResponse.json({ error: "删除班级失败，请稍后重试。" }, { status: 503 });
  }
}
