"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Code2, Search, Sparkles, Users } from "lucide-react";
import { ListPagination, ListSearch, usePagedSearch } from "./ListControls";

type Comment = { body: string; authorName: string; createdAt: string };
type Row = { id: string; assignmentId: string; exerciseId: string; classroomId: string; studentId: string; state: string; code: string; aiCorrectness: number | null; aiAnalysis: string | null; teacherScore: number | null; teacherFeedback: string | null; submittedAt: string; studentName: string; studentUsername: string; exerciseTitle: string; exerciseStatement: string; classroomName: string; comments: Comment[] };
type Student = { classroomId: string; studentId: string; studentName: string; studentUsername: string };
type Question = { key: string; title: string; statement: string; classroomId: string; classroomName: string; rows: Row[] };

export default function TeacherReviews() {
  const [rows, setRows] = useState<Row[]>([]);
  const [roster, setRoster] = useState<Student[]>([]);
  const [questionId, setQuestionId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [comment, setComment] = useState("");
  const [feedback, setFeedback] = useState("");
  const [score, setScore] = useState("");
  const [editedFor, setEditedFor] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [mode, setMode] = useState<"students" | "questions">("questions");
  const [historyStudentId, setHistoryStudentId] = useState("");

  const questions = useMemo(() => {
    const grouped = new Map<string, Question>();
    for (const row of rows) {
      const key = row.assignmentId || `${row.exerciseId}:${row.classroomId}`;
      if (!grouped.has(key)) grouped.set(key, { key, title: row.exerciseTitle, statement: row.exerciseStatement, classroomId: row.classroomId, classroomName: row.classroomName, rows: [] });
      grouped.get(key)!.rows.push(row);
    }
    return [...grouped.values()];
  }, [rows]);
  const questionList = usePagedSearch(questions, (question) => `${question.title} ${question.classroomName} ${question.statement}`, 6);
  const allStudents = useMemo(() => [...new Map(roster.map((item) => [item.studentId, item])).values()].sort((a, b) => a.studentName.localeCompare(b.studentName, "zh-CN")), [roster]);
  const studentList = usePagedSearch(allStudents, (item) => `${item.studentName} ${item.studentUsername}`, 12);
  const historyStudent = allStudents.find((item) => item.studentId === historyStudentId) ?? studentList.pageItems[0];
  const historyRows = useMemo(() => rows.filter((row) => row.studentId === historyStudent?.studentId).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()), [rows, historyStudent?.studentId]);
  const historyList = usePagedSearch(historyRows, (row) => `${row.exerciseTitle} ${row.classroomName} ${row.exerciseStatement}`, 10);
  const question = questions.find((item) => item.key === questionId) ?? questions[0];
  const students = useMemo(() => {
    if (!question) return [];
    const list = roster.filter((item) => item.classroomId === question.classroomId);
    for (const row of question.rows) if (!list.some((item) => item.studentId === row.studentId)) list.push({ classroomId: row.classroomId, studentId: row.studentId, studentName: row.studentName, studentUsername: row.studentUsername });
    return list.sort((a, b) => {
      const rank = (studentId: string) => question.rows.some((row) => row.studentId === studentId && row.state !== "confirmed") ? 2 : question.rows.some((row) => row.studentId === studentId) ? 1 : 0;
      return rank(b.studentId) - rank(a.studentId) || a.studentName.localeCompare(b.studentName, "zh-CN");
    });
  }, [question, roster]);
  const student = students.find((item) => item.studentId === studentId) ?? students[0];
  const attempts = question?.rows.filter((row) => row.studentId === student?.studentId) ?? [];
  const selected = attempts.find((row) => row.id === submissionId) ?? attempts[0];
  const displayedScore = editedFor === selected?.id ? score : selected ? String(selected.teacherScore ?? selected.aiCorrectness ?? 0) : "";
  const visibleStudents = students.filter((item) => item.studentName.includes(studentQuery.trim()));
  let ai: { correctness?: string; confidence?: number; score?: number; explanation?: string; questionAnalysis?: string; studentApproach?: string; issues?: string[]; suggestions?: string[] } | null = null;
  try { if (selected?.aiAnalysis?.startsWith("{")) ai = JSON.parse(selected.aiAnalysis); } catch { ai = null; }
  const aiFeedback = [ai?.explanation, ...(ai?.suggestions ?? []).map((step, index) => `${index + 1}. ${step}`)].filter(Boolean).join("\n");
  const displayedFeedback = editedFor === selected?.id ? feedback : selected?.teacherFeedback || aiFeedback;

  async function refresh() {
    const response = await fetch("/api/teacher/submissions", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "读取作答失败。");
    setRows(body.submissions ?? []);
    setRoster(body.roster ?? []);
  }
  useEffect(() => { fetch("/api/teacher/submissions", { cache: "no-store" }).then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "读取作答失败。"); setRows(body.submissions ?? []); setRoster(body.roster ?? []); }).catch((error) => setMessage(error instanceof Error ? error.message : "读取作答失败。")); }, []);
  async function send(action: "comment" | "review") {
    if (!selected) return;
    setBusy(true); setMessage("");
    try {
      const payload = action === "comment" ? { action, submissionId: selected.id, body: comment } : { action, submissionId: selected.id, score: Number(displayedScore), feedback: displayedFeedback };
      const response = await fetch("/api/teacher/submissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "保存失败。");
      setMessage(action === "comment" ? "评论已发送给学生。" : "老师修改的成绩与反馈已保存，并通知学生。");
      setComment("");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败。"); }
    finally { setBusy(false); }
  }
  return <section className="reviews-page reviews-redesign">
    <div className="library-heading"><div><h1>作答批改</h1><p>AI 已先完成评分和具体建议；老师可查看、单独评论或修改成绩。</p></div><span className="review-count">{rows.filter((row) => row.state !== "confirmed").length} 份需老师复核</span></div>
    <div className="review-mode-tabs" role="tablist" aria-label="作答查看方式"><button type="button" role="tab" aria-selected={mode === "questions"} className={mode === "questions" ? "active" : ""} onClick={() => setMode("questions")}>按题目批改</button><button type="button" role="tab" aria-selected={mode === "students"} className={mode === "students" ? "active" : ""} onClick={() => setMode("students")}>按学生查看</button></div>
    {mode === "students" && <div className="review-history-layout"><aside className="review-history-students"><div className="review-section-heading"><div><strong>查找学生</strong><span>{allStudents.length} 名学生</span></div></div><ListSearch value={studentList.query} onChange={studentList.setQuery} placeholder="搜索姓名或登录账号" count={studentList.filteredCount}/><div className="review-history-student-list">{studentList.pageItems.map((item) => <button type="button" key={item.studentId} className={historyStudent?.studentId === item.studentId ? "active" : ""} onClick={() => setHistoryStudentId(item.studentId)}><span className="review-student-avatar">{item.studentName.slice(0, 1)}</span><span><strong>{item.studentName}</strong><small>{item.studentUsername}</small></span><em>{rows.filter((row) => row.studentId === item.studentId).length} 份</em></button>)}</div><ListPagination page={studentList.page} pageCount={studentList.pageCount} total={studentList.filteredCount} pageSize={studentList.pageSize} onPageChange={studentList.setPage}/></aside><section className="review-history-records"><div className="review-section-heading"><div><strong>{historyStudent ? `${historyStudent.studentName}的答题记录` : "答题记录"}</strong><span>按提交时间从近到远 · 共 {historyRows.length} 份</span></div></div>{historyStudent && <ListSearch value={historyList.query} onChange={historyList.setQuery} placeholder="搜索题目或班级" count={historyList.filteredCount}/ >}{historyList.pageItems.length ? <div className="review-history-list">{historyList.pageItems.map((row) => <button type="button" key={row.id} onClick={() => { setQuestionId(row.assignmentId); setStudentId(row.studentId); setSubmissionId(row.id); setMode("questions"); }}><span className="review-history-date">{new Date(row.submittedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}</span><strong>{row.exerciseTitle}</strong><small>{row.classroomName}</small><span className={row.state === "needs_teacher" ? "review-history-status pending" : "review-history-status"}>{row.state === "needs_teacher" ? "需复核" : `${row.teacherScore ?? row.aiCorrectness ?? "—"} 分`}</span></button>)}</div> : <p className="review-history-empty">{historyStudent ? "没有匹配的答题记录。" : "搜索并选择学生，查看全部作答。"}</p>}<ListPagination page={historyList.page} pageCount={historyList.pageCount} total={historyList.filteredCount} pageSize={historyList.pageSize} onPageChange={historyList.setPage}/></section></div>}
    {mode === "questions" && <>
    <div className="review-question-picker"><div className="review-section-heading"><div><strong>选择题目</strong><span>{questions.length} 道有学生作答的题目</span></div></div><ListSearch value={questionList.query} onChange={questionList.setQuery} placeholder="搜索题目或班级" count={questionList.filteredCount}/><div className="review-question-grid">{questionList.pageItems.map((item) => { const pending = item.rows.filter((row) => row.state !== "confirmed").length; return <button type="button" key={item.key} className={`review-question-card ${question?.key === item.key ? "active" : ""}`} onClick={() => { setQuestionId(item.key); setStudentId(""); setSubmissionId(""); setMessage(""); }}><strong>{item.title}</strong><span>{item.classroomName}</span><small>{item.rows.length} 份作答{pending ? ` · ${pending} 份需复核` : " · 已评分"}</small></button>; })}</div><ListPagination page={questionList.page} pageCount={questionList.pageCount} total={questionList.filteredCount} pageSize={questionList.pageSize} onPageChange={questionList.setPage}/></div>
    {question ? <div className="review-workspace"><aside className="review-students"><div className="review-section-heading"><div><strong>学生名单</strong><span>{question.classroomName} · {students.length} 人</span></div></div><label className="review-student-search"><Search size={17}/><input value={studentQuery} onChange={(event) => setStudentQuery(event.target.value)} placeholder="搜索学生姓名"/></label><div className="review-student-scroll">{visibleStudents.map((item) => { const studentRows = question.rows.filter((row) => row.studentId === item.studentId); const pending = studentRows.some((row) => row.state !== "confirmed"); return <button type="button" key={item.studentId} className={`review-student-item ${student?.studentId === item.studentId ? "active" : ""}`} onClick={() => { setStudentId(item.studentId); setSubmissionId(""); setMessage(""); }}><span className="review-student-avatar">{item.studentName.slice(0, 1)}</span><span className="review-student-name"><strong>{item.studentName}</strong><small>{studentRows.length ? `${studentRows.length} 次提交` : "尚未作答"}</small></span><em className={pending ? "pending" : studentRows.length ? "done" : "empty"}>{pending ? "需复核" : studentRows.length ? "已评分" : "未提交"}</em></button>; })}</div></aside>
    <article className="review-detail">{student && selected ? <><div className="review-detail-head"><div><span>{question.classroomName} · {student.studentName}</span><h2>{question.title}</h2></div><small>{new Date(selected.submittedAt).toLocaleString("zh-CN")}</small></div>{attempts.length > 1 && <div className="review-attempts">{attempts.map((row, index) => <button key={row.id} className={row.id === selected.id ? "active" : ""} onClick={() => setSubmissionId(row.id)}>第 {attempts.length - index} 次提交</button>)}</div>}<div className="review-question"><strong>题目要求</strong><p>{question.statement}</p></div>{ai && <div className="ai-review-card light-review"><div className="ai-review-title"><span><Sparkles size={17}/></span><div><strong>AI 初判 · {ai.correctness === "correct" ? "逻辑基本正确" : ai.correctness === "incorrect" ? "发现问题" : "建议复核"}</strong><small>置信度 {Math.round((ai.confidence ?? 0) * 100)}%</small></div><b>{ai.score} 分</b></div><p>{ai.explanation}</p>{ai.questionAnalysis && <p className="review-issue"><strong>题目分析：</strong>{ai.questionAnalysis}</p>}{ai.studentApproach && <p className="review-issue"><strong>学生思路：</strong>{ai.studentApproach}</p>}{ai.issues?.map((issue, index) => <p className="review-issue" key={index}>• {issue}</p>)}{ai.suggestions?.map((suggestion, index) => <p className="review-issue" key={`suggestion-${index}`}>提示：{suggestion}</p>)}</div>}<div className="submitted-code"><div><Code2 size={17}/> 学生代码</div><pre>{selected.code || "（学生表示暂时不会做，尚未提交代码）"}</pre></div><section className="comment-thread"><h3>老师评论</h3>{selected.comments.map((item, index) => <p className="comment-item" key={index}><strong>{item.authorName}</strong>{item.body}</p>)}<div className="comment-compose"><textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="写一条具体、有帮助的建议…" rows={2}/><button className="button button-quiet" onClick={() => send("comment")} disabled={busy || !comment.trim()}>发送评论</button></div></section><div className="confirm-review"><h3>老师覆核（可选）</h3><div className="confirm-fields"><label>分数<input type="number" min={0} max={100} value={displayedScore} onChange={(event) => { setEditedFor(selected.id); setFeedback(displayedFeedback); setScore(event.target.value); }}/></label><label>给学生的反馈<textarea value={displayedFeedback} onChange={(event) => { setEditedFor(selected.id); setScore(displayedScore); setFeedback(event.target.value); }} placeholder="指出做得好的地方和可以改进的部分" rows={2}/></label></div><button className="button button-dark" onClick={() => send("review")} disabled={busy || displayedScore === ""}>保存修改并通知学生</button></div></> : <div className="review-no-submission"><Users size={32}/><strong>{student ? `${student.studentName}还没有提交这道题` : "请选择学生"}</strong><p>提交后，作答与 AI 初判会显示在这里。</p></div>}{message && <p className="review-message" role="status">{message}</p>}</article></div> : <div className="review-no-submission"><CheckCircle2 size={30}/><strong>暂无可批改的作答</strong><p>学生提交练习后，题目会显示在这里。</p></div>}
    </>}
  </section>;
}
