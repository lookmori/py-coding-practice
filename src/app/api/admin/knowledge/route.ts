import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders, teacherModelConfigs, users } from "@/lib/db/schema";

const folderSchema = z.object({ name: z.string().trim().min(1).max(100) });

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以管理知识点总结。" }, { status: 403 });
  try {
    const database = requireDatabase();
    const [folders, documents, modelOwners] = await Promise.all([
      database.select({ id: knowledgeFolders.id, name: knowledgeFolders.name, createdAt: knowledgeFolders.createdAt }).from(knowledgeFolders).orderBy(asc(knowledgeFolders.name)),
      database.select({ id: knowledgeDocuments.id, folderId: knowledgeDocuments.folderId, title: knowledgeDocuments.title }).from(knowledgeDocuments)
        .innerJoin(users, eq(users.id, knowledgeDocuments.createdBy)).where(eq(users.role, "admin")),
      database.selectDistinct({ id: teacherModelConfigs.teacherId, displayName: users.displayName, provider: teacherModelConfigs.provider, model: teacherModelConfigs.model }).from(teacherModelConfigs).innerJoin(users, eq(users.id, teacherModelConfigs.teacherId)).where(eq(teacherModelConfigs.active, true)),
    ]);
    return NextResponse.json({ folders: folders.map((folder) => ({ ...folder, documentCount: documents.filter((document) => document.folderId === folder.id).length })), modelOwners });
  } catch (error) {
    console.error("Could not read admin knowledge library", error);
    return NextResponse.json({ error: "暂时无法读取知识点总结管理数据。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以创建文件夹。" }, { status: 403 });
  const parsed = folderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请填写文件夹名称，最多 100 个字符。" }, { status: 400 });
  try {
    const [folder] = await requireDatabase().insert(knowledgeFolders).values({ name: parsed.data.name, createdBy: user.id }).returning({ id: knowledgeFolders.id, name: knowledgeFolders.name, createdAt: knowledgeFolders.createdAt });
    return NextResponse.json({ folder: { ...folder, documentCount: 0 } }, { status: 201 });
  } catch (error) {
    console.error("Could not create knowledge folder", error);
    return NextResponse.json({ error: "创建文件夹失败。" }, { status: 503 });
  }
}
