"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Editor from "@/app/MonacoEditor";
import { useConfirmDialog } from "../../CustomSelect";
import { ArrowLeft, ArrowRight, Braces, CheckCircle2, Clock3, FileCode2, ShieldCheck, Sparkles } from "lucide-react";
import { formatBeijingDateTime } from "@/lib/exams/beijing-time";

type Question = { title?: string; statement?: string; type?: string; prompt?: string; starterCode?: string; explanation?: string };
type ExamData = { id: string; title: string; description: string; durationMinutes: number; state: string; ended: boolean; solutionsReleased: boolean; startsAt: string | null; endsAt: string | null; questions: Question[] };
type AttemptData = { id: string; startedAt: string; deadline: string; submittedAt: string | null; answers: Record<string, unknown>; score: number | null; summary: string | null; explanations: string[] };

function ExplanationContent({ text }: { text: string }) {
  const content = text.trim();
  if (!content) return <p className="exam-review-empty">本题暂无解析。</p>;
  const codeFence = /```(?:python|py)?[ \t]*\n([\s\S]*?)\n```/gi;
  const segments: Array<{ value: string; code: boolean }> = [];
  let cursor = 0;
  for (const match of content.matchAll(codeFence)) {
    if (match.index > cursor) segments.push({ value: content.slice(cursor, match.index).trim(), code: false });
    segments.push({ value: match[1].trimEnd(), code: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < content.length) segments.push({ value: content.slice(cursor).trim(), code: false });
  if (!segments.length) segments.push({ value: content, code: false });
  return <div className="exam-review-explanation">{segments.filter((segment) => segment.value).map((segment, index) => {
    const lines = segment.value.split("\n").filter((line) => line.trim());
    const isCode = segment.code || (lines.length > 1 && !/[\u3400-\u9fff]/.test(segment.value) && lines.every((line) => /^\s*(?:#|for\b|while\b|if\b|elif\b|else:|try:|except\b|print\(|[A-Za-z_][\w.\[\]]*\s*(?:=|\+=|-=|\(|\[))/.test(line)));
    return isCode ? <pre className="exam-review-code" key={index}><code>{segment.value}</code></pre> : <p className="exam-review-prose" key={index}>{segment.value.replace(/，/g, "，\n")}</p>;
  })}</div>;
}

function ExamReview({ questions, attempt, released }: { questions: Question[]; attempt: AttemptData | null; released: boolean }) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (!questions.length) return null;
  const index = Math.min(activeIndex, questions.length - 1);
  const question = questions[index];
  const ownAnswer = attempt?.answers?.[String(index)];
  const answerText = typeof ownAnswer === "string" ? ownAnswer.trim() : "";
  const personalAnalysis = attempt?.explanations?.[index]?.trim();
  return <section className="exam-review" aria-label="考试题目与解析">
    <div className="exam-review-heading"><div><span>EXAM REVIEW</span><h2>逐题回顾</h2><p>查看题目要求、你的作答与解析。</p></div><strong>{String(index + 1).padStart(2, "0")} <small>/ {String(questions.length).padStart(2, "0")}</small></strong></div>
    <nav className="exam-review-index" aria-label="选择考试题目">{questions.map((item, itemIndex) => <button type="button" key={itemIndex} className={itemIndex === index ? "active" : ""} aria-current={itemIndex === index ? "step" : undefined} aria-label={`第 ${itemIndex + 1} 题：${item.title ?? "题目"}`} onClick={() => setActiveIndex(itemIndex)}>{String(itemIndex + 1).padStart(2, "0")}</button>)}</nav>
    <article className="exam-review-question"><div className="exam-review-question-label"><span>第 {index + 1} 题</span><span>{question.type === "code" ? "Python 编程题" : "考试题目"}</span></div><h3>{question.title || "未命名题目"}</h3><div className="exam-review-block"><h4>题目要求</h4><p className="exam-review-statement">{question.statement || "本题暂无题目说明。"}</p></div>
      {attempt && <div className="exam-review-block"><h4>你的作答</h4>{answerText ? <pre className="exam-review-code exam-review-own-code"><code>{answerText}</code></pre> : <p className="exam-review-empty">这道题没有保存的作答。</p>}</div>}
      {released ? <><div className="exam-review-block"><h4>参考解析</h4><ExplanationContent text={question.explanation || "本题暂无参考解析。"}/></div>{personalAnalysis && <div className="exam-review-block exam-review-personal"><h4>AI 逐题分析</h4><ExplanationContent text={personalAnalysis}/></div>}</> : <div className="exam-review-waiting">答案解析将在老师设定的开放时间显示。</div>}
    </article>
    <div className="exam-review-navigation"><button type="button" onClick={() => setActiveIndex((current) => Math.max(0, current - 1))} disabled={index === 0}><ArrowLeft size={16}/> 上一题</button><span>第 {index + 1} / {questions.length} 题</span><button type="button" onClick={() => setActiveIndex((current) => Math.min(questions.length - 1, current + 1))} disabled={index === questions.length - 1}>下一题 <ArrowRight size={16}/></button></div>
  </section>;
}

export default function ExamRoom({ shareCode, displayName }: { shareCode: string; displayName: string }) {
  const [exam, setExam] = useState<ExamData | null>(null);
  const [attempt, setAttempt] = useState<AttemptData | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmDialog();
  const answerRef = useRef(answers);
  const submittedRef = useRef(false);
  const endpoint = `/api/student/exams/${shareCode}`;
  const loadExam = useCallback(async () => {
    const response = await fetch(endpoint);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "无法读取考试。");
    setExam(body.exam); setAttempt(body.attempt); setQuestions(body.exam.questions ?? []);
    const savedAnswers = Object.fromEntries(Object.entries(body.attempt?.answers ?? {}).map(([key, value]) => [key, String(value ?? "")]));
    setAnswers(savedAnswers); answerRef.current = savedAnswers;
    setSecondsLeft(body.attempt?.deadline && !body.attempt?.submittedAt ? Math.max(0, Math.floor((new Date(body.attempt.deadline).getTime() - Date.now()) / 1000)) : 0);
  }, [endpoint]);
  useEffect(() => {
    let active = true;
    fetch(endpoint).then(async (response) => ({ response, body: await response.json() })).then(({ response, body }) => {
      if (!response.ok) throw new Error(body.error ?? "无法读取考试。");
      if (!active) return;
      setExam(body.exam); setAttempt(body.attempt); setQuestions(body.exam.questions ?? []);
      const savedAnswers = Object.fromEntries(Object.entries(body.attempt?.answers ?? {}).map(([key, value]) => [key, String(value ?? "")]));
      setAnswers(savedAnswers); answerRef.current = savedAnswers;
      setSecondsLeft(body.attempt?.deadline && !body.attempt?.submittedAt ? Math.max(0, Math.floor((new Date(body.attempt.deadline).getTime() - Date.now()) / 1000)) : 0);
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "无法读取考试。"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint]);
  useEffect(() => { answerRef.current = answers; }, [answers]);
  useEffect(() => {
    if (!attempt || attempt.submittedAt || !exam || exam.ended) return;
    const timer = window.setInterval(() => {
      fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "save", answers: answerRef.current }) }).catch(() => undefined);
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [attempt, exam, endpoint]);
  const submitExam = useCallback(async (automatic = false) => {
    if (submittedRef.current) return;
    submittedRef.current = true; setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit", answers: answerRef.current }) });
      const body = await response.json();
      if (!response.ok && response.status !== 410) throw new Error(body.error ?? "提交失败。");
      await loadExam();
      setError(automatic ? "答题时间结束，系统已提交最后保存的答案。" : "答卷已提交。考试结束后可以查看成绩。");
    } catch (cause) { submittedRef.current = false; setError(cause instanceof Error ? cause.message : "提交失败，请重试。"); }
    finally { setBusy(false); }
  }, [endpoint, loadExam]);
  useEffect(() => {
    if (!attempt?.deadline || attempt.submittedAt || loading) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.floor((new Date(attempt.deadline).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) void submitExam(true);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [attempt, loading, submitExam]);
  async function startExam() {
    setBusy(true); setError("");
    try { const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start" }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "无法开始考试。"); await loadExam(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "无法开始考试。"); }
    finally { setBusy(false); }
  }
  function setAnswer(index: number, value: string) { setAnswers((current) => ({ ...current, [String(index)]: value })); }
  if (loading) return <main className="exam-shell"><div className="exam-loading">正在载入考试…</div></main>;
  if (error && !exam) return <main className="exam-shell"><div className="exam-loading">{error}<Link href="/student">返回学习空间</Link></div></main>;
  if (!exam) return null;
  const ended = exam.ended;
  const submitted = Boolean(attempt?.submittedAt);
  const summary = attempt?.summary?.startsWith("{") ? (() => { try { return JSON.parse(attempt.summary!); } catch { return null; } })() : null;
  return <main className="exam-shell"><header className="exam-top"><Link href="/student" className="student-brand"><span><Braces size={18}/></span><strong>码上学</strong></Link><div><span>{displayName}</span><ShieldCheck size={15}/></div></header><div className="exam-content"><Link className="back-link" href="/student"><ArrowLeft size={14}/> 返回学习空间</Link><div className="exam-heading"><span className="exam-label"><FileCode2 size={14}/> 限时考试</span><h1>{exam.title}</h1><p>{exam.description || "请独立完成考试题目。"}</p><p>最晚交卷：{formatBeijingDateTime(exam.endsAt)} · 开始后限时 {exam.durationMinutes} 分钟</p></div>{ended ? <><section className="exam-result-card exam-finished-card"><span className="result-icon"><CheckCircle2 size={24}/></span><h2>考试已结束</h2><p>{attempt?.submittedAt ? "你已交卷，可以在下方逐题回顾。" : "你未参加本次考试，仍可查看题目与公开解析。"}</p>{attempt?.score !== null && attempt?.score !== undefined ? <div className="exam-score">{attempt.score}<small>分</small></div> : attempt?.submittedAt ? <div className="score-pending">{exam.solutionsReleased ? "成绩正在复核" : "成绩与解析尚未开放"}</div> : null}{summary?.summary && <p className="exam-summary">{summary.summary}</p>}</section><ExamReview questions={questions} attempt={attempt} released={exam.solutionsReleased}/></> : exam.state === "scheduled" ? <section className="exam-instructions"><Clock3 size={24}/><h2>考试尚未开始</h2><p>开始时间：{exam.startsAt ? formatBeijingDateTime(exam.startsAt) : "稍后通知"}</p><p>考试时长 {exam.durationMinutes} 分钟，开始后请独立作答。</p></section> : submitted ? <section className="exam-result-card exam-submitted-results"><span className="result-icon"><CheckCircle2 size={24}/></span><h2>答卷已提交</h2><p>答卷已锁定，成绩与逐题解析将在考试结束并开放解析后显示。</p>{error && <p className="exam-note">{error}</p>}</section> : attempt ? <><div className="exam-taking-bar"><span><Clock3 size={16}/> 剩余时间 <strong>{Math.floor(secondsLeft / 60).toString().padStart(2, "0")}:{(secondsLeft % 60).toString().padStart(2, "0")}</strong></span><small>答题会自动保存</small></div><div className="exam-question-list">{questions.map((question, index) => <article className="exam-question" key={index}><div className="exam-question-title"><span>第 {index + 1} 题</span><small>{question.type === "code" ? "Python 编程" : "练习题"}</small></div><h2>{question.title}</h2><p>{question.statement}</p>{question.prompt && <div className="exam-prompt">提示：{question.prompt}</div>}{question.type === "code" ? <Editor height="300px" defaultLanguage="python" theme="vs-dark" value={answers[String(index)] ?? ""} onChange={(value) => setAnswer(index, value ?? "")} options={{ minimap: { enabled: false }, fontSize: 13, lineNumbers: "on", scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 14 }, fontFamily: "var(--font-geist-mono)", tabSize: 4 }}/> : <textarea className="exam-answer" value={answers[String(index)] ?? ""} onChange={(event) => setAnswer(index, event.target.value)} rows={4} placeholder="在这里填写答案"/>}</article>)}</div><div className="exam-submit-bar">{error && <span className="exam-note">{error}</span>}<button className="button button-dark" onClick={async () => { if (await confirmAction("提交后不能再修改答案，确定交卷吗？")) void submitExam(); }} disabled={busy}>{busy ? "正在提交…" : "提交试卷"}<ArrowRight size={15}/></button></div></> : <section className="exam-instructions"><span className="result-icon"><Clock3 size={23}/></span><h2>准备好开始了吗？</h2><p>考试时长 {exam.durationMinutes} 分钟，开始后计时。答题过程会自动保存。</p><button className="button button-dark" onClick={startExam} disabled={busy}>{busy ? "正在开始…" : "开始考试"}<ArrowRight size={15}/></button></section>}</div>{confirmDialog}</main>;
}
