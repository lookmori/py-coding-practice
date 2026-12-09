import { NextResponse } from "next/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms, exercises, practiceAssignments } from "@/lib/db/schema";

const schema = z.object({
  classroomId: z.string().uuid(),
  exerciseIds: z.array(z.string().uuid()).min(1).max(30),
});

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以查看练习链接。" }, { status: 403 });
  try {
    const rows = await requireDatabase().select({
      classroomId: practiceAssignments.classroomId,
      batchId: exercises.batchId,
      exerciseId: practiceAssignments.exerciseId,
    }).from(practiceAssignments).innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .where(and(eq(practiceAssignments.teacherId, user.id), ne(exercises.status, "archived")));
    const groups = new Map<string, { classroomId: string; batchId: string; exerciseCount: number; sharePath: string }>();
    for (const row of rows) {
      const key = `${row.classroomId}:${row.batchId}`;
      const current = groups.get(key);
      if (current) current.exerciseCount += 1;
      else groups.set(key, { classroomId: row.classroomId, batchId: row.batchId, exerciseCount: 1, sharePath: `/practice/${row.classroomId}/${row.batchId}` });
    }
    return NextResponse.json({ shares: [...groups.values()] });
  } catch (error) {
    console.error("Could not load practice links", error);
    return NextResponse.json({ error: "暂时无法读取练习链接。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以布置练习。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请选择班级和有效的练习批次。" }, { status: 400 });
  const exerciseIds = [...new Set(parsed.data.exerciseIds)];
  try {
    const db = requireDatabase();
    const [classroom] = await db.select({ id: classrooms.id }).from(classrooms)
      .where(and(eq(classrooms.id, parsed.data.classroomId), eq(classrooms.teacherId, user.id), eq(classrooms.archived, false))).limit(1);
    if (!classroom) return NextResponse.json({ error: "班级不存在或你没有管理权限。" }, { status: 404 });
    const available = await db.select({ id: exercises.id, batchId: exercises.batchId }).from(exercises)
      .where(and(eq(exercises.teacherId, user.id), inArray(exercises.id, exerciseIds), ne(exercises.status, "archived")));
    if (available.length !== exerciseIds.length) return NextResponse.json({ error: "部分题目已删除或不属于当前老师，请刷新后重试。" }, { status: 404 });
    if (new Set(available.map((exercise) => exercise.batchId)).size !== 1) return NextResponse.json({ error: "只能一次布置同一批次的练习。" }, { status: 400 });

    const current = await db.select({ exerciseId: practiceAssignments.exerciseId }).from(practiceAssignments)
      .where(and(eq(practiceAssignments.classroomId, classroom.id), inArray(practiceAssignments.exerciseId, exerciseIds)));
    const alreadyAssigned = new Set(current.map((item) => item.exerciseId));
    const newIds = exerciseIds.filter((id) => !alreadyAssigned.has(id));
    await db.update(exercises).set({ status: "published", updatedAt: new Date() })
      .where(and(eq(exercises.teacherId, user.id), inArray(exercises.id, exerciseIds)));
    const assignments = newIds.length ? await db.insert(practiceAssignments).values(newIds.map((exerciseId) => ({
      teacherId: user.id,
      classroomId: classroom.id,
      exerciseId,
    }))).returning({ id: practiceAssignments.id }) : [];
    return NextResponse.json({ assigned: assignments.length, alreadyAssigned: alreadyAssigned.size, sharePath: `/practice/${classroom.id}/${available[0].batchId}` });
  } catch (error) {
    console.error("Could not create practice batch assignments", error);
    return NextResponse.json({ error: "布置练习批次失败。" }, { status: 503 });
  }
}
