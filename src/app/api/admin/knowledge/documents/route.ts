import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders } from "@/lib/db/schema";
import { createKnowledgeHtml } from "@/lib/knowledge/html";

const schema = z.object({ folderId: z.string().uuid(), title: z.string().trim().min(1).max(160), summary: z.string().trim().min(1).max(500), sourcePrompt: z.string().trim().min(1).max(8_000), sections: z.array(z.object({ title: z.string().trim().min(1).max(160), body: z.string().min(1).max(12_000) })).min(2).max(12) });

function htmlFileName(title: string) {
  const safe = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, "-").slice(0, 100) || "knowledge-notes";
  return safe.toLowerCase().endsWith(".html") ? safe : `${safe}.html`;
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以保存知识点文件。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "文件内容不完整，请重新生成或检查标题。" }, { status: 400 });
  try {
    const database = requireDatabase();
    const [folder] = await database.select({ id: knowledgeFolders.id }).from(knowledgeFolders).where(eq(knowledgeFolders.id, parsed.data.folderId)).limit(1);
    if (!folder) return NextResponse.json({ error: "所选文件夹不存在，请刷新后重试。" }, { status: 404 });
    const { folderId, sections, ...data } = parsed.data;
    const contentHtml = createKnowledgeHtml(data.title, data.summary, sections);
    const [document] = await database.insert(knowledgeDocuments).values({ ...data, folderId, fileName: htmlFileName(data.title), contentHtml, createdBy: user.id }).returning({ id: knowledgeDocuments.id, folderId: knowledgeDocuments.folderId, title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName, updatedAt: knowledgeDocuments.updatedAt });
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    console.error("Could not save knowledge document", error);
    return NextResponse.json({ error: "保存知识点文件失败。" }, { status: 503 });
  }
}
