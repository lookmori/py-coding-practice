import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders, users } from "@/lib/db/schema";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生可以查看知识点总结。" }, { status: 403 });
  try {
    const database = requireDatabase();
    const [folders, documents] = await Promise.all([
      database.select({ id: knowledgeFolders.id, name: knowledgeFolders.name, createdAt: knowledgeFolders.createdAt }).from(knowledgeFolders).orderBy(asc(knowledgeFolders.name)),
      database.select({ id: knowledgeDocuments.id, folderId: knowledgeDocuments.folderId, title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName, updatedAt: knowledgeDocuments.updatedAt }).from(knowledgeDocuments)
        .innerJoin(users, eq(users.id, knowledgeDocuments.createdBy))
        .where(eq(users.role, "admin"))
        .orderBy(asc(knowledgeDocuments.title)),
    ]);
    return NextResponse.json({ folders: folders.map((folder) => ({ ...folder, documents: documents.filter((document) => document.folderId === folder.id) })) });
  } catch (error) {
    console.error("Could not read knowledge folders", error);
    return NextResponse.json({ error: "暂时无法读取知识点总结。" }, { status: 503 });
  }
}
