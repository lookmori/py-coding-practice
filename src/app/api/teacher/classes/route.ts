import { NextResponse } from "next/server";
import { eq, and, count } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms } from "@/lib/db/schema";

const createClassSchema = z.object({
  name: z.string().trim().min(1).max(100),
  grade: z.string().trim().max(50).optional(),
});

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以创建班级。" }, { status: 403 });
  const parsed = createClassSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写有效的班级名称。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const [classroom] = await db.insert(classrooms).values({
      teacherId: user.id,
      name: parsed.data.name,
      grade: parsed.data.grade || null,
    }).returning();
    return NextResponse.json({ classroom }, { status: 201 });
  } catch (error) {
    console.error("Could not create classroom", error);
    return NextResponse.json({ error: "创建班级失败，请稍后重试。" }, { status: 503 });
  }
}

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher" && user.role !== "admin") return NextResponse.json({ error: "没有查看权限。" }, { status: 403 });
  try {
    const db = requireDatabase();
    const condition = user.role === "admin"
      ? eq(classrooms.archived, false)
      : and(eq(classrooms.teacherId, user.id), eq(classrooms.archived, false));
    const rows = await db.select({ classroom: classrooms, studentCount: count(classroomStudents.studentId) })
      .from(classrooms)
      .leftJoin(classroomStudents, and(eq(classroomStudents.classroomId, classrooms.id), eq(classroomStudents.active, true)))
      .where(condition)
      .groupBy(classrooms.id)
      .orderBy(classrooms.createdAt);
    return NextResponse.json({ classrooms: rows.map(({ classroom, studentCount }) => ({ ...classroom, studentCount })) });
  } catch (error) {
    console.error("Could not load classrooms", error);
    return NextResponse.json({ error: "暂时无法读取班级。" }, { status: 503 });
  }
}
