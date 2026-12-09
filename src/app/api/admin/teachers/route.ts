import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { users } from "@/lib/db/schema";

export async function GET() {
  const actor = await getSession();
  if (!actor) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (actor.role !== "admin") return NextResponse.json({ error: "只有管理员可以查看老师账号。" }, { status: 403 });
  try {
    const teachers = await requireDatabase().select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      active: users.active,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.role, "teacher")).orderBy(users.createdAt);
    return NextResponse.json({ teachers });
  } catch (error) {
    console.error("Could not list teacher accounts", error);
    return NextResponse.json({ error: "暂时无法读取老师账号。" }, { status: 503 });
  }
}

const schema = z.object({
  username: z.string().trim().min(3).max(80).regex(/^[\p{L}\p{N}._-]+$/u),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(200),
});

export async function POST(request: Request) {
  const actor = await getSession();
  if (!actor) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (actor.role !== "admin") return NextResponse.json({ error: "只有管理员可以创建老师账号。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写有效的老师姓名、登录名和至少 8 位密码。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const [teacher] = await db.insert(users).values({
      username: parsed.data.username,
      displayName: parsed.data.displayName,
      passwordHash: await hash(parsed.data.password, 12),
      role: "teacher",
      createdBy: actor.id,
    }).returning({ id: users.id, username: users.username, displayName: users.displayName, role: users.role, createdAt: users.createdAt });
    return NextResponse.json({ teacher }, { status: 201 });
  } catch (error) {
    console.error("Could not create teacher", error);
    return NextResponse.json({ error: "创建老师账号失败，登录名可能已存在。" }, { status: 409 });
  }
}
