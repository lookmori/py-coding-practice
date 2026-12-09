"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, CalendarDays, Check, Copy, FileText, Link2, Sparkles, Trash2, X } from "lucide-react";
import CustomSelect, { useConfirmDialog } from "./CustomSelect";

type Report = { id: string; shareCode: string; periodDays: number; periodStart: string; periodEnd: string; createdAt: string };

export default function StudentFeedbackDialog({ classroomId, studentId, studentName, defaultDays, onClose }: { classroomId: string; studentId: string; studentName: string; defaultDays: number; onClose: () => void }) {
  const [days, setDays] = useState(String(defaultDays));
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState("");
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmDialog();
  const reportUrl = (report: Report) => `${window.location.origin}/feedback/${report.shareCode}`;
  async function loadReports() {
    const response = await fetch(`/api/teacher/feedback-reports?classroomId=${encodeURIComponent(classroomId)}&studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "读取报告失败。");
    setReports(body.reports ?? []);
  }
  useEffect(() => {
    let active = true;
    fetch(`/api/teacher/feedback-reports?classroomId=${encodeURIComponent(classroomId)}&studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "读取报告失败。"); if (active) setReports(body.reports ?? []); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "读取报告失败。"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [classroomId, studentId]);
  async function generate() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/teacher/feedback-reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classroomId, studentId, days: Number(days) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "生成报告失败。");
      await loadReports();
      setNotice("阶段反馈已生成。打开报告确认内容后，即可复制链接分享。");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "生成报告失败。"); }
    finally { setBusy(false); }
  }
  async function copyLink(report: Report) {
    try { await navigator.clipboard.writeText(reportUrl(report)); setNotice("分享链接已复制。请只发送给该学生及其家长。"); setError(""); }
    catch { setError("复制失败，请打开报告后从浏览器地址栏复制链接。"); }
  }
  async function remove(report: Report) {
    if (!await confirmAction("确定撤销这份阶段反馈吗？分享链接将立即失效。")) return;
    setDeleting(report.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/teacher/feedback-reports/${report.id}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "撤销失败。");
      setReports((current) => current.filter((item) => item.id !== report.id));
      setNotice("报告已撤销，原分享链接现已失效。");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "撤销失败。"); }
    finally { setDeleting(""); }
  }
  return <div className="modal-backdrop feedback-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-modal-title"><div className="modal-head"><div><span className="modal-icon"><FileText size={19}/></span><h2 id="feedback-modal-title">{studentName} · 阶段反馈</h2><p>根据真实作答生成鼓励性总结、错题分析与薄弱点建议</p></div><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={18}/></button></div>
    <div className="feedback-create"><div><span className="feedback-mini-label"><CalendarDays size={14}/> 统计阶段</span><CustomSelect value={days} onChange={setDays} options={[{ value: "7", label: "最近 7 天" }, { value: "30", label: "最近 30 天" }, { value: "90", label: "最近 90 天" }]}/></div><button className="button button-dark" onClick={generate} disabled={busy}>{busy ? "正在分析作答…" : <><Sparkles size={16}/> 生成阶段反馈</>}</button></div>
    <p className="feedback-help">报告生成后保存为固定版本。老师确认内容后可下载 HTML 文件，或复制专属链接分享。</p>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="feedback-notice" role="status"><Check size={15}/>{notice}</p>}
    <div className="feedback-list-head"><h3>已生成的报告</h3><span>{reports.length} 份</span></div>
    {loading ? <p className="feedback-empty">正在读取报告…</p> : reports.length ? <div className="feedback-report-list">{reports.map((report) => <article className="feedback-report-row" key={report.id}><span className="feedback-report-icon"><FileText size={18}/></span><div className="feedback-report-copy"><strong>最近 {report.periodDays} 天 · 学习反馈</strong><small>{new Date(report.createdAt).toLocaleString("zh-CN", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 生成</small></div><div className="feedback-report-actions"><a href={reportUrl(report)} target="_blank" rel="noreferrer" title="预览报告"><ArrowUpRight size={16}/>预览</a><button onClick={() => copyLink(report)} title="复制分享链接"><Link2 size={16}/>分享</button><a href={`${reportUrl(report)}?download=1`} title="下载 HTML 文件"><ArrowDownToLine size={16}/>下载</a><button className="feedback-delete" onClick={() => remove(report)} disabled={deleting === report.id} title="撤销报告分享"><Trash2 size={15}/><span className="sr-only">撤销</span></button></div></article>)}</div> : <div className="feedback-empty"><Copy size={19}/><span>还没有阶段反馈。选择时间范围后生成第一份报告。</span></div>}
  </section>{confirmDialog}</div>;
}
