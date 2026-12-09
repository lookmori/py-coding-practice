import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpenText, FileCode2, Folder } from "lucide-react";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders } from "@/lib/db/schema";

export default async function AdminKnowledgeFolderPage({ params }: PageProps<"/admin/knowledge/[folderId]">) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect(user.role === "student" ? "/student" : "/");
  const { folderId } = await params;
  const database = requireDatabase();
  const [folder] = await database.select({ id: knowledgeFolders.id, name: knowledgeFolders.name }).from(knowledgeFolders).where(eq(knowledgeFolders.id, folderId)).limit(1);
  if (!folder) notFound();
  const documents = await database.select({ id: knowledgeDocuments.id, title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName }).from(knowledgeDocuments).where(eq(knowledgeDocuments.folderId, folderId));

  return <main className="admin-page"><header className="admin-top"><Link href="/admin" className="login-brand"><span><BookOpenText size={20}/></span><strong>码上学</strong></Link><span className="admin-knowledge-user">管理员 · {user.displayName}</span></header><div className="admin-content admin-knowledge-content"><Link href="/admin/knowledge" className="back-link"><ArrowLeft size={14}/> 知识点总结</Link><div className="admin-title"><span className="admin-eyebrow">资料文件夹</span><h1>{folder.name}</h1><p>{documents.length} 个 HTML 知识点文件</p></div><section className="admin-form-card knowledge-existing-card"><div className="knowledge-existing-head"><div><h2>文件列表</h2><p>打开文件可查看保存后的实际渲染效果。</p></div><Folder size={18}/></div>{documents.length ? <div className="knowledge-file-list">{documents.map((document) => <Link href={`/admin/knowledge/${folderId}/${document.id}`} key={document.id}><span className="knowledge-file-icon"><FileCode2 size={18}/></span><span><strong>{document.title}</strong><small>{document.summary || document.fileName}</small></span><ArrowRight size={16}/></Link>)}</div> : <div className="knowledge-admin-empty">这个文件夹还没有知识点文件。</div>}</section></div></main>;
}
