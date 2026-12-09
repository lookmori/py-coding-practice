import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { exercises } from "@/lib/db/schema";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以管理练习题。" }, { status: 403 });
  try {
    const rows = await requireDatabase().select({ id: exercises.id, batchId: exercises.batchId, batchTitle: exercises.batchTitle, title: exercises.title, questionType: exercises.questionType, difficulty: exercises.difficulty, status: exercises.status, createdAt: exercises.createdAt, statement: exercises.statement })
      .from(exercises).where(and(eq(exercises.teacherId, user.id), ne(exercises.status, "archived"))).orderBy(desc(exercises.createdAt));
    return NextResponse.json({ exercises: rows });
  } catch (error) {
    console.error("Could not load teacher exercises", error);
    return NextResponse.json({ error: "暂时无法读取题目列表。" }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以管理练习题。" }, { status: 403 });
  const parsed = z.union([z.object({ id: z.string().uuid() }), z.object({ batchId: z.string().uuid() })]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "题目信息无效。" }, { status: 400 });
  try {
    const target = "batchId" in parsed.data ? eq(exercises.batchId, parsed.data.batchId) : eq(exercises.id, parsed.data.id);
    const archived = await requireDatabase().update(exercises).set({ status: "archived", updatedAt: new Date() })
      .where(and(target, eq(exercises.teacherId, user.id), ne(exercises.status, "archived")))
      .returning({ id: exercises.id });
    if (!archived.length) return NextResponse.json({ error: "题目不存在或已删除。" }, { status: 404 });
    return NextResponse.json({ deleted: true, count: archived.length });
  } catch (error) {
    console.error("Could not archive teacher exercise", error);
    return NextResponse.json({ error: "删除题目失败。" }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以管理练习题。" }, { status: 403 });
  const parsed = z.union([
    z.object({ id: z.string().uuid(), status: z.enum(["draft", "published", "archived"]) }),
    z.object({ batchId: z.string().uuid(), batchTitle: z.string().trim().min(1).max(80) }),
  ]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请输入有效的练习名称。" }, { status: 400 });
  try {
    if ("batchId" in parsed.data) {
      const updated = await requireDatabase().update(exercises).set({ batchTitle: parsed.data.batchTitle, updatedAt: new Date() })
        .where(and(eq(exercises.batchId, parsed.data.batchId), eq(exercises.teacherId, user.id), ne(exercises.status, "archived")))
        .returning({ id: exercises.id });
      if (!updated.length) return NextResponse.json({ error: "找不到这个练习批次。" }, { status: 404 });
      return NextResponse.json({ batchTitle: parsed.data.batchTitle, updated: updated.length });
    }
    const [updated] = await requireDatabase().update(exercises).set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(exercises.id, parsed.data.id), eq(exercises.teacherId, user.id))).returning({ id: exercises.id, status: exercises.status });
    if (!updated) return NextResponse.json({ error: "找不到题目或没有管理权限。" }, { status: 404 });
    return NextResponse.json({ exercise: updated });
  } catch (error) {
    console.error("Could not update teacher exercise", error);
    return NextResponse.json({ error: "更新题目失败。" }, { status: 503 });
  }
}
