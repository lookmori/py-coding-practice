"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Braces, CheckCircle2, Clock3, FileText, ShieldCheck } from "lucide-react";

type Result = { title: string; description: string; endedAt: string; submitted: boolean; score: number | null };

export default function ParentResult({ shareCode, displayName }: { shareCode: string; displayName: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetch(`/api/parent/exams/${shareCode}`).then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "暂时无法查看。"); setResult(body.result); }).catch((cause) => setError(cause instanceof Error ? cause.message : "暂时无法查看。")); }, [shareCode]);
  return <main className="parent-result"><header className="exam-top"><Link href="/student" className="student-brand"><span><Braces size={18}/></span><strong>码上学</strong></Link><div><span>{displayName}</span><ShieldCheck size={15}/></div></header><div className="parent-result-content"><Link className="back-link" href="/student"><ArrowLeft size={14}/> 返回学习空间</Link>{error ? <div className="parent-result-card"><span className="result-icon"><Clock3 size={22}/></span><h1>暂时无法查看</h1><p>{error}</p></div> : result ? <article className="parent-result-card"><span className="result-icon"><CheckCircle2 size={23}/></span><small>考试结果</small><h1>{result.title}</h1><div className="parent-exam-description"><FileText size={16}/><p>{result.description || "本次考试已结束。"}</p></div><div className="parent-result-meta">结束时间：{new Date(result.endedAt).toLocaleString("zh-CN")}</div>{result.submitted ? result.score !== null ? <div className="parent-score">{result.score}<span>分</span></div> : <div className="score-pending">答卷已提交，成绩等待老师复核</div> : <div className="score-pending">未找到已提交的答卷</div>}<p className="parent-readonly">家长结果页仅展示考试说明与成绩，不包含答题过程。</p></article> : <div className="parent-result-card">正在读取考试结果…</div>}</div></main>;
}
