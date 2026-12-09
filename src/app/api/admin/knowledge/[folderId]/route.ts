import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeFolders } from "@/lib/db/schema";

const schema = z.object({ name: z.string().trim().min(1).max(100) });

export async function PATCH(request: Request, context: RouteContext<"/api/admin/knowledge/[folderId]">) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以重命名文件夹。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写文件夹名称，最多 100 个字符。" }, { status: 400 });
  const { folderId } = await context.params;
  try {
    const [folder] = await requireDatabase().update(knowledgeFolders).set({ name: parsed.data.name, updatedAt: new Date() }).where(eq(knowledgeFolders.id, folderId)).returning({ id: knowledgeFolders.id, name: knowledgeFolders.name });
    if (!folder) return NextResponse.json({ error: "找不到这个文件夹。" }, { status: 404 });
    return NextResponse.json({ folder });
  } catch (error) {
    console.error("Could not rename knowledge folder", error);
    return NextResponse.json({ error: "重命名文件夹失败。" }, { status: 503 });
  }
}
