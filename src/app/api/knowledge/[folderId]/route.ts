import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders, users } from "@/lib/db/schema";

export async function GET(_request: Request, context: RouteContext<"/api/knowledge/[folderId]">) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生可以查看知识点总结。" }, { status: 403 });
  const { folderId } = await context.params;
  try {
    const database = requireDatabase();
    const [folder] = await database.select({ id: knowledgeFolders.id, name: knowledgeFolders.name }).from(knowledgeFolders).where(eq(knowledgeFolders.id, folderId)).limit(1);
    if (!folder) return NextResponse.json({ error: "找不到这个知识点文件夹。" }, { status: 404 });
    const documents = await database.select({ id: knowledgeDocuments.id, title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName, updatedAt: knowledgeDocuments.updatedAt }).from(knowledgeDocuments)
      .innerJoin(users, eq(users.id, knowledgeDocuments.createdBy))
      .where(and(eq(knowledgeDocuments.folderId, folderId), eq(users.role, "admin")))
      .orderBy(asc(knowledgeDocuments.title));
    return NextResponse.json({ folder, documents });
  } catch (error) {
    console.error("Could not read knowledge folder", error);
    return NextResponse.json({ error: "暂时无法读取知识点文件夹。" }, { status: 503 });
  }
}
