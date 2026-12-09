import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders, users } from "@/lib/db/schema";

export async function GET(_request: Request, context: RouteContext<"/api/knowledge/[folderId]/[documentId]">) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生可以查看知识点总结。" }, { status: 403 });
  const { folderId, documentId } = await context.params;
  try {
    const [document] = await requireDatabase().select({ id: knowledgeDocuments.id, folderId: knowledgeDocuments.folderId, folderName: knowledgeFolders.name, title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName, contentHtml: knowledgeDocuments.contentHtml, updatedAt: knowledgeDocuments.updatedAt }).from(knowledgeDocuments)
      .innerJoin(knowledgeFolders, eq(knowledgeFolders.id, knowledgeDocuments.folderId))
      .innerJoin(users, eq(users.id, knowledgeDocuments.createdBy))
      .where(and(eq(knowledgeDocuments.id, documentId), eq(knowledgeDocuments.folderId, folderId), eq(users.role, "admin")))
      .limit(1);
    if (!document) return NextResponse.json({ error: "找不到这个知识点文件。" }, { status: 404 });
    return NextResponse.json({ document });
  } catch (error) {
    console.error("Could not read knowledge document", error);
    return NextResponse.json({ error: "暂时无法读取知识点文件。" }, { status: 503 });
  }
}
