import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders } from "@/lib/db/schema";
import { MAX_IMPORTED_HTML_BYTES, prepareImportedKnowledgeHtml } from "@/lib/knowledge/import-html";

const importSchema = z.object({
  folderId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(180).regex(/\.html?$/i),
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().max(500),
  html: z.string().min(1).max(MAX_IMPORTED_HTML_BYTES),
});

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以导入知识点文件。" }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMPORTED_HTML_BYTES * 2) {
    return NextResponse.json({ error: "HTML 文件不能超过 512 KB。" }, { status: 413 });
  }
  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || Buffer.byteLength(parsed.data.html, "utf8") > MAX_IMPORTED_HTML_BYTES) {
    return NextResponse.json({ error: "请检查 HTML 文件、标题和文件大小（最多 512 KB）。" }, { status: 400 });
  }
  const { folderId, fileName, title, summary, html } = parsed.data;
  if (!/<[a-z][^>]*>/i.test(html)) {
    return NextResponse.json({ error: "文件内容不是有效的 HTML。" }, { status: 400 });
  }
  try {
    const database = requireDatabase();
    const [folder] = await database.select({ id: knowledgeFolders.id }).from(knowledgeFolders).where(eq(knowledgeFolders.id, folderId)).limit(1);
    if (!folder) return NextResponse.json({ error: "所选文件夹不存在，请刷新后重试。" }, { status: 404 });
    const contentHtml = prepareImportedKnowledgeHtml(html);
    const [document] = await database.insert(knowledgeDocuments).values({
      folderId,
      fileName,
      title,
      summary,
      contentHtml,
      sourcePrompt: `管理员导入 HTML：${fileName}`,
      createdBy: user.id,
    }).returning({ id: knowledgeDocuments.id, folderId: knowledgeDocuments.folderId, title: knowledgeDocuments.title, fileName: knowledgeDocuments.fileName });
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    console.error("Could not import knowledge HTML", error);
    return NextResponse.json({ error: "保存 HTML 文件失败。" }, { status: 503 });
  }
}
