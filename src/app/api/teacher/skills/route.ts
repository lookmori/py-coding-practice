import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { skills } from "@/lib/db/schema";

const schema = z.object({ name: z.string().trim().min(1).max(100), prompt: z.string().trim().min(20).max(10_000) });

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以管理 Skill。" }, { status: 403 });
  try {
    const rows = await requireDatabase().select().from(skills).where(and(eq(skills.teacherId, user.id), eq(skills.archived, false))).orderBy(desc(skills.updatedAt));
    return NextResponse.json({ skills: rows });
  } catch (error) {
    console.error("Could not read teacher skills", error);
    return NextResponse.json({ error: "暂时无法读取 Skill。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以创建 Skill。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写 Skill 名称，并提供至少 20 个字符的提示词。" }, { status: 400 });
  try {
    const [skill] = await requireDatabase().insert(skills).values({ teacherId: user.id, name: parsed.data.name, prompt: parsed.data.prompt }).returning();
    return NextResponse.json({ skill }, { status: 201 });
  } catch (error) {
    console.error("Could not create teacher skill", error);
    return NextResponse.json({ error: "创建 Skill 失败。" }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以修改 Skill。" }, { status: 403 });
  const parsed = schema.extend({ id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写 Skill 名称，并提供至少 20 个字符的提示词。" }, { status: 400 });
  try {
    const [skill] = await requireDatabase().update(skills).set({
      name: parsed.data.name,
      prompt: parsed.data.prompt,
      version: sql`${skills.version} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(skills.id, parsed.data.id), eq(skills.teacherId, user.id), eq(skills.archived, false))).returning();
    if (!skill) return NextResponse.json({ error: "找不到 Skill 或没有修改权限。" }, { status: 404 });
    return NextResponse.json({ skill });
  } catch (error) {
    console.error("Could not update teacher skill", error);
    return NextResponse.json({ error: "修改 Skill 失败。" }, { status: 503 });
  }
}
