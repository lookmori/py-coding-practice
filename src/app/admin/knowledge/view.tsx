"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpenText, Check, ChevronRight, FileText, FileUp, Folder, FolderPlus, Pencil, Plus, Sparkles } from "lucide-react";
import { createKnowledgeHtml } from "@/lib/knowledge/html";
import { MAX_IMPORTED_HTML_BYTES, prepareImportedKnowledgeHtml, prepareKnowledgeFrameHtml } from "@/lib/knowledge/import-html";
import CustomSelect from "@/app/CustomSelect";
import { ListPagination, ListSearch, usePagedSearch } from "@/app/ListControls";

type FolderItem = { id: string; name: string; documentCount: number };
type ModelOwner = { id: string; displayName: string; provider: string; model: string };
type Preview = { title: string; summary: string; sections: { title: string; body: string }[] };
type ImportedHtml = { fileName: string; title: string; summary: string; html: string };

export default function AdminKnowledgeLibrary({ displayName }: { displayName: string }) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const folderList = usePagedSearch(folders, (folder) => folder.name, 8);
  const publishedFolderList = usePagedSearch(folders.filter((folder) => folder.documentCount > 0), (folder) => folder.name, 8);
  const [models, setModels] = useState<ModelOwner[]>([]);
  const [folderName, setFolderName] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingName, setEditingName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [modelOwnerId, setModelOwnerId] = useState("");
  const [targetFolderId, setTargetFolderId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [showRenderedPreview, setShowRenderedPreview] = useState(false);
  const [sourcePrompt, setSourcePrompt] = useState("");
  const [importedHtml, setImportedHtml] = useState<ImportedHtml | null>(null);
  const [showImportedPreview, setShowImportedPreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    const response = await fetch("/api/admin/knowledge", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "读取知识点管理数据失败。");
    setFolders(body.folders ?? []);
    setModels(body.modelOwners ?? []);
    setModelOwnerId((current) => current || body.modelOwners?.[0]?.id || "");
    setTargetFolderId((current) => current || body.folders?.[0]?.id || "");
  }

  useEffect(() => { void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "读取失败。")); }, []);

  async function createFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/knowledge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: folderName }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "创建文件夹失败。");
      setFolderName(""); setTargetFolderId(body.folder.id); setNotice(`已创建文件夹「${body.folder.name}」。`); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "创建文件夹失败。"); }
    finally { setBusy(false); }
  }

  async function renameFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/knowledge/${editingId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: editingName }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "重命名文件夹失败。");
      setNotice(`文件夹已改名为「${body.folder.name}」。`); setEditingId(""); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "重命名文件夹失败。"); }
    finally { setBusy(false); }
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice(""); setPreview(null); setShowRenderedPreview(false);
    try {
      const response = await fetch("/api/admin/knowledge/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelOwnerId, prompt }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "生成知识点文件失败。");
      setPreview(body.preview); setSourcePrompt(body.sourcePrompt); setTargetFolderId((current) => current || folders[0]?.id || ""); setShowRenderedPreview(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "生成知识点文件失败。"); }
    finally { setBusy(false); }
  }

  async function saveDocument() {
    if (!preview || !targetFolderId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/knowledge/documents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ folderId: targetFolderId, ...preview, sourcePrompt }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "保存知识点文件失败。");
      setNotice(`「${body.document.title}」已保存到文件夹，所有学生均可查看。`); setPreview(null); setPrompt(""); setShowRenderedPreview(false); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存知识点文件失败。"); }
    finally { setBusy(false); }
  }

  async function loadHtmlFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(""); setNotice("");
    if (!/\.html?$/i.test(file.name)) { setError("请选择 .html 或 .htm 文件。"); return; }
    if (!file.size || file.size > MAX_IMPORTED_HTML_BYTES) { setError("HTML 文件需要小于 512 KB，且不能是空文件。"); return; }
    try {
      const html = await file.text();
      const parsed = new DOMParser().parseFromString(html, "text/html");
      if (!/<[a-z][^>]*>/i.test(html)) { setError("文件内容不是有效的 HTML。"); return; }
      const fallbackTitle = file.name.replace(/\.html?$/i, "");
      const title = (parsed.querySelector("title")?.textContent || parsed.querySelector("h1")?.textContent || fallbackTitle).trim().slice(0, 160);
      const summary = (parsed.querySelector('meta[name="description"]')?.getAttribute("content") || parsed.body?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220);
      setImportedHtml({ fileName: file.name, title, summary, html });
      setShowImportedPreview(true);
      setTargetFolderId((current) => current || folders[0]?.id || "");
    } catch { setError("读取 HTML 文件失败，请重新选择。"); }
  }

  async function saveImportedHtml() {
    if (!importedHtml || !targetFolderId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/knowledge/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ folderId: targetFolderId, ...importedHtml }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "导入 HTML 文件失败。");
      setNotice(`「${body.document.title}」已保存，所有学生均可查看。`);
      setImportedHtml(null);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "导入 HTML 文件失败。"); }
    finally { setBusy(false); }
  }

  function updateSection(index: number, key: "title" | "body", value: string) {
    setPreview((current) => current ? { ...current, sections: current.sections.map((section, sectionIndex) => sectionIndex === index ? { ...section, [key]: value } : section) } : current);
  }

  return <main className="admin-page"><header className="admin-top"><Link href="/admin" className="login-brand"><span><BookOpenText size={20}/></span><strong>码上学</strong></Link><span className="admin-knowledge-user">管理员 · {displayName}</span></header><div className="admin-content admin-knowledge-content"><Link href="/admin" className="back-link"><ArrowLeft size={14}/> 管理后台</Link><div className="admin-title"><span className="admin-eyebrow">学生端资料库</span><h1>知识点总结</h1><p>由管理员统一生成和维护。确认发布后，所有学生都能在知识点总结中查看。</p></div>
    <div className="knowledge-admin-grid"><section className="admin-form-card knowledge-folders-card"><div className="admin-form-head"><span><FolderPlus size={17}/></span><div><h2>资料文件夹</h2><p>学生会看到这里的全部文件夹和已确认保存的 HTML 笔记。</p></div></div><form className="knowledge-folder-create" onSubmit={createFolder}><label>新文件夹名称<input value={folderName} onChange={(event) => setFolderName(event.target.value)} placeholder="例如：Python 循环结构" maxLength={100} required/></label><button className="button button-dark" disabled={busy}><FolderPlus size={15}/> 创建文件夹</button></form><ListSearch value={folderList.query} onChange={folderList.setQuery} placeholder="搜索资料文件夹" count={folderList.filteredCount}/><div className="knowledge-admin-folders">{folderList.pageItems.map((folder) => <article key={folder.id}><span className="knowledge-folder-icon"><Folder size={17}/></span>{editingId === folder.id ? <form onSubmit={renameFolder}><input value={editingName} onChange={(event) => setEditingName(event.target.value)} maxLength={100} aria-label="文件夹新名称" required/><button className="knowledge-icon-action" disabled={busy} aria-label="保存名称"><Check size={15}/></button><button type="button" className="knowledge-icon-action" onClick={() => setEditingId("")} aria-label="取消改名">×</button></form> : <><div><strong>{folder.name}</strong><small>{folder.documentCount} 个知识点文件</small></div><button className="knowledge-icon-action" onClick={() => { setEditingId(folder.id); setEditingName(folder.name); }} aria-label={`重命名${folder.name}`}><Pencil size={14}/></button></>}</article>)}{folderList.pageItems.length === 0 && <div className="knowledge-admin-empty">{folders.length ? "没有匹配的文件夹。" : "还没有文件夹，先创建一个来整理知识点。"}</div>}</div><ListPagination page={folderList.page} pageCount={folderList.pageCount} total={folderList.filteredCount} pageSize={folderList.pageSize} onPageChange={folderList.setPage}/></section>
    <section className="admin-form-card knowledge-generator-card"><div className="admin-form-head"><span><Sparkles size={17}/></span><div><h2>AI 生成知识点文件</h2><p>直接用提示词描述主题、年级、讲解侧重和例题要求。</p></div></div><form onSubmit={generate} className="knowledge-generator-form"><label>使用哪个模型<CustomModelSelect value={modelOwnerId} onChange={setModelOwnerId} models={models}/></label><label>生成要求<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="例如：为五年级学生总结 Python while 循环，讲清执行流程、循环条件和常见错误，包含两个循序渐进的示例和一个易错点。" rows={6} maxLength={8000} minLength={10} required/></label><div className="knowledge-prompt-meta">生成内容可在发布前编辑；确认发布后，所有学生都可以查看。</div><button className="button button-dark" disabled={busy || !modelOwnerId}>{busy ? "正在生成…" : <><Sparkles size={15}/> 生成并预览</>}</button></form>{models.length === 0 && <p className="knowledge-model-warning">暂未发现已启用的大模型。请先使用已配置模型的老师账号完成模型设置。</p>}</section></div>
    <section className="admin-form-card knowledge-import-card">
      <div className="admin-form-head"><span><FileUp size={17}/></span><div><h2>导入自己的 HTML</h2><p>选择单个 HTML 文件，预览和修改后保存到资料文件夹。</p></div></div>
      <div className="knowledge-import-intro">
        <div><strong>保留原有排版与锚点</strong><p>建议使用包含样式和图片数据的独立 HTML 文件；页面内的 # 锚点可直接跳转。脚本和外部资源不会运行。</p></div>
        <label className="button button-quiet knowledge-file-picker"><FileUp size={15}/> 选择 HTML 文件<input type="file" accept=".html,.htm,text/html" onChange={loadHtmlFile} aria-label="选择 HTML 文件" disabled={busy}/></label>
      </div>
      {importedHtml && <div className="knowledge-import-draft">
        <div className="knowledge-import-draft-head"><span><FileText size={16}/>{importedHtml.fileName}</span><strong>待确认</strong></div>
        <div className="knowledge-html-editors">
          <label>文件标题<input value={importedHtml.title} maxLength={160} onChange={(event) => setImportedHtml((current) => current ? { ...current, title: event.target.value } : current)}/></label>
          <label>文件简介<textarea value={importedHtml.summary} maxLength={500} rows={2} onChange={(event) => setImportedHtml((current) => current ? { ...current, summary: event.target.value } : current)}/></label>
          <div className="knowledge-preview-toolbar"><p>可直接修改 HTML 源码，重点内容的 id 与 # 链接会一并保存。</p><button type="button" className="button button-quiet" onClick={() => setShowImportedPreview((current) => !current)}>{showImportedPreview ? "编辑 HTML" : "渲染预览"}</button></div>
          {showImportedPreview ? <div className="knowledge-preview-frame"><iframe title="导入 HTML 预览" sandbox="" srcDoc={prepareKnowledgeFrameHtml(prepareImportedKnowledgeHtml(importedHtml.html))}/></div> : <label>HTML 源码<textarea className="knowledge-import-source" value={importedHtml.html} onChange={(event) => setImportedHtml((current) => current ? { ...current, html: event.target.value } : current)} spellCheck={false}/></label>}
        </div>
        <div className="knowledge-save-row"><label>保存到文件夹<CustomFolderSelect value={targetFolderId} onChange={setTargetFolderId} folders={folders}/></label><div className="knowledge-import-actions"><button type="button" className="button button-quiet" onClick={() => setImportedHtml(null)} disabled={busy}>取消</button><button type="button" className="button button-dark" onClick={saveImportedHtml} disabled={busy || !targetFolderId || !importedHtml.title.trim() || !importedHtml.html.trim() || new Blob([importedHtml.html]).size > MAX_IMPORTED_HTML_BYTES}><Check size={15}/> {busy ? "正在保存…" : "确认保存并发布"}</button></div></div>
      </div>}
    </section>
    {error && <p className="form-error knowledge-message" role="alert">{error}</p>}{notice && <p className="form-success knowledge-message"><Check size={14}/>{notice}</p>}
    {preview && <section className="admin-form-card knowledge-preview-card"><div className="knowledge-preview-head"><div><span className="admin-eyebrow">待发布草稿</span><h2>{preview.title}</h2><p>{preview.summary}</p></div><span className="knowledge-preview-badge">仅管理员可见</span></div><div className="knowledge-preview-toolbar"><p>检查并编辑 HTML 章节；确认保存后，所有学生都可以浏览。</p><button className="button button-quiet" onClick={() => setShowRenderedPreview((current) => !current)}>{showRenderedPreview ? "编辑 HTML" : "渲染预览"}</button></div>{showRenderedPreview ? <div className="knowledge-preview-frame"><iframe title="公开知识点 HTML 预览" sandbox="" srcDoc={prepareKnowledgeFrameHtml(createKnowledgeHtml(preview.title, preview.summary, preview.sections))}/></div> : <div className="knowledge-html-editors"><label>文件标题<input value={preview.title} maxLength={160} onChange={(event) => setPreview((current) => current ? { ...current, title: event.target.value } : current)}/></label><label>文件简介<textarea value={preview.summary} maxLength={500} rows={2} onChange={(event) => setPreview((current) => current ? { ...current, summary: event.target.value } : current)}/></label>{preview.sections.map((section, index) => <article className="knowledge-section-editor" key={index}><div><span>章节 {index + 1}</span>{preview.sections.length > 2 && <button type="button" onClick={() => setPreview((current) => current ? { ...current, sections: current.sections.filter((_, sectionIndex) => sectionIndex !== index) } : current)}>删除章节</button>}</div><label>章节标题<input value={section.title} maxLength={160} onChange={(event) => updateSection(index, "title", event.target.value)}/></label><label>HTML 正文<textarea value={section.body} maxLength={12_000} rows={7} onChange={(event) => updateSection(index, "body", event.target.value)}/></label></article>)}{preview.sections.length < 12 && <button className="knowledge-add-section" type="button" onClick={() => setPreview((current) => current ? { ...current, sections: [...current.sections, { title: "新章节", body: "<p>在这里编辑章节内容。</p>" }] } : current)}><Plus size={14}/> 添加章节</button>}</div>}<div className="knowledge-save-row"><label>确认发布到<CustomFolderSelect value={targetFolderId} onChange={setTargetFolderId} folders={folders}/></label><button className="button button-dark" onClick={saveDocument} disabled={busy || !targetFolderId || !preview.title.trim() || !preview.summary.trim() || preview.sections.length < 2 || preview.sections.some((section) => !section.title.trim() || !section.body.trim())}><Check size={15}/> {busy ? "正在保存…" : "确认发布给所有学生"}</button></div></section>}
    <section className="admin-form-card knowledge-existing-card"><div className="knowledge-existing-head"><div><h2>已保存的知识点文件</h2><p>学生端首页可以浏览文件夹，打开文件查看完整内容。</p></div><span>{folders.reduce((sum, folder) => sum + folder.documentCount, 0)} 个文件</span></div><ListSearch value={publishedFolderList.query} onChange={publishedFolderList.setQuery} placeholder="搜索已发布文件夹" count={publishedFolderList.filteredCount}/>{publishedFolderList.pageItems.length ? <div className="knowledge-existing-folders">{publishedFolderList.pageItems.map((folder) => <Link href={`/admin/knowledge/${folder.id}`} key={folder.id}><Folder size={16}/><span>{folder.name}</span><small>{folder.documentCount} 个文件</small><ChevronRight size={15}/></Link>)}</div> : <div className="knowledge-admin-empty">{folders.some((folder) => folder.documentCount > 0) ? "没有匹配的文件夹。" : "还没有保存的知识点。生成预览并确认后，文件会显示在这里。"}</div>}<ListPagination page={publishedFolderList.page} pageCount={publishedFolderList.pageCount} total={publishedFolderList.filteredCount} pageSize={publishedFolderList.pageSize} onPageChange={publishedFolderList.setPage}/></section>
  </div></main>;
}

function CustomModelSelect({ value, onChange, models }: { value: string; onChange: (value: string) => void; models: ModelOwner[] }) {
  return <CustomSelect value={value} onChange={onChange} placeholder="没有可用模型" disabled={!models.length} options={models.map((model) => ({ value: model.id, label: `${model.provider} · ${model.model}`, detail: model.displayName }))}/>;
}

function CustomFolderSelect({ value, onChange, folders }: { value: string; onChange: (value: string) => void; folders: FolderItem[] }) {
  return <CustomSelect value={value} onChange={onChange} placeholder="请先创建文件夹" disabled={!folders.length} options={folders.map((folder) => ({ value: folder.id, label: folder.name, detail: `${folder.documentCount} 个文件` }))}/>;
}
