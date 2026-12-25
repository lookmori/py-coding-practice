import Link from "next/link";
import { ArrowLeft, BookOpenText, FileCode2, FolderOpen } from "lucide-react";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { knowledgeDocuments, knowledgeFolders } from "@/lib/db/schema";
import { prepareKnowledgeFrameHtml } from "@/lib/knowledge/import-html";

export default async function AdminKnowledgeDocumentPage({ params }: PageProps<"/admin/knowledge/[folderId]/[documentId]">) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect(user.role === "student" ? "/student" : "/");
  const { folderId, documentId } = await params;
  const [document] = await requireDatabase().select({ title: knowledgeDocuments.title, summary: knowledgeDocuments.summary, fileName: knowledgeDocuments.fileName, contentHtml: knowledgeDocuments.contentHtml, folderName: knowledgeFolders.name }).from(knowledgeDocuments)
    .innerJoin(knowledgeFolders, eq(knowledgeFolders.id, knowledgeDocuments.folderId))
    .where(and(eq(knowledgeDocuments.id, documentId), eq(knowledgeDocuments.folderId, folderId))).limit(1);
  if (!document) notFound();

  return <main className="admin-page"><header className="admin-top"><Link href="/admin" className="login-brand"><span><BookOpenText size={20}/></span><strong>码上学</strong></Link><span className="admin-knowledge-user">管理员 · {user.displayName}</span></header><div className="admin-content admin-knowledge-content"><Link href={`/admin/knowledge/${folderId}`} className="back-link"><ArrowLeft size={14}/> {document.folderName}</Link><div className="knowledge-document-head"><div><span className="knowledge-document-label"><FileCode2 size={14}/>{document.fileName}</span><h2>{document.title}</h2><p>{document.summary}</p></div><Link className="button button-quiet" href={`/admin/knowledge/${folderId}`}><FolderOpen size={15}/> 文件列表</Link></div><iframe className="knowledge-document-frame" title={document.title} sandbox="" srcDoc={prepareKnowledgeFrameHtml(document.contentHtml)}/></div></main>;
}
