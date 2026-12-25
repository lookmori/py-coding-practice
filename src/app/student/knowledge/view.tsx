"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpenText, FileCode2, FileText, Folder, FolderOpen, Home, LogOut, Users } from "lucide-react";
import { ListPagination, ListSearch, usePagedSearch } from "@/app/ListControls";
import { prepareKnowledgeFrameHtml } from "@/lib/knowledge/import-html";

type DocumentSummary = { id: string; folderId: string; title: string; summary: string; fileName: string; updatedAt: string };
type FolderSummary = { id: string; name: string; createdAt: string; documents: DocumentSummary[] };
type KnowledgeDocument = DocumentSummary & { contentHtml: string; folderName: string };

export default function KnowledgeBrowser({ displayName, mode, folderId = "", documentId = "" }: { displayName: string; mode: "home" | "folder" | "document"; folderId?: string; documentId?: string }) {
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [activeFolder, setActiveFolder] = useState<{ id: string; name: string } | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [document, setDocument] = useState<KnowledgeDocument | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const folderList = usePagedSearch(folders, (folder) => `${folder.name} ${folder.documents.map((item) => item.title).join(" ")}`, 8);
  const allFiles = folders.flatMap((folder) => folder.documents.map((item) => ({ ...item, folderName: folder.name })));
  const allFileList = usePagedSearch(allFiles, (item) => item.title, 5);
  const documentList = usePagedSearch(documents, (item) => item.title, 5);

  useEffect(() => {
    const controller = new AbortController();
    const url = mode === "home" ? "/api/knowledge" : mode === "folder" ? `/api/knowledge/${folderId}` : `/api/knowledge/${folderId}/${documentId}`;
    setLoading(true);
    setError("");
    fetch(url, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "暂时无法读取知识点内容。");
      if (mode === "home") setFolders(body.folders ?? []);
      if (mode === "folder") { setActiveFolder(body.folder); setDocuments(body.documents ?? []); }
      if (mode === "document") { setDocument(body.document); setActiveFolder({ id: body.document.folderId, name: body.document.folderName }); }
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "读取知识点内容失败。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [mode, folderId, documentId]);

  return <main className="student-app"><header className="student-top"><Link href="/student" className="student-brand"><span><BookOpenText size={19}/></span><strong>码上学</strong></Link><div className="student-user"><span>{displayName.slice(0, 1)}</span><strong>{displayName}</strong><Link href="/student" aria-label="返回学习空间"><Home size={16}/></Link><button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }} aria-label="退出登录"><LogOut size={16}/></button></div></header><div className="student-home knowledge-home"><Link href="/student" className="back-link"><ArrowLeft size={14}/> 学习空间</Link><div className="knowledge-heading"><span className="student-greeting-icon"><BookOpenText size={20}/></span><div><span>课堂共享资料</span><h1>知识点总结</h1><p>由管理员统一整理，所有学生都可以浏览和复习。</p></div><span className="knowledge-public-badge"><Users size={13}/> 全体学生可见</span></div>
    {error && <div className="knowledge-error" role="alert">{error}</div>}
    {loading ? <div className="student-empty">正在读取知识点…</div> : !error && mode === "home" && <><div className="knowledge-overview-line"><div><h2>全部文件夹</h2><p>按主题进入文件夹，查看管理员发布的 HTML 笔记。</p></div><span>{folders.length} 个文件夹</span></div><ListSearch value={folderList.query} onChange={folderList.setQuery} placeholder="搜索文件夹或知识点" count={folderList.filteredCount}/>{folderList.pageItems.length ? <div className="knowledge-folder-grid">{folderList.pageItems.map((folder) => <Link href={`/student/knowledge/${folder.id}`} className="knowledge-folder-card" key={folder.id}><span className="knowledge-folder-art"><Folder size={22}/></span><span className="knowledge-folder-copy"><strong>{folder.name}</strong><small>{folder.documents.length} 个知识点文件</small></span><ArrowRight size={16}/><span className="knowledge-folder-docs">{folder.documents.slice(0, 3).map((item) => <i key={item.id}>{item.title}</i>)}</span></Link>)}</div> : <div className="student-empty"><span><Folder size={22}/></span><strong>知识点资料正在整理中</strong><p>{folders.length ? "没有匹配的文件夹。" : "管理员发布资料后，会显示在这里。"}</p></div>}<ListPagination page={folderList.page} pageCount={folderList.pageCount} total={folderList.filteredCount} pageSize={folderList.pageSize} onPageChange={folderList.setPage}/><div className="knowledge-all-files"><div><h2>全部知识点文件</h2><p>所有文件夹中的公开学习笔记</p></div><span>{folders.reduce((sum, folder) => sum + folder.documents.length, 0)} 个文件</span><ListSearch value={allFileList.query} onChange={allFileList.setQuery} placeholder="搜索全部知识点文件" count={allFileList.filteredCount}/>{allFileList.pageItems.map((item) => <Link href={`/student/knowledge/${item.folderId}/${item.id}`} key={item.id}><span className="knowledge-file-icon"><FileText size={17}/></span><span><strong>{item.title}</strong></span><ArrowRight size={15}/></Link>)}{allFiles.length > 0 && allFileList.pageItems.length === 0 && <div className="knowledge-admin-empty">没有匹配的知识点文件。</div>}<ListPagination page={allFileList.page} pageCount={allFileList.pageCount} total={allFileList.filteredCount} pageSize={allFileList.pageSize} onPageChange={allFileList.setPage}/></div></>}
    {!loading && !error && mode === "folder" && activeFolder && <><div className="knowledge-crumbs"><Link href="/student/knowledge">知识点总结</Link><ArrowRight size={13}/><span>{activeFolder.name}</span></div><div className="knowledge-overview-line"><div><h2>{activeFolder.name}</h2><p>管理员发布的共享 HTML 学习笔记。</p></div><span>{documents.length} 个文件</span></div><ListSearch value={documentList.query} onChange={documentList.setQuery} placeholder="搜索文件标题" count={documentList.filteredCount}/>{documentList.pageItems.length ? <div className="knowledge-file-list">{documentList.pageItems.map((item) => <Link href={`/student/knowledge/${folderId}/${item.id}`} key={item.id}><span className="knowledge-file-icon"><FileCode2 size={18}/></span><span><strong>{item.title}</strong></span><ArrowRight size={16}/></Link>)}</div> : <div className="student-empty"><span><FileText size={22}/></span><strong>这个文件夹还没有内容</strong><p>{documents.length ? "没有匹配的文件。" : "管理员发布知识点后，会出现在这里。"}</p></div>}<ListPagination page={documentList.page} pageCount={documentList.pageCount} total={documentList.filteredCount} pageSize={documentList.pageSize} onPageChange={documentList.setPage}/></>}
    {!loading && !error && mode === "document" && document && <><div className="knowledge-crumbs"><Link href="/student/knowledge">知识点总结</Link><ArrowRight size={13}/><Link href={`/student/knowledge/${folderId}`}>{activeFolder?.name ?? "文件夹"}</Link><ArrowRight size={13}/><span>{document.title}</span></div><div className="knowledge-document-head"><div><h2>{document.title}</h2></div><Link className="button button-quiet" href={`/student/knowledge/${folderId}`}><FolderOpen size={15}/> 文件列表</Link></div><iframe className="knowledge-document-frame" title={document.title} sandbox="" srcDoc={prepareKnowledgeFrameHtml(document.contentHtml)}/></>}
    <footer className="student-footer">码上学 <span>·</span> 让每一次练习都有回响</footer></div></main>;
}
