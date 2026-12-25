"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Editor from "@/app/MonacoEditor";
import { ArrowLeft, ArrowRight, BookMarked, CheckCircle2, CircleDot, Sparkles } from "lucide-react";

type Review = { score: number; explanation: string; questionAnalysis?: string; studentApproach?: string; issues?: string[]; suggestions?: string[] };
type Question = { assignmentId: string; title: string; statement: string; difficulty: string; classroomName: string; attempt: { code: string; state: string; score: number | null; analysis: string | null } | null };
type Round = { id: string; createdAt: string; questions: Question[] };

function readReview(value: string | null): Review | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed.explanation === "string" ? parsed as Review : null;
  } catch { return null; }
}

export default function WrongBookRoundView({ shareCode }: { shareCode: string }) {
  const [round, setRound] = useState<Round | null>(null);
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(`/api/student/wrong-book/${shareCode}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "错题本读取失败。");
    setRound(data.round);
  }, [shareCode]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/student/wrong-book/${shareCode}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "错题本读取失败。");
        return data;
      })
      .then((data) => setRound(data.round))
      .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [shareCode]);
  const question = round?.questions[index];
  const code = question ? question.attempt?.code ?? drafts[question.assignmentId] ?? "" : "";
  const review = question?.attempt ? readReview(question.attempt.analysis) : null;
  const done = round?.questions.filter((item) => item.attempt).length ?? 0;

  async function submit() {
    if (!question || !code.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/student/wrong-book/${shareCode}/attempt`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ assignmentId: question.assignmentId, code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "提交失败。");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "提交失败。"); }
    finally { setBusy(false); }
  }

  return <main className="wrong-book-page">
    <header className="wrong-book-page-head"><Link href="/student"><ArrowLeft size={17}/> 返回学习空间</Link><span><BookMarked size={17}/> 错题本 · 第 {index + 1} / {round?.questions.length ?? 0} 题</span></header>
    <div className="wrong-book-title"><div><small>按最新成绩筛选的本轮题目</small><h1>巩固练习</h1><p>每题本轮可提交一次。成绩达到 60 分后，下一轮将不再收录。</p></div><strong>{done}/{round?.questions.length ?? 0}<small> 已完成</small></strong></div>
    {error && <p className="wrong-book-error" role="alert">{error}</p>}
    {!round && !error && <p className="wrong-book-loading">正在读取错题本…</p>}
    {round && <><nav className="wrong-book-question-nav" aria-label="错题列表">{round.questions.map((item, number) => <button key={item.assignmentId} type="button" className={number === index ? "active" : ""} onClick={() => { setIndex(number); setError(""); }}><span>{String(number + 1).padStart(2, "0")}</span><strong>{item.title}</strong>{item.attempt?.score !== null && item.attempt?.score !== undefined ? <em className={item.attempt.score >= 60 ? "passed" : "failed"}>{item.attempt.score} 分</em> : item.attempt ? <em>待评分</em> : <CircleDot size={15}/>}</button>)}</nav>
      {question && <section className="wrong-book-workspace"><div className="wrong-book-question"><span className="wrong-book-eyebrow">{question.classroomName} · {question.difficulty}</span><h2>{question.title}</h2><div className="wrong-book-statement">{question.statement}</div><p>请独立完成，再提交本轮答案。</p></div><div className="wrong-book-answer"><div className="wrong-book-editor-head"><strong>main.py</strong><span>{question.attempt ? "已提交 · 仅供查看" : "Python 代码"}</span></div><Editor height="360px" defaultLanguage="python" theme="vs-dark" value={code} onChange={(value) => question && setDrafts((current) => ({ ...current, [question.assignmentId]: value ?? "" }))} options={{ minimap: { enabled: false }, fontSize: 15, lineNumbers: "on", automaticLayout: true, scrollBeyondLastLine: false, tabSize: 4, readOnly: Boolean(question.attempt) || busy }}/>{!question.attempt && <div className="wrong-book-submit"><button type="button" onClick={submit} disabled={busy || !code.trim()}>{busy ? "正在评分…" : "提交本轮答案"}<ArrowRight size={16}/></button></div>}</div></section>}
      {question?.attempt && <section className="wrong-book-feedback"><h2><Sparkles size={19}/> 本轮反馈</h2>{question.attempt.score !== null ? <div className={`wrong-book-grade ${question.attempt.score >= 60 && question.attempt.state === "confirmed" ? "passed" : "failed"}`}><CheckCircle2 size={20}/><strong>{question.attempt.score} 分</strong><span>{question.attempt.score >= 60 && question.attempt.state === "confirmed" ? "已达到 60 分，下一轮自动移除" : question.attempt.state !== "confirmed" ? "评分尚不确定，下一轮仍会保留" : "继续巩固，下一轮仍会出现"}</span></div> : <p>本次作答尚未获得有效评分，题目会继续保留。</p>}{review ? <><p>{review.explanation}</p>{review.questionAnalysis && <article><h3>题目分析</h3><p>{review.questionAnalysis}</p></article>}{review.issues?.length ? <article><h3>需要改进</h3><ul>{review.issues.map((item, number) => <li key={number}>{item}</li>)}</ul></article> : null}{review.suggestions?.length ? <article><h3>修改建议</h3><ul>{review.suggestions.map((item, number) => <li key={number}>{item}</li>)}</ul></article> : null}</> : <p>{question.attempt.analysis || "分析暂不可用。"}</p>}</section>}
      <div className="wrong-book-pagination"><button type="button" onClick={() => { setIndex((current) => current - 1); setError(""); }} disabled={index === 0}><ArrowLeft size={16}/> 上一题</button><span>{index + 1} / {round.questions.length}</span><button type="button" onClick={() => { setIndex((current) => current + 1); setError(""); }} disabled={index >= round.questions.length - 1}>下一题 <ArrowRight size={16}/></button></div>
      <div className="wrong-book-next"><p>完成本轮后，返回学习空间点击“根据最新错题生成链接”，获得更新后的题目。</p><Link href="/student">返回错题本 <ArrowRight size={15}/></Link></div>
    </>}
  </main>;
}
