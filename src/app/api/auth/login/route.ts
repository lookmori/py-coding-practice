import { NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requireDatabase } from "@/lib/db";
import { loginAttempts, users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请输入登录名和密码。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const keyHash = createHash("sha256").update(parsed.data.username.toLocaleLowerCase("en-US")).digest("hex");
    const [attempt] = await db.select({ blockedUntil: loginAttempts.blockedUntil }).from(loginAttempts).where(eq(loginAttempts.keyHash, keyHash)).limit(1);
    if (attempt?.blockedUntil && attempt.blockedUntil > new Date()) {
      return NextResponse.json({ error: "登录尝试过多，请 15 分钟后再试。" }, { status: 429 });
    }
    const [user] = await db.select().from(users).where(eq(users.username, parsed.data.username)).limit(1);
    if (!user || !user.active || !(await compare(parsed.data.password, user.passwordHash))) {
      const now = new Date();
      await db.insert(loginAttempts).values({ keyHash, failures: 1, windowStartedAt: now, updatedAt: now }).onConflictDoUpdate({
        target: loginAttempts.keyHash,
        set: {
          failures: sql`CASE WHEN ${loginAttempts.windowStartedAt} < ${now}::timestamptz - interval '15 minutes' THEN 1 ELSE ${loginAttempts.failures} + 1 END`,
          windowStartedAt: sql`CASE WHEN ${loginAttempts.windowStartedAt} < ${now}::timestamptz - interval '15 minutes' THEN ${now}::timestamptz ELSE ${loginAttempts.windowStartedAt} END`,
          blockedUntil: sql`CASE WHEN ${loginAttempts.windowStartedAt} < ${now}::timestamptz - interval '15 minutes' THEN NULL WHEN ${loginAttempts.failures} + 1 >= 5 THEN ${new Date(now.getTime() + 15 * 60_000)}::timestamptz ELSE ${loginAttempts.blockedUntil} END`,
          updatedAt: now,
        },
      });
      return NextResponse.json({ error: "登录名或密码不正确。" }, { status: 401 });
    }
    await db.delete(loginAttempts).where(eq(loginAttempts.keyHash, keyHash));
    const sessionUser = { id: user.id, username: user.username, displayName: user.displayName, role: user.role };
    await createSession(sessionUser);
    return NextResponse.json({ user: sessionUser });
  } catch (error) {
    console.error("Authentication service is unavailable", error);
    return NextResponse.json({ error: "登录服务暂时不可用，请稍后重试。" }, { status: 503 });
  }
}
