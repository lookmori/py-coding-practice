"use client";

import { useEffect, useState } from "react";
import Editor from "@/app/MonacoEditor";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpenText, Bell, Braces, CheckCircle2, ChevronDown, CircleDot, Code2, FileCode2, LockKeyhole, LogOut, MessageSquareText, Sparkles, Users } from "lucide-react";
import { ListPagination, ListSearch, usePagedSearch } from "@/app/ListControls";
import { formatBeijingDateTime } from "@/lib/exams/beijing-time";
import WrongBookSummary from "./WrongBookSummary";

type Assignment = { progress: "todo" | "submitted" | "confirmed"; assignedAt: string; id: string; classroomId: string; classroomName: string; exerciseId: string; batchId: string; batchTitle: string; title: string; prompt: string; statement: string; difficulty: string; language: string };
type StudentExam = { id: string; shareCode: string; title: string; description: string; durationMinutes: number; effectiveState: "scheduled" | "open" | "ended" | "draft" | "archived"; attemptStatus: "not_started" | "in_progress" | "submitted" | "expired"; startsAt: string | null; endsAt: string | null };

function studentExamStatus(exam: StudentExam) {
  if (exam.attemptStatus === "submitted") return exam.effectiveState === "ended" ? "已交卷 · 查看成绩" : "已交卷 · 等待考试结束";
  if (exam.attemptStatus === "expired") return "答题时间已到 · 查看答卷";
  if (exam.effectiveState === "ended") return "已结束 · 未交卷";
  if (exam.effectiveState === "scheduled") return "尚未开始";
  return exam.attemptStatus === "in_progress" ? "答题中 · 继续答题" : "未作答 · 开始考试";
}
type Review = { correctness: "correct" | "incorrect" | "uncertain"; confidence: number; score: number; explanation: string; questionAnalysis?: string; studentApproach?: string; issues: string[]; suggestions: string[] };
type TeacherComment = { body: string; authorName: string; createdAt: string };
type LearningHint = { hint: string; focus: string };
function HintText({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/g).map((part, index) => part.startsWith("`") && part.endsWith("`") ? <code key={index}>{part.slice(1, -1)}</code> : part)}</>;
}
type StudentNotification = { id: string; kind: string; createdAt: string; readAt: string | null; assignmentId: string; exerciseTitle: string; classroomName: string; teacherScore: number | null; aiScore: number | null };
const progressLabel = { todo: "未完成", submitted: "等待老师复核", confirmed: "已评分" } as const;

type PracticeGroup = { key: string; classroomName: string; batchTitle: string; assignedAt: string; rows: Assignment[] };

function PracticeBatch({ group, number, query, expanded, page, onToggle, onPageChange, onOpen }: { group: PracticeGroup; number: number; query: string; expanded: boolean | undefined; page: number; onToggle: (open: boolean) => void; onPageChange: (page: number) => void; onOpen: (assignment: Assignment) => void }) {
  const normalized = query.trim().toLocaleLowerCase();
  const matchesGroup = `${group.classroomName} ${group.batchTitle}`.toLocaleLowerCase().includes(normalized);
  const rows = !normalized || matchesGroup ? group.rows : group.rows.filter((item) => `${item.title} ${item.statement} ${item.difficulty}`.toLocaleLowerCase().includes(normalized));
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const isOpen = expanded ?? Boolean(normalized);
  const completed = group.rows.filter((item) => item.progress !== "todo").length;

  return <section className={`student-practice-group ${isOpen ? "is-open" : ""}`}>
    <button type="button" className="student-practice-toggle" aria-expanded={isOpen} onClick={() => onToggle(!isOpen)}>
      <span className="student-practice-toggle-icon"><Code2 size={19}/></span>
      <span className="student-practice-toggle-main"><small>{group.classroomName} <i>·</i> {new Date(group.assignedAt).toLocaleDateString("zh-CN")}</small><strong>{group.batchTitle || `练习 ${number}`}</strong><em>{group.rows.length} 道编程题</em></span>
      <span className="student-practice-toggle-progress"><b>{completed}/{group.rows.length}</b><small>已提交</small></span>
      <ChevronDown className="student-practice-chevron" size={18}/>
    </button>
    {isOpen && <div className="student-practice-body"><div className="student-practice-body-head"><span>{normalized && !matchesGroup ? `匹配 ${rows.length} 道题` : "本批题目"}</span><span>每页最多 {pageSize} 题</span></div><div className="assignment-list">{visibleRows.map((assignment) => <button className="assignment-card" key={assignment.id} onClick={() => onOpen(assignment)}><span className="student-question-number">{String(group.rows.indexOf(assignment) + 1).padStart(2, "0")}</span><span className="assignment-info"><strong>{assignment.title}</strong><small>{assignment.difficulty} <i>·</i> Python 编程题</small></span><span className={`student-progress ${assignment.progress}`}>{progressLabel[assignment.progress]}</span><ArrowRight size={16}/></button>)}</div>{rows.length > pageSize && <nav className="student-question-pages" aria-label={`${group.classroomName}练习题分页`}><span>第 {currentPage} / {pageCount} 页 · 共 {rows.length} 题</span><div><button type="button" onClick={() => onPageChange(Math.max(1, currentPage - 1))} disabled={currentPage === 1}>上一页</button><button type="button" onClick={() => onPageChange(Math.min(pageCount, currentPage + 1))} disabled={currentPage === pageCount}>下一页 <ArrowRight size={13}/></button></div></nav>}</div>}
  </section>;
}

function PracticeFeedback({ score, feedback, review, needsTeacher, comments }: { score: number | null; feedback: string; review: Review | null; needsTeacher: boolean; comments: TeacherComment[] }) {
  return <section className="student-feedback" aria-label="作答反馈">
    <div className="student-feedback-heading"><span><MessageSquareText size={16}/></span><div><h2>作答反馈</h2><p>AI 会在提交后给出初评分数和修改建议；老师可以继续覆核。</p></div></div>
    {score !== null && <article className={`student-feedback-card teacher-grade ${score < 60 ? "grade-review" : ""}`}><div className="student-feedback-card-head"><div><span className="feedback-icon"><CheckCircle2 size={17}/></span><div><small>教师最终批改</small><h3>老师已批改</h3></div></div><strong className="teacher-grade-score">{score}<small> 分</small></strong></div><div className="teacher-grade-body"><strong>老师评语</strong><p>{feedback || "老师已确认本题成绩，暂无文字评语。"}</p></div></article>}
    {review && <article className="student-feedback-card ai-feedback"><div className="student-feedback-card-head"><div><span className="feedback-icon"><Sparkles size={17}/></span><div><small>代码分析</small><h3>AI 初评与修改建议</h3></div></div><span className="ai-feedback-score">{review.score} 分</span></div><p className="ai-feedback-summary">{review.explanation}</p>{(review.questionAnalysis || review.studentApproach) && <div className="ai-feedback-details">{review.questionAnalysis && <div><strong>题目分析</strong><p>{review.questionAnalysis}</p></div>}{review.studentApproach && <div><strong>你的解题思路</strong><p>{review.studentApproach}</p></div>}</div>}{(review.issues.length > 0 || review.suggestions.length > 0) && <div className="ai-feedback-lists">{review.issues.length > 0 && <div><strong>可以改进</strong><ul>{review.issues.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}{review.suggestions.length > 0 && <div><strong>接下来可以尝试</strong><ul>{review.suggestions.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}</div>}</article>}
    {needsTeacher && <article className="student-feedback-card feedback-pending"><strong>等待老师复核</strong><p>AI 对这份作答的判断还不够确定，正在等待老师复核。</p></article>}
    {comments.length > 0 && <article className="student-feedback-card student-teacher-replies"><div className="student-feedback-card-head"><div><span className="feedback-icon"><MessageSquareText size={17}/></span><div><small>交流记录</small><h3>老师的回复</h3></div></div><span>{comments.length} 条</span></div>{comments.map((item, index) => <div className="student-teacher-reply" key={`${item.createdAt}-${index}`}><div><strong>{item.authorName}</strong><time>{new Date(item.createdAt).toLocaleString("zh-CN")}</time></div><p>{item.body}</p></div>)}</article>}
  </section>;
}

export default function StudentPortal({ displayName, practiceScope }: { displayName: string; practiceScope?: { classroomId: string; batchId: string } }) {
  const router = useRouter();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [needsTeacher, setNeedsTeacher] = useState(false);
  const [teacherComments, setTeacherComments] = useState<TeacherComment[]>([]);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [teacherScore, setTeacherScore] = useState<number | null>(null);
  const [teacherFeedback, setTeacherFeedback] = useState("");
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});
  const [batchPages, setBatchPages] = useState<Record<string, number>>({});
  const [loadingSubmission, setLoadingSubmission] = useState(false);
  const [hintBusy, setHintBusy] = useState(false);
  const [hints, setHints] = useState<LearningHint[]>([]);
  const [hintError, setHintError] = useState("");
  const practiceGroups = Array.from(assignments.reduce((groups, item) => {
    const key = `${item.classroomId}:${item.batchId}`;
    const group = groups.get(key);
    if (group) group.rows.push(item);
    else groups.set(key, { key, classroomName: item.classroomName, batchTitle: item.batchTitle, assignedAt: item.assignedAt, rows: [item] });
    return groups;
  }, new Map<string, PracticeGroup>()).values()).sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());
  const assignmentList = usePagedSearch(practiceGroups, (group) => `${group.classroomName} ${group.batchTitle} ${group.rows.map((item) => `${item.title} ${item.statement} ${item.difficulty}`).join(" ")}`, 5);
  const unreadCount = notifications.filter((item) => !item.readAt).length;
  function loadNotifications() {
    fetch("/api/student/notifications", { cache: "no-store" }).then(async (response) => {
      if (response.ok) setNotifications((await response.json()).notifications ?? []);
    }).catch(() => undefined);
  }
  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 30_000);
    const onFocus = () => loadNotifications();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, []);
  const examList = usePagedSearch(exams, (item) => `${item.title} ${item.description} ${item.effectiveState}`, 6);
  const selectedIndex = selected ? assignments.findIndex((assignment) => assignment.id === selected.id) : -1;
  useEffect(() => {
    fetch("/api/student/assignments").then(async (response) => {
      if (!response.ok) throw new Error("暂时无法读取练习列表。");
      const body = await response.json();
      const visible = practiceScope ? (body.assignments ?? []).filter((assignment: Assignment) => assignment.classroomId === practiceScope.classroomId && assignment.batchId === practiceScope.batchId) : body.assignments ?? [];
      setAssignments(visible);
      if (practiceScope && visible.length) openAssignment(visible[0]);
      if (practiceScope && !visible.length) setError("这批练习已删除，或你已不在对应班级。");
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "读取练习失败。" )).finally(() => setLoading(false));
  }, [practiceScope]);
  useEffect(() => {
    fetch("/api/student/exams").then(async (response) => { if (!response.ok) return; const body = await response.json(); setExams(body.exams ?? []); }).catch(() => undefined);
  }, []);
  function openAssignment(assignment: Assignment) {
    setSelected(assignment); setCode(""); setReview(null); setNeedsTeacher(false); setTeacherComments([]); setTeacherScore(null); setTeacherFeedback(""); setError(""); setHasSubmitted(false); setLoadingSubmission(true); setHints([]); setHintError("");
    fetch(`/api/student/submissions/latest?assignmentId=${encodeURIComponent(assignment.id)}`).then(async (response) => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "无法读取作答反馈。");
      if (body.submission) { setCode(body.submission.code || ""); setReview(body.submission.review ?? null); setNeedsTeacher(body.submission.state === "needs_teacher"); setTeacherComments(body.comments ?? []); setTeacherScore(body.submission.teacherScore ?? null); setTeacherFeedback(body.submission.teacherFeedback ?? ""); setHasSubmitted(true); setAssignments((current) => current.map((item) => item.id === assignment.id ? { ...item, progress: body.submission.state === "confirmed" ? "confirmed" : "submitted" } : item)); }
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "读取作答反馈失败。")).finally(() => setLoadingSubmission(false));
  }
  async function openNotification(item: StudentNotification) {
    if (!item.readAt) {
      const response = await fetch("/api/student/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ notificationId: item.id }) });
      if (response.ok) setNotifications((current) => current.map((entry) => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry));
    }
    const assignment = assignments.find((entry) => entry.id === item.assignmentId);
    setMessagesOpen(false);
    if (assignment) openAssignment(assignment);
  }
  async function submit() {
    if (!selected || hasSubmitted || !code.trim()) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/student/submissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assignmentId: selected.id, code }) });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setHasSubmitted(true);
          const latestResponse = await fetch(`/api/student/submissions/latest?assignmentId=${encodeURIComponent(selected.id)}`);
          const latest = await latestResponse.json();
          if (latestResponse.ok && latest.submission) {
            setCode(latest.submission.code || "");
            setReview(latest.submission.review ?? null);
            setNeedsTeacher(latest.submission.state === "needs_teacher");
            setTeacherComments(latest.comments ?? []); setTeacherScore(latest.submission.teacherScore ?? null); setTeacherFeedback(latest.submission.teacherFeedback ?? "");
          }
        }
        throw new Error(body.error ?? "提交失败。");
      }
      setHasSubmitted(true); setAssignments((current) => current.map((item) => item.id === selected.id ? { ...item, progress: body.state === "confirmed" ? "confirmed" : "submitted" } : item));
      if (body.review) setReview(body.review as Review); else setNeedsTeacher(true);
      setNeedsTeacher(body.state === "needs_teacher"); setTeacherComments([]); loadNotifications();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "提交失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function requestHint() {
    if (!selected || hasSubmitted || hintBusy || hints.length >= 3) return;
    setHintBusy(true); setHintError("");
    try {
      const response = await fetch("/api/student/hints", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assignmentId: selected.id, code, level: hints.length + 1, previousHints: hints }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "暂时无法获取提示。");
      setHints((current) => [...current, body.hint as LearningHint]);
    } catch (cause) { setHintError(cause instanceof Error ? cause.message : "暂时无法获取提示。"); }
    finally { setHintBusy(false); }
  }
  return <main className="student-app"><header className="student-top"><Link href="/student" className="student-brand"><span><Braces size={19}/></span><strong>码上学</strong></Link><div className="student-user"><button className="student-notification-trigger" onClick={() => setMessagesOpen((current) => !current)} aria-label={`消息${unreadCount ? `，${unreadCount}条未读` : ""}`} aria-expanded={messagesOpen}><Bell size={17}/>{unreadCount > 0 && <b>{unreadCount > 99 ? "99+" : unreadCount}</b>}</button><span>{displayName.slice(0, 1)}</span><strong>{displayName}</strong><button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }} aria-label="退出登录"><LogOut size={16}/></button></div></header>{messagesOpen && <section className="student-message-popover" aria-label="学习消息"><div className="student-message-head"><strong>学习消息</strong><span>{unreadCount ? `${unreadCount} 条未读` : "全部已读"}</span></div>{notifications.length ? <div className="student-message-list">{notifications.map((item) => <button key={item.id} className={item.readAt ? "" : "unread"} onClick={() => openNotification(item)}><span className="student-message-symbol">{item.kind === "review" ? <CheckCircle2 size={17}/> : item.kind === "ai_review" ? <Sparkles size={17}/> : <MessageSquareText size={17}/>}</span><span><strong>{item.kind === "review" ? "老师已修改你的成绩" : item.kind === "ai_review" ? "AI 已完成练习评分" : "老师回复了你的练习"}</strong><small>{item.classroomName} · {item.exerciseTitle}{item.kind === "review" && item.teacherScore !== null ? ` · ${item.teacherScore} 分` : item.kind === "ai_review" && item.aiScore !== null ? ` · ${item.aiScore} 分` : ""}</small><time>{new Date(item.createdAt).toLocaleString("zh-CN")}</time></span>{!item.readAt && <i/>}</button>)}</div> : <p className="student-message-empty">AI 评分、老师修改成绩或评论后，消息会显示在这里。</p>}</section>}{selected ? <div className="student-work"><button className="back-link" onClick={() => { setSelected(null); loadNotifications(); }} disabled={busy || hintBusy}><ArrowLeft size={14}/> 返回练习</button><nav className="student-question-nav" aria-label="练习题目导航"><button className="button button-quiet" onClick={() => selectedIndex > 0 && openAssignment(assignments[selectedIndex - 1])} disabled={selectedIndex <= 0 || loadingSubmission || busy || hintBusy}><ArrowLeft size={14}/> 上一题</button><span>第 <strong>{selectedIndex + 1}</strong> / {assignments.length} 题</span><button className="button button-quiet" onClick={() => selectedIndex < assignments.length - 1 && openAssignment(assignments[selectedIndex + 1])} disabled={selectedIndex < 0 || selectedIndex >= assignments.length - 1 || loadingSubmission || busy || hintBusy}>下一题 <ArrowRight size={14}/></button></nav><div className="student-task-head"><div><span className="class-chip"><Users size={13}/>{selected.classroomName}</span><h1>{selected.title}</h1><p>{selected.difficulty} <span className="inline-dot">·</span> Python 练习</p></div>{hasSubmitted && <span className="submission-locked"><LockKeyhole size={13}/> 已提交 · 只读</span>}</div><div className="student-task-grid"><section className="student-question"><div className="question-label"><FileCode2 size={16}/> 题目要求</div><p>{selected.statement}</p>{selected.prompt && <div className="hint-box"><Sparkles size={16}/><p><strong>老师的提示</strong><br/>{selected.prompt}</p></div>}{!hasSubmitted && hints.length > 0 && <div className="learning-hints" aria-live="polite"><div className="learning-hints-head"><span><Sparkles size={15}/></span><div><strong>思路提示</strong><small>逐步引导，答案由你来完成</small></div></div>{hints.map((item, index) => <article key={index} className={index === hints.length - 1 ? "is-latest" : ""}><span className="learning-hint-number">{index + 1}</span><div className="learning-hint-content"><small>提示 {index + 1}{index === hints.length - 1 ? " · 最新" : ""}</small><strong>{item.focus}</strong><p><HintText text={item.hint}/></p></div></article>)}</div>}{hintError && <p className="form-error student-error" role="alert">{hintError}</p>}<div className="student-ai-note"><MessageSquareText size={15}/><span>提交后 AI 会分析代码逻辑与边界情况。老师可以复核并给你反馈。</span></div></section><section className="student-editor"><div className="editor-top"><div className="file-tab"><Code2 size={15}/> main.py <i/></div><span className="student-saved">{hasSubmitted ? <><LockKeyhole size={12}/> 答案已锁定，仅供查看</> : loadingSubmission ? "正在读取已有答案…" : "草稿仅保存在当前页面"}</span></div><Editor height="390px" defaultLanguage="python" theme="vs-dark" value={code} onChange={(value) => setCode(value ?? "")} options={{ minimap: { enabled: false }, fontSize: 14, lineNumbers: "on", scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 18 }, fontFamily: "var(--font-geist-mono)", tabSize: 4, readOnly: hasSubmitted || loadingSubmission || busy }}/>{!hasSubmitted && <div className="student-submit-row"><button className="button button-submit" onClick={submit} disabled={busy || loadingSubmission || !code.trim()}>{busy ? "正在分析…" : "提交答案"}<ArrowRight size={15}/></button><button className="button button-help" onClick={requestHint} disabled={hintBusy || busy || loadingSubmission || hints.length >= 3}><Sparkles size={14}/>{hintBusy ? "正在整理提示…" : hints.length >= 3 ? "提示已用完" : hints.length ? "再给一个提示" : "我不会做，需要提示"}</button></div>}</section></div>{error && <p className="form-error student-error" role="alert">{error}</p>}{hasSubmitted && <PracticeFeedback score={teacherScore} feedback={teacherFeedback} review={review} needsTeacher={needsTeacher} comments={teacherComments}/>}</div> : <div className="student-home"><span className="student-greeting-icon"><Braces size={20}/></span><div className="student-welcome"><span>你的学习空间</span><h1>你好，{displayName}</h1><p>每一次尝试，都会让你离答案更近一点。</p></div><div className="student-section-head"><div><h2>我的考试</h2><p>家长可在考试结束后使用学生账号查看考试说明和成绩。</p></div><span className="assignment-count">{exams.length} 项</span></div><ListSearch value={examList.query} onChange={examList.setQuery} placeholder="搜索考试" count={examList.filteredCount}/>{examList.pageItems.length ? <div className="assignment-list">{examList.pageItems.map((exam) => <Link className="assignment-card" href={`/exam/${exam.shareCode}`} key={exam.id}><span className="assignment-icon"><FileCode2 size={18}/></span><span className="assignment-info"><strong>{exam.title}</strong><small>{exam.durationMinutes} 分钟 <i>·</i> {studentExamStatus(exam)}</small><small className="student-exam-deadline">截止 {formatBeijingDateTime(exam.endsAt)}</small></span><ArrowRight size={17}/></Link>)}</div> : <div className="exam-empty-inline">{exams.length ? "没有匹配的考试。" : "老师发布考试后会显示在这里。"}</div>}<ListPagination page={examList.page} pageCount={examList.pageCount} total={examList.filteredCount} pageSize={examList.pageSize} onPageChange={examList.setPage}/><WrongBookSummary/><Link className="knowledge-home-link" href="/student/knowledge"><span><BookOpenText size={18}/></span><div><strong>知识点总结</strong><small>按文件夹浏览学习笔记和重点内容</small></div><span className="knowledge-home-link-action">打开资料库 <ArrowRight size={14}/></span></Link><div className="student-section-head"><div><h2>我的练习</h2><p>按布置批次查看题目，点开题目可查看代码、AI 分析和老师反馈。</p></div><span className="assignment-count">{practiceGroups.length} 批 · {assignments.length} 题</span></div><div className="student-practice-summary"><span><CircleDot size={14}/> 未完成 <b>{assignments.filter((item) => item.progress === "todo").length}</b></span><span><MessageSquareText size={14}/> 待复核 <b>{assignments.filter((item) => item.progress === "submitted").length}</b></span><span><CheckCircle2 size={14}/> 已评分 <b>{assignments.filter((item) => item.progress === "confirmed").length}</b></span></div><ListSearch value={assignmentList.query} onChange={assignmentList.setQuery} placeholder="搜索批次、题目或班级" count={assignmentList.filteredCount}/>{loading ? <div className="student-empty">正在读取练习…</div> : error ? <div className="student-empty">{error}</div> : assignmentList.pageItems.length === 0 ? <div className="student-empty"><span><Code2 size={22}/></span><strong>{assignments.length ? "没有匹配的练习" : "暂时没有新练习"}</strong><p>{assignments.length ? "试试其他关键词。" : "老师布置练习后，会显示在这里。"}</p></div> : <div className="student-practice-groups">{assignmentList.pageItems.map((group) => <PracticeBatch key={group.key} group={group} number={practiceGroups.length - practiceGroups.indexOf(group)} query={assignmentList.query} expanded={expandedBatches[group.key]} page={batchPages[group.key] ?? 1} onToggle={(open) => setExpandedBatches((current) => ({ ...current, [group.key]: open }))} onPageChange={(page) => setBatchPages((current) => ({ ...current, [group.key]: page }))} onOpen={openAssignment}/>)}</div>}<ListPagination page={assignmentList.page} pageCount={assignmentList.pageCount} total={assignmentList.filteredCount} pageSize={assignmentList.pageSize} onPageChange={assignmentList.setPage}/><footer className="student-footer">码上学 <span>·</span> 让每一次练习都有回响</footer></div>}</main>;
}
