"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CustomSelect, { useConfirmDialog } from "./CustomSelect";
import CustomDateTimePicker from "./CustomDateTimePicker";
import TeacherInsights from "./TeacherInsights";
import TeacherReviews from "./TeacherReviews";
import DashboardHero from "./DashboardHero";
import { ListPagination, ListSearch, usePagedSearch } from "./ListControls";
import { beijingDateTimeToIso, formatBeijingDateTime } from "@/lib/exams/beijing-time";
import { parseCsvRows } from "@/lib/import/csv";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell,
  Braces, Check, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Code2, FileCode2, Layers3, Link2, LogOut, Menu,
  MessageSquareText, MoreHorizontal, Pencil, Plus, Search, Settings2,
  ShieldCheck, Sparkles, Trash2, UserPlus, Users, X,
} from "lucide-react";

type View = "overview" | "classes" | "reviews" | "practice" | "exams" | "insights" | "settings";

async function readImportRows(file: File) {
  let cells: unknown[][];
  if (/\.csv$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      content = new TextDecoder("gb18030").decode(bytes);
    }
    cells = parseCsvRows(content);
  } else if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    cells = await readSheet(file);
  } else {
    throw new Error("请上传 CSV 或 .xlsx 文件；旧版 .xls 文件请先另存为 .xlsx。");
  }
  const [header, ...rows] = cells;
  if (!header?.length) throw new Error("文件中没有可读取的表格。");
  const names = header.map((value) => String(value ?? "").replace(/^\uFEFF/, "").trim());
  return rows.filter((row) => row.some((value) => String(value ?? "").trim())).map((row) => Object.fromEntries(names.map((name, index) => [name, String(row[index] ?? "").trim()])) as Record<string, unknown>);
}

const navItems: { id: View; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "工作台", icon: Layers3 },
  { id: "classes", label: "我的班级", icon: Users },
  { id: "reviews", label: "作答批改", icon: MessageSquareText },
  { id: "practice", label: "练习题库", icon: Code2 },
  { id: "exams", label: "考试管理", icon: FileCode2 },
  { id: "insights", label: "学习分析", icon: Activity },
];

const students = [
  { name: "林知夏", initials: "知", color: "lavender", task: "列表与切片", score: 96, state: "已完成", time: "10:42" },
  { name: "陈一鸣", initials: "鸣", color: "mint", task: "列表与切片", score: 82, state: "待复核", time: "10:38" },
  { name: "周可欣", initials: "可", color: "peach", task: "列表与切片", score: 91, state: "已完成", time: "10:26" },
  { name: "许安然", initials: "安", color: "blue", task: "列表与切片", score: 0, state: "进行中", time: "—" },
];

function cn(view: View, active: View) {
  return view === active ? "nav-link active" : "nav-link";
}

type Overview = {
  periodDays: number;
  metrics: { activeStudents: number; totalStudents: number; completionRate: number; pendingReview: number; averageAccuracy: number | null; hasAssignments: boolean };
  activity: Array<{ date: string; submissions: number; activeStudents: number }>;
  recentSubmissions: Array<{ id: string; studentName: string; exerciseTitle: string; classroomName: string; score: number | null; state: string; submittedAt: string }>;
};

function chartPath(values: number[], max: number) {
  const points = values.map((value, index) => `${Math.round(index * 720 / Math.max(values.length - 1, 1))},${Math.round(172 - value / max * 145)}`);
  return points.map((point, index) => `${index ? "L" : "M"} ${point}`).join(" ");
}

function Dashboard({ displayName, demoMode, onOpenReviews, onNewPractice, onOpenInsights, onOpenClasses }: { displayName: string; demoMode: boolean; onOpenReviews: () => void; onNewPractice: () => void; onOpenInsights: () => void; onOpenClasses: () => void }) {
  const [showImport, setShowImport] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [periodDays, setPeriodDays] = useState(7);
  const [refreshVersion, setRefreshVersion] = useState(0);
  useEffect(() => {
    if (demoMode) return;
    const controller = new AbortController();
    fetch(`/api/teacher/overview?days=${periodDays}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "读取工作台数据失败。");
      if (!controller.signal.aborted) { setOverview(body); setOverviewError(""); }
    }).catch((cause) => { if (!controller.signal.aborted) { setOverview(null); setOverviewError(cause instanceof Error ? cause.message : "读取工作台数据失败。"); } });
    return () => controller.abort();
  }, [demoMode, periodDays, refreshVersion]);
  const metrics = overview?.metrics;
  const roster = demoMode ? students.map((student) => ({ id: student.name, name: student.name, initials: student.initials, color: student.color, task: student.task, score: student.score || null, state: student.state, time: student.time })) : (overview?.recentSubmissions ?? []).map((student, index) => ({
    id: student.id, name: student.studentName, initials: student.studentName.slice(0, 1), color: ["lavender", "mint", "peach", "blue"][index % 4], task: student.exerciseTitle, score: student.score, state: student.state === "confirmed" ? "已确认" : student.state === "needs_teacher" ? "待复核" : "AI 初判", time: new Date(student.submittedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
  }));
  const activity = overview?.activity ?? [];
  const chartStep = demoMode ? 25 : Math.max(1, Math.ceil(Math.max(1, ...activity.map((day) => Math.max(day.activeStudents, day.submissions))) / 4));
  const chartMax = chartStep * 4;
  const chartLabels = [4, 3, 2, 1, 0].map((step) => step * chartStep);
  const activePath = chartPath(activity.map((day) => day.activeStudents), chartMax);
  const submissionPath = chartPath(activity.map((day) => day.submissions), chartMax);
  return (
    <div className="teacher-home">
      <DashboardHero displayName={displayName} onImport={() => setShowImport(true)} onNewPractice={onNewPractice}/>

      {overviewError && <div className="dashboard-data-error" role="alert"><span>{overviewError}</span><button type="button" onClick={() => setRefreshVersion((current) => current + 1)}>重新加载</button></div>}

      <section className="metric-grid" aria-label="班级概况">
        <article className="metric-card"><div className="metric-top"><span>近 {periodDays} 天活跃学生</span><span className="metric-icon blue-icon"><Users size={18} /></span></div><div className="metric-value">{demoMode ? 86 : metrics?.activeStudents ?? "—"}<span className="metric-unit">/ {demoMode ? 92 : metrics?.totalStudents ?? "—"}</span></div><div className="metric-foot"><span className="trend up"><ArrowUpRight size={14}/></span><span>有提交记录的学生</span></div></article>
        <article className="metric-card"><div className="metric-top"><span>练习完成率</span><span className="metric-icon green-icon"><Check size={18} /></span></div><div className="metric-value">{demoMode ? 78 : metrics?.completionRate ?? "—"}<span className="metric-unit">%</span></div><div className="metric-foot"><span>{demoMode || metrics?.hasAssignments ? `近 ${periodDays} 天布置练习` : `近 ${periodDays} 天尚未布置练习`}</span><div className="tiny-bars"><i/><i/><i/><i/><i/><i/><i/></div></div></article>
        <button className="metric-card metric-button" onClick={onOpenReviews}><div className="metric-top"><span>待复核答案</span><span className="metric-icon amber-icon"><MessageSquareText size={18} /></span></div><div className="metric-value">{demoMode ? 12 : metrics?.pendingReview ?? "—"}<span className="metric-unit"> 份</span></div><div className="metric-foot"><span className="trend neutral"><Clock3 size={13}/> 等待老师反馈</span><span className="metric-arrow"><ArrowRight size={16} /></span></div></button>
        <article className="metric-card"><div className="metric-top"><span>近 {periodDays} 天平均正确率</span><span className="metric-icon violet-icon"><Sparkles size={18} /></span></div><div className="metric-value">{demoMode ? 84 : metrics?.averageAccuracy ?? "—"}<span className="metric-unit">%</span></div><div className="metric-foot"><span>{demoMode || metrics?.averageAccuracy !== null ? "来自学生答题" : "暂无成绩数据"}</span><span className="metric-note">AI 与老师评分</span></div></article>
      </section>

      <section className="content-grid">
        <article className="panel activity-panel">
          <div className="panel-head"><div><h2>班级学习活跃度</h2><p>学生提交练习的情况</p></div><CustomSelect className="dashboard-period-select" value={String(periodDays)} onChange={(value) => { setOverview(null); setOverviewError(""); setPeriodDays(Number(value)); }} options={[{ value: "7", label: "最近 7 天" }, { value: "30", label: "最近 30 天" }]}/></div>
          <div className="chart-legend"><span><i className="legend-dot primary-dot"/>提交人数</span><span><i className="legend-dot faint-dot"/>提交份数</span></div>
          <div className="chart-wrap">
            <div className="y-labels">{chartLabels.map((label) => <span key={label}>{label}</span>)}</div>
            <div className="chart-area">
              <div className="gridline g1"/><div className="gridline g2"/><div className="gridline g3"/><div className="gridline g4"/><div className="gridline g5"/>
              <svg viewBox="0 0 720 190" preserveAspectRatio="none" role="img" aria-label={`近 ${periodDays} 天练习提交趋势`}>
                <defs><linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#467b70" stopOpacity=".18"/><stop offset="100%" stopColor="#467b70" stopOpacity="0"/></linearGradient></defs>
                {demoMode ? <><path d="M0 142 C45 132 53 112 105 119 S165 145 205 106 S260 106 308 91 S365 101 410 73 S465 82 514 64 S568 77 616 40 S672 52 720 23 L720 190 L0 190Z" fill="url(#areaFill)"/><path d="M0 142 C45 132 53 112 105 119 S165 145 205 106 S260 106 308 91 S365 101 410 73 S465 82 514 64 S568 77 616 40 S672 52 720 23" fill="none" stroke="#3f796c" strokeWidth="3" strokeLinecap="round"/><path d="M0 166 C45 153 53 141 105 148 S165 162 205 136 S260 141 308 121 S365 135 410 109 S465 119 514 100 S568 111 616 81 S672 88 720 67" fill="none" stroke="#c2d9d3" strokeWidth="2" strokeDasharray="5 7" strokeLinecap="round"/><circle cx="616" cy="40" r="5" fill="#fff" stroke="#3f796c" strokeWidth="3"/><circle cx="720" cy="23" r="5" fill="#fff" stroke="#3f796c" strokeWidth="3"/></> : <><path d={`${activePath} L 720 190 L 0 190 Z`} fill="url(#areaFill)"/><path d={activePath} fill="none" stroke="#3f796c" strokeWidth="3" strokeLinecap="round"/><path d={submissionPath} fill="none" stroke="#c2d9d3" strokeWidth="2" strokeDasharray="5 7" strokeLinecap="round"/></>}
              </svg>
              <div className="x-labels">{demoMode ? ["周三", "周四", "周五", "周六", "周日", "周一", "周二"].map((day) => <span key={day}>{day}</span>) : activity.map((day, index) => <span key={day.date}>{periodDays === 7 ? new Date(`${day.date}T12:00:00`).toLocaleDateString("zh-CN", { weekday: "short" }) : index % 5 === 0 || index === activity.length - 1 ? new Date(`${day.date}T12:00:00`).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : ""}</span>)}</div>
            </div>
          </div>
        </article>

        <article className="panel focus-panel">
          <div className="panel-head"><div><h2>需要关注</h2><p>学生的练习信号</p></div><button className="icon-button" aria-label="查看学习分析" title="查看学习分析" onClick={onOpenInsights}><MoreHorizontal size={19}/></button></div>
          <button className="focus-item focus-button" onClick={onOpenReviews}><span className="focus-symbol amber-icon"><MessageSquareText size={17}/></span><span className="focus-text"><strong>{demoMode ? 12 : metrics?.pendingReview ?? 0} 份答案等待复核</strong><span>{metrics?.pendingReview === 0 && !demoMode ? "当前没有待复核答案" : "打开作答批改查看 AI 初判与代码"}</span></span><ChevronRight size={16} className="muted-icon"/></button>
          <button className="focus-item focus-button" onClick={metrics?.hasAssignments || demoMode ? onOpenInsights : onNewPractice}><span className="focus-symbol rose-icon"><ArrowDownRight size={17}/></span><span className="focus-text"><strong>{demoMode ? "循环基础正确率下降" : metrics?.hasAssignments ? `近 ${periodDays} 天练习完成情况` : "还没有布置练习"}</strong><span>{demoMode ? "四年级 2 班较上周下降 8%" : metrics?.hasAssignments ? `已完成 ${metrics?.completionRate ?? 0}% 的练习` : "打开练习题库生成并布置"}</span></span><ChevronRight size={16} className="muted-icon"/></button>
          <button className="focus-item focus-button" onClick={onOpenClasses}><span className="focus-symbol green-icon"><Check size={17}/></span><span className="focus-text"><strong>{demoMode ? "本周学习目标已完成" : "班级学生名单"}</strong><span>{demoMode ? "3 个班级达成练习计划" : `${metrics?.totalStudents ?? 0} 位学生已加入班级`}</span></span><ChevronRight size={16} className="muted-icon"/></button>
          <button className="text-link" onClick={onOpenReviews}>查看待复核答案 <ArrowRight size={14}/></button>
        </article>
      </section>

      <section className="panel roster-panel">
        <div className="panel-head roster-head"><div><h2>最近的学生作答</h2><p>{demoMode ? "四年级 2 班 · 列表与切片" : `近 ${periodDays} 天的练习提交`}</p></div><div className="roster-tools"><button className="button button-quiet" onClick={onOpenReviews}>查看全部与搜索 <ArrowRight size={14}/></button></div></div>
        <div className="table-scroll"><table><thead><tr><th>学生</th><th>练习内容</th><th>得分</th><th>AI 初步判断</th><th>提交时间</th><th></th></tr></thead><tbody>{roster.map((student) => <tr key={student.id}><td><div className="student-name"><span className={`student-avatar ${student.color}`}>{student.initials}</span><strong>{student.name}</strong></div></td><td>{student.task}</td><td>{student.score !== null ? <strong className="score">{student.score}<span>/ 100</span></strong> : <span className="muted">—</span>}</td><td><span className={`status ${student.state === "待复核" ? "status-review" : student.state === "进行中" ? "status-progress" : "status-done"}`}><i/>{student.state}</span></td><td className="muted">{student.time}</td><td><button className="row-open" aria-label={`查看${student.name}作答`} onClick={onOpenReviews}><ArrowRight size={16}/></button></td></tr>)}</tbody></table></div>
        <div className="table-bottom"><span>{demoMode ? "显示 4 位学生，共 92 位" : `显示 ${roster.length} 份作答`}</span><button className="text-link" onClick={onOpenReviews}>打开全部作答 <ArrowRight size={14}/></button></div>
      </section>
      {showImport && <ImportDialog onClose={() => setShowImport(false)} onImported={() => setRefreshVersion((current) => current + 1)}/>}
    </div>
  );
}

function ImportDialog({ onClose, initialClassId = "", onImported }: { onClose: () => void; initialClassId?: string; onImported?: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [classroomId, setClassroomId] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{ created: number; skipped: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/teacher/classes").then(async (response) => {
      if (!response.ok) return;
      const body = await response.json();
      setClasses(body.classrooms ?? []);
      setClassroomId(initialClassId || body.classrooms?.[0]?.id || "");
    }).catch(() => undefined);
  }, [initialClassId]);
  async function importRoster() {
    if (!file || !classroomId) return;
    setBusy(true); setMessage("");
    try {
      const rows = await readImportRows(file);
      if (!rows.length || !("登录名" in rows[0] || "username" in rows[0]) || !("学生姓名" in rows[0] || "姓名" in rows[0] || "displayName" in rows[0])) {
        throw new Error("无法识别表头，请确认第一行是“登录名、学生姓名”，或重新下载模板。");
      }
      const roster = rows.map((row) => ({
        username: String(row["登录名"] ?? row.username ?? "").trim(),
        displayName: String(row["学生姓名"] ?? row["姓名"] ?? row.displayName ?? "").trim(),
      })).filter((student) => student.username || student.displayName);
      const response = await fetch("/api/teacher/students/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classroomId, students: roster }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "导入失败，请检查名单内容。");
      setResult({ created: body.created, skipped: body.skipped ?? [] }); onImported?.();
    } catch (error) { setMessage(error instanceof Error ? error.message : "导入失败，请稍后重试。"); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="modal-head"><div><span className="modal-icon"><Users size={19}/></span><h2 id="import-title">导入学生名单</h2><p>选择班级并上传学生名单</p></div><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={18}/></button></div>{result ? <div className="import-success"><span><Check size={22}/></span><strong>成功导入 {result.created} 位学生</strong><p>{result.skipped.length ? `以下登录名已存在，已跳过：${result.skipped.join("、")}` : "学生现在可以使用名单中的登录名和初始密码登录。"}</p><button className="button button-dark" onClick={onClose}>完成</button></div> : <><label className="class-picker">导入到<CustomSelect value={classroomId} onChange={setClassroomId} placeholder="选择班级" options={classes.map((item) => ({ value: item.id, label: item.name }))}/></label><label className="upload-box"><input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)}/><span className="upload-icon"><Plus size={19}/></span><strong>{file?.name || "选择名单文件"}</strong><small>支持 CSV 或 .xlsx Excel，列名：登录名、学生姓名</small><span className="upload-browse">浏览文件</span></label><div className="password-note"><ShieldCheck size={16}/><span>学生初始密码统一为 <b>123456</b>，可由家长使用学生账号查看考试说明与成绩。</span></div>{message && <p className="form-error" role="alert">{message}</p>}<div className="modal-foot"><a href="/student-import-template.csv" download>下载名单模板 <ArrowRight size={13}/></a><button className="button button-dark" onClick={importRoster} disabled={!file || !classroomId || busy}>{busy ? "正在导入…" : "校验并导入"} <ArrowRight size={15}/></button></div></>}</section></div>;
}

function ClassesView() {
  type Classroom = { id: string; name: string; grade: string | null; createdAt: string; studentCount: number };
  type Student = { id: string; username: string; displayName: string; joinedAt: string };
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [editingClassId, setEditingClassId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentUsername, setStudentUsername] = useState("");
  const [editingStudentId, setEditingStudentId] = useState("");
  const [openStudentImport, setOpenStudentImport] = useState(false);
  const [openClassImport, setOpenClassImport] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmDialog();
  const selectedClass = classes.find((item) => item.id === selectedClassId);
  const classList = usePagedSearch(classes, (item) => `${item.name} ${item.grade ?? ""}`, 8);
  const studentList = usePagedSearch(students, (item) => `${item.displayName} ${item.username}`, 10);
  async function refreshClasses() {
    const response = await fetch("/api/teacher/classes");
    if (!response.ok) throw new Error("无法读取班级列表。");
    const body = await response.json();
    const nextClasses = body.classrooms ?? [];
    setClasses(nextClasses);
    setSelectedClassId((current) => nextClasses.some((item: Classroom) => item.id === current) ? current : nextClasses[0]?.id ?? "");
  }
  async function refreshStudents(classroomId = selectedClassId) {
    if (!classroomId) { setStudents([]); return; }
    const response = await fetch(`/api/teacher/classes/${classroomId}/students`);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "无法读取学生名单。");
    setStudents(body.students ?? []);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/teacher/classes").then(async (response) => {
      if (!response.ok) throw new Error("无法读取班级列表。");
      return response.json();
    }).then((body) => {
      if (!active) return;
      const nextClasses = body.classrooms ?? [];
      setClasses(nextClasses);
      setSelectedClassId((current) => nextClasses.some((item: Classroom) => item.id === current) ? current : nextClasses[0]?.id ?? "");
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "加载班级失败。"); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!selectedClassId) return;
    let active = true;
    fetch(`/api/teacher/classes/${selectedClassId}/students`).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "无法读取学生名单。");
      return body;
    }).then((body) => { if (active) setStudents(body.students ?? []); }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "读取学生名单失败。"); });
    return () => { active = false; };
  }, [selectedClassId]);

  async function saveClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(editingClassId ? `/api/teacher/classes/${editingClassId}` : "/api/teacher/classes", {
        method: editingClassId ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, grade }),
      });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "保存班级失败。");
      const wasEditing = Boolean(editingClassId);
      setName(""); setGrade(""); setEditingClassId("");
      await refreshClasses(); setNotice(wasEditing ? "班级资料已更新。" : "班级已创建。");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存班级失败，请重试。"); }
    finally { setBusy(false); }
  }
  function editClass(item: Classroom) { setSelectedClassId(item.id); setEditingClassId(item.id); setName(item.name); setGrade(item.grade ?? ""); setError(""); setNotice(""); }
  function resetClassForm() { setEditingClassId(""); setName(""); setGrade(""); setError(""); setNotice(""); }
  async function archiveClass(item: Classroom) {
    if (!await confirmAction(`确定删除“${item.name}”吗？学生作答记录会保留，班级将从当前列表归档。`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/teacher/classes/${item.id}`, { method: "DELETE" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "删除班级失败。");
      if (editingClassId === item.id) resetClassForm();
      setNotice(`班级“${item.name}”已归档。`); await refreshClasses();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "删除班级失败。"); }
    finally { setBusy(false); }
  }
  function editStudent(student: Student) { setEditingStudentId(student.id); setStudentName(student.displayName); setStudentUsername(student.username); setError(""); setNotice(""); }
  function resetStudentForm() { setEditingStudentId(""); setStudentName(""); setStudentUsername(""); }
  async function saveStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedClassId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(editingStudentId ? `/api/teacher/classes/${selectedClassId}/students/${editingStudentId}` : `/api/teacher/classes/${selectedClassId}/students`, {
        method: editingStudentId ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: studentUsername, displayName: studentName }),
      });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "保存学生失败。");
      const wasEditing = Boolean(editingStudentId); resetStudentForm(); await Promise.all([refreshStudents(), refreshClasses()]); setNotice(wasEditing ? "学生资料已更新。" : "学生已添加，初始密码为 123456。");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存学生失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function removeStudent(student: Student) {
    if (!selectedClassId || !await confirmAction(`确定将 ${student.displayName} 移出“${selectedClass?.name}”吗？历史作答会保留。`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/teacher/classes/${selectedClassId}/students/${student.id}`, { method: "DELETE" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "移出学生失败。");
      if (editingStudentId === student.id) resetStudentForm(); await Promise.all([refreshStudents(), refreshClasses()]); setNotice(`${student.displayName} 已从班级移出。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "移出学生失败。"); }
    finally { setBusy(false); }
  }

  return <section className="classes-page">
    <div className="classes-heading"><div><h1>班级与学生</h1><p>管理班级名称和学生名单。</p></div><div className="class-heading-actions"><button className="button button-quiet" onClick={() => setOpenClassImport(true)}><FileCode2 size={15}/> 导入班级</button><button className="button button-dark" onClick={() => { resetStudentForm(); setOpenStudentImport(true); }} disabled={!selectedClassId}><Users size={15}/> 导入学生</button></div></div>
    {error && <p className="library-message class-alert" role="alert">{error}</p>}{notice && <p className="library-message class-notice" role="status">{notice}</p>}
    <div className="class-workspace class-workspace-expanded">
      <div className="class-list-panel"><div className="class-list-head"><h2>班级列表</h2><span>{classes.length} 个班级</span></div>
        <ListSearch value={classList.query} onChange={classList.setQuery} placeholder="搜索班级名称" count={classList.filteredCount}/>
        {classList.pageItems.length ? classList.pageItems.map((item) => <div className={`class-row class-row-managed ${item.id === selectedClassId ? "class-row-selected" : ""}`} key={item.id}>
          <button className="class-row-main" onClick={() => { setStudents([]); setSelectedClassId(item.id); studentList.setQuery(""); resetClassForm(); }}><span className="class-avatar"><Users size={17}/></span><span className="class-row-copy"><strong>{item.name}</strong><small>{item.studentCount} 名学生</small></span></button>
          <div className="class-row-actions"><button className="icon-button" aria-label={`编辑${item.name}`} onClick={() => editClass(item)}><Pencil size={14}/></button><button className="icon-button danger-icon" aria-label={`删除${item.name}`} onClick={() => archiveClass(item)} disabled={busy}><Trash2 size={15}/></button></div>
        </div>) : <div className="class-empty"><Users size={22}/><strong>{classes.length ? "没有匹配的班级" : "还没有班级"}</strong><p>{classes.length ? "试试其他关键词。" : "可以手动创建，也可以导入班级名单。"}</p></div>}
        <ListPagination page={classList.page} pageCount={classList.pageCount} total={classList.filteredCount} pageSize={classList.pageSize} onPageChange={classList.setPage}/>
        <a className="class-template-link" href="/class-import-template.csv" download>下载班级导入模板 <ArrowRight size={13}/></a>
      </div>
      <div className="class-side-stack">
        <form className="class-create-card" onSubmit={saveClass}><div className="admin-form-head"><span>{editingClassId ? <Pencil size={17}/> : <Plus size={17}/>}</span><div><h2>{editingClassId ? "编辑班级" : "创建班级"}</h2><p>{editingClassId ? "修改班级名称。" : "创建班级后即可添加学生。"}</p></div></div><label>班级名称<input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：四年级 2 班" required maxLength={100}/></label><div className="class-form-actions"><button className="button button-dark" disabled={busy}>{busy ? "正在保存…" : editingClassId ? "保存修改" : "创建班级"}</button>{editingClassId && <button type="button" className="button button-quiet" onClick={resetClassForm}>取消</button>}</div></form>
        <div className="class-list-panel roster-panel"><div className="class-list-head"><div><h2>{selectedClass ? `${selectedClass.name} · 学生名单` : "学生名单"}</h2><small>{selectedClass ? `${students.length} 位学生` : "先选择或创建班级"}</small></div>{selectedClass && <button className="button button-quiet" onClick={() => { resetStudentForm(); setStudentName(""); setOpenStudentImport(true); }}><FileCode2 size={14}/> 批量导入</button>}</div>
          {selectedClass && <form className="student-edit-form" onSubmit={saveStudent}><div className="student-form-title"><UserPlus size={15}/>{editingStudentId ? "编辑学生资料" : "添加单个学生"}</div><div className="student-form-fields"><label>学生姓名<input value={studentName} onChange={(event) => setStudentName(event.target.value)} placeholder="例如：李小明" required maxLength={100}/></label><label>登录名<input value={studentUsername} onChange={(event) => setStudentUsername(event.target.value)} placeholder="设置唯一登录名" required maxLength={80}/></label></div><div className="class-form-actions"><button className="button button-dark" disabled={busy}>{busy ? "正在保存…" : editingStudentId ? "保存学生" : "添加学生"}</button>{editingStudentId && <button type="button" className="button button-quiet" onClick={resetStudentForm}>取消</button>}<small>新账号初始密码：123456</small></div></form>}
          {selectedClass && <ListSearch value={studentList.query} onChange={studentList.setQuery} placeholder="搜索学生姓名或登录名" count={studentList.filteredCount}/>}
          {selectedClass && (studentList.pageItems.length ? <div className="student-roster">{studentList.pageItems.map((student) => <div className="student-roster-row" key={student.id}><span className="student-avatar mint">{student.displayName.slice(0, 1)}</span><div className="student-roster-copy"><strong>{student.displayName}</strong><small>登录名：{student.username}</small></div><button className="icon-button" aria-label={`编辑${student.displayName}`} onClick={() => editStudent(student)}><Pencil size={14}/></button><button className="icon-button danger-icon" aria-label={`移出${student.displayName}`} onClick={() => removeStudent(student)} disabled={busy}><Trash2 size={15}/></button></div>)}</div> : <div className="roster-empty"><Users size={19}/><span>{students.length ? "没有匹配的学生。" : "这个班级还没有学生，添加或导入名单即可。"}</span></div>)}
          {selectedClass && <ListPagination page={studentList.page} pageCount={studentList.pageCount} total={studentList.filteredCount} pageSize={studentList.pageSize} onPageChange={studentList.setPage}/>}
        </div>
      </div>
    </div>
    {openStudentImport && <ImportDialog initialClassId={selectedClassId} onClose={() => setOpenStudentImport(false)} onImported={() => { refreshStudents().catch(() => undefined); refreshClasses().catch(() => undefined); }}/ >}
    {openClassImport && <ClassImportDialog onClose={() => setOpenClassImport(false)} onImported={refreshClasses}/>}
    {confirmDialog}
  </section>;
}

function ClassImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  async function importClasses() {
    if (!file) return;
    setBusy(true); setMessage("");
    try {
      const rows = await readImportRows(file);
      if (!rows.length || !("班级名称" in rows[0] || "班级" in rows[0] || "name" in rows[0])) {
        throw new Error("无法识别表头，请确认第一行包含“班级名称”，或重新下载模板。");
      }
      const classrooms = rows.map((row) => ({ name: String(row["班级名称"] ?? row["班级"] ?? row.name ?? "").trim(), grade: String(row["年级"] ?? row.grade ?? "").trim() })).filter((item) => item.name);
      const response = await fetch("/api/teacher/classes/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classrooms }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "导入失败，请检查班级名单。");
      setResult({ created: body.created, skipped: body.skipped }); await onImported();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "导入班级失败，请稍后重试。"); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="class-import-title"><div className="modal-head"><div><span className="modal-icon"><FileCode2 size={19}/></span><h2 id="class-import-title">导入班级</h2><p>按模板批量创建班级，可以包含年级列。</p></div><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={18}/></button></div>{result ? <div className="import-success"><span><Check size={22}/></span><strong>已创建 {result.created} 个班级</strong><p>{result.skipped ? `${result.skipped} 条重复班级已跳过。` : "班级名单已添加，可以继续导入学生。"}</p><button className="button button-dark" onClick={onClose}>完成</button></div> : <><label className="upload-box"><input type="file" accept=".csv,.xlsx" onChange={(event) => setFile(event.target.files?.[0] ?? null)}/><span className="upload-icon"><Plus size={19}/></span><strong>{file?.name || "选择班级文件"}</strong><small>支持 CSV 或 .xlsx Excel，列名：班级名称、年级（选填）</small><span className="upload-browse">浏览文件</span></label>{message && <p className="form-error" role="alert">{message}</p>}<div className="modal-foot"><a href="/class-import-template.csv" download>下载导入模板 <ArrowRight size={13}/></a><button className="button button-dark" onClick={importClasses} disabled={!file || busy}>{busy ? "正在导入…" : "校验并导入"}<ArrowRight size={15}/></button></div></>}</section></div>;
}

function SkillPicker({ skills, value, onChange }: { skills: { id: string; name: string; version: number }[]; value: string; onChange: (id: string) => void }) {
  return <CustomSelect value={value} onChange={onChange} placeholder="请选择 Skill" options={skills.map((skill) => ({ value: skill.id, label: skill.name, detail: `教学 Skill · v${skill.version}` }))}/>;
}

function ExerciseLibrary() {
  type Skill = { id: string; name: string; prompt: string; version: number };
  type ExerciseRow = { id: string; batchId: string; batchTitle: string; title: string; questionType: string; difficulty: string; status: string; createdAt: string; statement: string };
  type ClassRow = { id: string; name: string };
  type PracticeShare = { classroomId: string; batchId: string; exerciseCount: number; sharePath: string };
  const [skills, setSkills] = useState<Skill[]>([]);
  const [exercises, setExercises] = useState<ExerciseRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [practiceShares, setPracticeShares] = useState<PracticeShare[]>([]);
  const [selectedSkill, setSelectedSkill] = useState("");
  const [teacherPrompt, setTeacherPrompt] = useState("");
  const [skillName, setSkillName] = useState("");
  const [skillPrompt, setSkillPrompt] = useState("");
  const [creatingSkill, setCreatingSkill] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [clarification, setClarification] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [assigningBatch, setAssigningBatch] = useState<string | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [batchTitleDraft, setBatchTitleDraft] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [expandedBatches, setExpandedBatches] = useState<Set<string>>(new Set());
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmDialog();
  const batches = useMemo(() => {
    const groups = new Map<string, ExerciseRow[]>();
    for (const exercise of exercises) groups.set(exercise.batchId, [...(groups.get(exercise.batchId) ?? []), exercise]);
    return [...groups.entries()].map(([id, questions]) => ({ id, questions, createdAt: questions[0]?.createdAt })).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  }, [exercises]);
  const batchList = usePagedSearch(batches, (batch) => `${batch.questions[0]?.batchTitle ?? ""} ${batch.questions.map((question) => `${question.title} ${question.statement}`).join(" ")}`, 6);
  const skillList = usePagedSearch(skills, (skill) => `${skill.name} ${skill.prompt}`, 6);
  async function refresh(): Promise<boolean> {
    const paths = ["/api/teacher/skills", "/api/teacher/exercises", "/api/teacher/classes", "/api/teacher/assignments"];
    const results = await Promise.allSettled(paths.map(async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`刷新数据失败（HTTP ${response.status}）`);
      return response.json();
    }));
    const [skillResult, exerciseResult, classResult, shareResult] = results;
    if (skillResult.status === "fulfilled") { const body = skillResult.value; setSkills(body.skills ?? []); setSelectedSkill((current) => current || body.skills?.[0]?.id || ""); }
    if (exerciseResult.status === "fulfilled") { const body = exerciseResult.value; setExercises(body.exercises ?? []); }
    if (classResult.status === "fulfilled") { const body = classResult.value; setClasses(body.classrooms ?? []); setSelectedClass((current) => current || body.classrooms?.[0]?.id || ""); }
    if (shareResult.status === "fulfilled") { const body = shareResult.value; setPracticeShares(body.shares ?? []); }
    return results.every((result) => result.status === "fulfilled");
  }
  useEffect(() => { let active = true; Promise.all([fetch("/api/teacher/skills"), fetch("/api/teacher/exercises"), fetch("/api/teacher/classes"), fetch("/api/teacher/assignments")]).then(async ([skillResponse, exerciseResponse, classResponse, shareResponse]) => ({ skills: skillResponse.ok ? (await skillResponse.json()).skills : [], exercises: exerciseResponse.ok ? (await exerciseResponse.json()).exercises : [], classes: classResponse.ok ? (await classResponse.json()).classrooms : [], shares: shareResponse.ok ? (await shareResponse.json()).shares : [] })).then((body) => { if (!active) return; setSkills(body.skills ?? []); setSelectedSkill(body.skills?.[0]?.id ?? ""); setExercises(body.exercises ?? []); setClasses(body.classes ?? []); setSelectedClass(body.classes?.[0]?.id ?? ""); setPracticeShares(body.shares ?? []); }).catch(() => undefined); return () => { active = false; }; }, []);
  function editSkill(skill: Skill) { setEditingSkillId(skill.id); setSkillName(skill.name); setSkillPrompt(skill.prompt); setMessage(""); }
  function newSkill() { setEditingSkillId(null); setSkillName(""); setSkillPrompt(""); setMessage(""); }
  async function saveSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/skills", { method: editingSkillId ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: editingSkillId, name: skillName, prompt: skillPrompt }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "保存 Skill 失败。");
      const savedSkill = body.skill as Skill;
      setSkills((current) => [savedSkill, ...current.filter((item) => item.id !== savedSkill.id)]);
      setSelectedSkill(savedSkill.id);
      setEditingSkillId(savedSkill.id);
      setSkillName(savedSkill.name);
      setSkillPrompt(savedSkill.prompt);
      setMessage(editingSkillId ? `Skill 已更新至 v${savedSkill.version}，下次生成练习将使用新内容。` : "Skill 已创建，可以开始生成练习。");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "保存 Skill 失败。"); }
    finally { setBusy(false); }
  }
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setClarification([]);
    try {
      const response = await fetch("/api/teacher/exercises/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ skillId: selectedSkill, prompt: teacherPrompt }) });
      const body = await response.json();
      if (response.status === 422 && body.needsClarification) { setClarification(body.missing ?? []); setMessage(body.message ?? "请补充题目要求。"); return; }
      if (!response.ok) throw new Error(body.error ?? "生成失败。");
      const successMessage = `已生成 ${body.generated} 道练习，已收进同一批次。展开批次可查看、删除单题或统一布置。`;
      setMessage(successMessage); setTeacherPrompt("");
      if (body.batchId) setExpandedBatches((current) => new Set(current).add(body.batchId));
      const refreshed = await refresh();
      if (!refreshed) setMessage(`${successMessage}部分列表暂未刷新，请稍后重新打开题库。`);
    } catch (cause) { setMessage(cause instanceof TypeError ? "网络连接中断，请先查看“我的题目”是否已生成，再决定是否重试。" : cause instanceof Error ? cause.message : "生成失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function deleteQuestion(exercise: ExerciseRow) {
    if (!await confirmAction(`删除“${exercise.title}”？它会从题库中移除，已经开始的答题记录会保留。`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/exercises", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: exercise.id }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "删除题目失败。");
      setExercises((current) => current.filter((row) => row.id !== exercise.id)); await refresh(); setMessage("题目已从题库移除，已有作答记录仍会保留。");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "删除题目失败。"); }
    finally { setBusy(false); }
  }
  async function deleteBatch(batch: { id: string; questions: ExerciseRow[] }) {
    if (!await confirmAction(`删除这个批次的 ${batch.questions.length} 道练习吗？题库和学生待做列表将不再显示，历史作答与已创建考试仍会保留。`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/exercises", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId: batch.id }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "删除练习批次失败。");
      setExercises((current) => current.filter((row) => row.batchId !== batch.id));
      setExpandedBatches((current) => { const next = new Set(current); next.delete(batch.id); return next; });
      await refresh();
      setMessage(`已删除这个批次的 ${body.count} 道练习，历史作答与已创建考试保留。`);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "删除练习批次失败。"); }
    finally { setBusy(false); }
  }
  async function renameBatch(batchId: string) {
    const title = batchTitleDraft.trim();
    if (!title) { setMessage("请输入练习名称。"); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/exercises", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId, batchTitle: title }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "修改练习名称失败。");
      setExercises((current) => current.map((row) => row.batchId === batchId ? { ...row, batchTitle: title } : row));
      setEditingBatchId(null); setMessage(`练习名称已改为「${title}」。`);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "修改练习名称失败。"); }
    finally { setBusy(false); }
  }
  async function assignBatch(batch: { id: string; questions: ExerciseRow[] }) {
    if (!selectedClass) { setMessage("请先选择要布置的班级。"); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/assignments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classroomId: selectedClass, exerciseIds: batch.questions.map((question) => question.id) }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "布置练习批次失败。");
      const className = classes.find((item) => item.id === selectedClass)?.name ?? "所选班级";
      const successMessage = body.assigned ? `已将 ${body.assigned} 道练习统一布置到「${className}」，学生练习链接已生成。` : `这一批练习已布置到「${className}」，可以复制已有练习链接。`;
      setMessage(successMessage);
      setAssigningBatch(null);
      if (body.sharePath) setPracticeShares((current) => [...current.filter((share) => share.sharePath !== body.sharePath), { classroomId: selectedClass, batchId: batch.id, exerciseCount: batch.questions.length, sharePath: body.sharePath }]);
      const refreshed = await refresh();
      if (!refreshed) setMessage(`${successMessage}部分列表暂未刷新，练习链接仍可在此复制。`);
    } catch (cause) { setMessage(cause instanceof TypeError ? "网络连接中断，请先查看该批次是否已有学生练习链接，再决定是否重试。" : cause instanceof Error ? cause.message : "布置练习批次失败。"); }
    finally { setBusy(false); }
  }
  async function copyPracticeLink(path: string) {
    try { await navigator.clipboard.writeText(`${window.location.origin}${path}`); setMessage("练习链接已复制。学生登录所属班级账号后，可答完整批练习。"); }
    catch { setMessage(`复制失败，请手动复制链接：${window.location.origin}${path}`); }
  }
  function toggleBatch(id: string) { setExpandedBatches((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  return <section className="library-page">
    <div className="library-heading">
      <div><h1>练习题库</h1><p>按生成批次整理题目，确认后一次布置给整个班级。</p></div>
      <button type="button" className="button button-quiet" onClick={() => setCreatingSkill((value) => !value)}>
        <Sparkles size={15}/>{creatingSkill ? "返回题库" : "管理 Skill"}
      </button>
    </div>
    {creatingSkill ? <div className="skill-management">
      <div className="skill-library">
        <div className="skill-library-head">
          <div><h2>我的教学 Skill</h2><p>选择已有 Skill 查看并修改内容。</p></div>
          <button type="button" className="button button-quiet" onClick={newSkill}><Plus size={15}/>新建 Skill</button>
        </div>
        <ListSearch value={skillList.query} onChange={skillList.setQuery} placeholder="搜索 Skill 名称或内容" count={skillList.filteredCount}/>
        {skillList.pageItems.length ? <div className="skill-library-list">
          {skillList.pageItems.map((skill) => <button type="button" key={skill.id} className={"skill-library-item" + (editingSkillId === skill.id ? " active" : "")} onClick={() => editSkill(skill)}>
            <span className="skill-library-icon"><Sparkles size={17}/></span>
            <span className="skill-library-copy"><strong>{skill.name}</strong><small>v{skill.version} · {skill.prompt}</small></span>
            <span className="skill-edit-action">编辑 <ArrowRight size={13}/></span>
          </button>)}
        </div> : <div className="class-empty"><Sparkles size={20}/><strong>{skills.length ? "没有匹配的 Skill" : "还没有 Skill"}</strong><p>{skills.length ? "试试其他关键词。" : "点击新建 Skill 开始编写教学要求。"}</p></div>}
        <ListPagination page={skillList.page} pageCount={skillList.pageCount} total={skillList.filteredCount} pageSize={skillList.pageSize} onPageChange={skillList.setPage}/>
      </div>
      <form className="skill-form" onSubmit={saveSkill}>
        <div className="admin-form-head"><span><Sparkles size={17}/></span><div><h2>{editingSkillId ? "编辑教学 Skill" : "创建教学 Skill"}</h2><p>{editingSkillId ? "修改后版本号会增加，后续生成题目使用新内容。" : "写下讲解方式、出题偏好和关注的知识点。"}</p></div></div>
        <label>Skill 名称<input value={skillName} onChange={(event) => setSkillName(event.target.value)} placeholder="例如：循序渐进的 Python 入门" required maxLength={100}/></label>
        <label>Skill 提示词<textarea value={skillPrompt} onChange={(event) => setSkillPrompt(event.target.value)} placeholder="描述你的教学风格、学生年龄、知识边界，以及题目需要遵守的教学原则。" required minLength={20} maxLength={10000} rows={9}/></label>
        {message && <p className="library-message" role="status">{message}</p>}
        <div className="skill-form-actions">
          <button className="button button-dark" disabled={busy || !skillName.trim() || skillPrompt.trim().length < 20}>{busy ? "正在保存…" : editingSkillId ? "保存修改" : "创建 Skill"}</button>
          {editingSkillId && <button type="button" className="button button-quiet" onClick={newSkill}>取消编辑</button>}
        </div>
      </form>
    </div> : <><form className="generate-card" onSubmit={generate}><div className="generate-title"><span><Sparkles size={17}/></span><div><h2>AI 生成练习</h2><p>只生成 Python 编程题；请写清数量、难度和内容范围。</p></div></div><label>选择 Skill<SkillPicker skills={skills} value={selectedSkill} onChange={setSelectedSkill}/></label><label>告诉 AI 你要出的题<textarea value={teacherPrompt} onChange={(event) => setTeacherPrompt(event.target.value)} placeholder="例如：出 3 道基础题，围绕列表遍历与偶数筛选，适合刚学完 for 循环的五年级学生。" required rows={3} maxLength={8000}/></label>{clarification.length > 0 && <div className="clarification-box"><strong>提示词还缺少这些信息</strong><span>{clarification.join("、")}</span><small>补充后再生成，避免 AI 替你猜题目要求。</small></div>}{message && <p className="library-message" role="status">{message}</p>}<button className="button button-dark" disabled={busy || !selectedSkill}>{busy ? "正在生成…" : "生成练习"}<ArrowRight size={14}/></button>{skills.length === 0 && <small className="inline-help">先创建一个 Skill，再生成题目。</small>}</form><div className="exercise-list-card"><div className="exercise-list-head"><div><h2>我的题目</h2><p>{batches.length} 个批次，共 {exercises.length} 道练习</p></div><label className="batch-class-picker"><span>布置到班级</span><CustomSelect value={selectedClass} onChange={setSelectedClass} placeholder="选择班级" options={classes.map((item) => ({ value: item.id, label: item.name }))}/></label></div><ListSearch value={batchList.query} onChange={batchList.setQuery} placeholder="搜索练习题目或内容" count={batchList.filteredCount}/>{batchList.pageItems.length ? <div className="exercise-batches">{batchList.pageItems.map((batch) => { const expanded = expandedBatches.has(batch.id); const date = batch.createdAt ? new Date(batch.createdAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "历史批次"; return <section className="exercise-batch" key={batch.id}><header className="exercise-batch-head"><button className="batch-expand" aria-expanded={expanded} onClick={() => toggleBatch(batch.id)}><span className="batch-mark"><Layers3 size={17}/></span><span className="batch-heading-copy"><strong>{batch.questions[0]?.batchTitle || `${batch.questions[0]?.title ?? "Python"}等${batch.questions.length}题`}</strong><small>{date} · {batch.questions.length} 道题</small></span><span className="batch-count">{expanded ? "收起题目" : "查看全部"}<ChevronDown size={15}/></span></button><button type="button" className="button button-quiet batch-rename" onClick={() => { setEditingBatchId(batch.id); setBatchTitleDraft(batch.questions[0]?.batchTitle || `${batch.questions[0]?.title ?? "Python"}等${batch.questions.length}题`); }} disabled={busy}><Pencil size={14}/> 改名</button><button className="button button-quiet batch-remove" onClick={() => deleteBatch(batch)} disabled={busy} title="删除整批练习"><Trash2 size={14}/> 删除批次</button><button className="button button-dark batch-assign" onClick={() => setAssigningBatch(assigningBatch === batch.id ? null : batch.id)} disabled={!selectedClass || busy}><Users size={14}/>{assigningBatch === batch.id ? "取消" : "布置整批"}</button></header>{editingBatchId === batch.id && <div className="batch-rename-form"><label>练习名称<input value={batchTitleDraft} onChange={(event) => setBatchTitleDraft(event.target.value)} maxLength={80} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); renameBatch(batch.id); } }}/></label><button type="button" className="button button-dark" onClick={() => renameBatch(batch.id)} disabled={busy || !batchTitleDraft.trim()}>保存名称</button><button type="button" className="button button-quiet" onClick={() => setEditingBatchId(null)}>取消</button></div>}{practiceShares.filter((share) => share.classroomId === selectedClass && share.batchId === batch.id).map((share) => <div className="batch-share-link" key={share.sharePath}><span><Link2 size={14}/><strong>学生练习链接</strong><code>{share.sharePath}</code><small>{share.exerciseCount} 道题 · 登录后作答</small></span><button type="button" className="button button-quiet" onClick={() => copyPracticeLink(share.sharePath)}>复制链接</button></div>)}{assigningBatch === batch.id && <div className="batch-assign-confirm"><span>将 {batch.questions.length} 道练习布置到 <strong>{classes.find((item) => item.id === selectedClass)?.name ?? "所选班级"}</strong></span><button className="button button-dark" onClick={() => assignBatch(batch)} disabled={busy}>{busy ? "正在布置…" : "确认布置"}</button></div>}{expanded && <div className="batch-question-list">{batch.questions.map((exercise, index) => <article className="batch-question" key={exercise.id}><span className="batch-question-index">{String(index + 1).padStart(2, "0")}</span><div className="batch-question-copy"><strong>{exercise.title}</strong><p>{exercise.statement}</p><small>{exercise.questionType} <i>·</i> {exercise.difficulty}</small></div><button className="icon-button batch-delete" aria-label={`删除${exercise.title}`} title="删除此题" onClick={() => deleteQuestion(exercise)} disabled={busy}><Trash2 size={15}/></button></article>)}</div>}</section>; })}</div> : <div className="class-empty"><Code2 size={22}/><strong>{batches.length ? "没有匹配的练习" : "还没有练习批次"}</strong><p>{batches.length ? "试试其他关键词。" : "生成练习后，所有题目会收在同一批次中，可展开查看或统一布置。"}</p></div>}<ListPagination page={batchList.page} pageCount={batchList.pageCount} total={batchList.filteredCount} pageSize={batchList.pageSize} onPageChange={batchList.setPage}/></div></>}{confirmDialog}</section>;
}

function ModelSettings() {
  const [provider, setProvider] = useState("deepseek");
  const [model, setModel] = useState("deepseek-chat");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [testStatus, setTestStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    fetch("/api/teacher/model-config").then(async (response) => {
      if (!response.ok) return;
      const body = await response.json(); const config = body.configs?.[0];
      if (config) { setProvider(config.provider); setModel(config.model); setBaseUrl(config.provider === "custom" ? config.baseUrl ?? "" : ""); setSaved(true); }
    }).catch(() => undefined);
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/model-config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, model, apiKey, ...(provider === "custom" ? { baseUrl } : {}) }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "保存失败。");
      setSaved(true); setApiKey(""); setMessage("配置已加密保存。提交新答案时会使用此模型进行 AI 初判。");
      window.dispatchEvent(new Event("teacher-model-config-updated"));
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "保存失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function testConnection() {
    setTesting(true); setTestStatus(null);
    try {
      const response = await fetch("/api/teacher/model-config/test", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "模型连接测试失败。");
      setTestStatus({ ok: true, text: `${body.provider} · ${body.model} 连接成功，响应 ${body.elapsedMs} ms` });
    } catch (cause) { setTestStatus({ ok: false, text: cause instanceof Error ? cause.message : "模型连接测试失败。" }); }
    finally { setTesting(false); }
  }
  return <section className="settings-page"><div className="settings-heading"><span className="settings-icon"><Settings2 size={22}/></span><div><h1>模型设置</h1><p>连接你自己的大模型服务。密钥只在服务端加密保存。</p></div></div><form className="model-form" onSubmit={save}><div className="model-form-title"><h2>教师模型连接</h2><span className={saved ? "connection-status connected" : "connection-status"}><i/>{saved ? "已保存" : "尚未配置"}</span></div><label>模型服务商<CustomSelect value={provider} onChange={(value) => { setProvider(value); setModel(value === "deepseek" ? "deepseek-chat" : value === "openai" ? "gpt-4o-mini" : ""); }} options={[{ value: "deepseek", label: "DeepSeek" }, { value: "openai", label: "OpenAI" }, { value: "custom", label: "自定义 OpenAI 兼容服务" }]}/></label>{provider === "custom" && <label>服务地址<input type="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://api.example.com/v1" required/></label>}<label>模型名称<input value={model} onChange={(event) => setModel(event.target.value)} placeholder="例如：deepseek-chat" required maxLength={120}/></label><label>API 密钥<input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={saved ? "已保存密钥；输入新密钥可替换" : "粘贴你的 API 密钥"} required={!saved} autoComplete="new-password"/></label><div className="model-security"><ShieldCheck size={16}/><p>密钥使用 AES-256-GCM 加密后存入数据库，不会返回到浏览器。自定义服务域名需由平台管理员加入允许列表。</p></div>{message && <p className="library-message" role="status">{message}</p>}{testStatus && <p className={`model-test-status ${testStatus.ok ? "success" : "failure"}`} role="status">{testStatus.text}</p>}<div className="model-actions"><button className="button button-dark" disabled={busy}>{busy ? "正在保存…" : "保存模型配置"}</button><button type="button" className="button button-quiet" onClick={testConnection} disabled={testing || !saved}>{testing ? "正在测试…" : "测试连接"}</button></div><small className="model-test-note">测试只发送一条简短连通性请求，不会生成或保存练习。</small></form></section>;
}

function ExamsView() {
  type ClassRow = { id: string; name: string };
  type ExerciseRow = { id: string; batchId: string; batchTitle: string; title: string; questionType: string; statement: string; difficulty: string; status: string; createdAt: string };
  type ExamRow = { id: string; title: string; shareCode: string; parentShareCode: string; state: string; durationMinutes: number; startsAt: string | null; endsAt: string | null };
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [exercises, setExercises] = useState<ExerciseRow[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [classroomId, setClassroomId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [minutes, setMinutes] = useState("60");
  const [endsAt, setEndsAt] = useState("");
  const [selectedExercises, setSelectedExercises] = useState<string[]>([]);
  const [expandedBatches, setExpandedBatches] = useState<string[]>([]);
  const [shareUrl, setShareUrl] = useState("");
  const [parentShareUrl, setParentShareUrl] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm: confirmExamDelete, dialog: examConfirmDialog } = useConfirmDialog();
  const exerciseBatches = useMemo(() => {
    const grouped = new Map<string, ExerciseRow[]>();
    for (const exercise of exercises) {
      const rows = grouped.get(exercise.batchId) ?? [];
      rows.push(exercise);
      grouped.set(exercise.batchId, rows);
    }
    return [...grouped.entries()].map(([id, rows]) => ({ id, rows, createdAt: rows[0]?.createdAt })).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [exercises]);
  const pickerList = usePagedSearch(exerciseBatches, (batch) => batch.rows.map((row) => `${row.title} ${row.statement}`).join(" "), 5);
  const examList = usePagedSearch(exams, (exam) => `${exam.title} ${exam.state}`, 8);
  function toggleBatch(batch: { id: string; rows: ExerciseRow[] }) {
    const ids = batch.rows.map((row) => row.id);
    const allSelected = ids.every((id) => selectedExercises.includes(id));
    setSelectedExercises((current) => allSelected ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]);
  }
  async function refresh() {
    const [classResponse, exerciseResponse, examResponse] = await Promise.all([fetch("/api/teacher/classes"), fetch("/api/teacher/exercises"), fetch("/api/teacher/exams")]);
    if (classResponse.ok) { const body = await classResponse.json(); setClasses(body.classrooms ?? []); setClassroomId((current) => current || body.classrooms?.[0]?.id || ""); }
    if (exerciseResponse.ok) { const body = await exerciseResponse.json(); setExercises((body.exercises ?? []).filter((row: ExerciseRow) => row.status !== "archived")); }
    if (examResponse.ok) { const body = await examResponse.json(); setExams(body.exams ?? []); }
  }
  useEffect(() => { let active = true; Promise.all([fetch("/api/teacher/classes"), fetch("/api/teacher/exercises"), fetch("/api/teacher/exams")]).then(async ([classResponse, exerciseResponse, examResponse]) => ({ classes: classResponse.ok ? (await classResponse.json()).classrooms : [], exercises: exerciseResponse.ok ? (await exerciseResponse.json()).exercises : [], exams: examResponse.ok ? (await examResponse.json()).exams : [] })).then((body) => { if (!active) return; setClasses(body.classes ?? []); setClassroomId(body.classes?.[0]?.id ?? ""); setExercises((body.exercises ?? []).filter((row: ExerciseRow) => row.status !== "archived")); setExams(body.exams ?? []); }).catch(() => undefined); return () => { active = false; }; }, []);
  async function createExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!endsAt) { setMessage("请选择考试截止日期和时间。"); return; } setBusy(true); setMessage(""); setShareUrl(""); setParentShareUrl("");
    try {
      const response = await fetch("/api/teacher/exams", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classroomId, title, description, durationMinutes: Number(minutes), exerciseIds: selectedExercises, endsAt: beijingDateTimeToIso(endsAt) }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "创建考试失败。");
      setShareUrl(`${window.location.origin}${body.sharePath}`); setParentShareUrl(`${window.location.origin}${body.parentSharePath}`); setMessage("考试已创建。学生使用答题链接；家长使用只读链接，在考试结束后查看说明与成绩。"); setTitle(""); setDescription(""); setSelectedExercises([]); await refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "创建考试失败。"); }
    finally { setBusy(false); }
  }
  async function deleteExam(exam: ExamRow) {
    if (!await confirmExamDelete(`删除考试“${exam.title}”吗？学生和家长链接将失效，已有答卷会保留供后续审计。`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/teacher/exams", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: exam.id }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "删除考试失败。");
      setExams((current) => current.filter((item) => item.id !== exam.id));
      if (shareUrl.endsWith(`/exam/${exam.shareCode}`)) { setShareUrl(""); setParentShareUrl(""); }
      setMessage(`考试“${exam.title}”已删除，分享链接已失效。`);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "删除考试失败。"); }
    finally { setBusy(false); }
  }
  return <section className="exam-manager"><div className="library-heading"><div><h1>考试管理</h1><p>组卷并分享给学生；家长使用只读链接，在考试结束后查看说明和成绩。</p></div></div><div className="exam-create-card"><div className="generate-title"><span><FileCode2 size={17}/></span><div><h2>创建限时考试</h2><p>可从所有未归档练习中组卷，创建后会固定保存题目内容。</p></div></div><form onSubmit={createExam}><label>考试标题<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：Python 列表与循环单元测验" required maxLength={180}/></label><label>考试说明<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="写给学生和家长的考试说明" rows={2} maxLength={4000}/></label><div className="exam-form-row"><label>班级<CustomSelect value={classroomId} onChange={setClassroomId} placeholder="选择班级" options={classes.map((item) => ({ value: item.id, label: item.name }))}/></label><label>答题时长（分钟）<input type="number" min={1} max={300} value={minutes} onChange={(event) => setMinutes(event.target.value)} required/></label><label>最晚结束时间（北京时间）<CustomDateTimePicker value={endsAt} onChange={setEndsAt}/></label></div><fieldset className="exam-question-picker"><legend>组卷题目</legend>{exercises.length ? <div className="exam-batches-picker"><div className="exam-picker-toolbar"><span>按练习批次浏览，可把整批题目加入考试，也可展开后逐题选择。</span><b>已选 {selectedExercises.length} 题</b></div><ListSearch value={pickerList.query} onChange={pickerList.setQuery} placeholder="搜索组卷题目" count={pickerList.filteredCount}/>{pickerList.pageItems.map((batch, index) => { const selectedCount = batch.rows.filter((row) => selectedExercises.includes(row.id)).length; const allSelected = selectedCount === batch.rows.length; const expanded = expandedBatches.includes(batch.id); return <article className={`exam-batch-card ${allSelected ? "all-selected" : selectedCount ? "part-selected" : ""}`} key={batch.id}><div className="exam-batch-head"><button type="button" className="exam-batch-expander" aria-expanded={expanded} onClick={() => setExpandedBatches((current) => expanded ? current.filter((id) => id !== batch.id) : [...current, batch.id])}><span className="exam-batch-chevron"><ChevronDown size={15}/></span><span className="exam-batch-title"><strong>{batch.rows[0]?.batchTitle || `练习批次 ${exerciseBatches.length - index}`}</strong><small>{new Date(batch.createdAt).toLocaleDateString("zh-CN")} · {batch.rows.length} 道题 · 已选 {selectedCount}</small></span></button><button type="button" className={`exam-batch-select ${allSelected ? "selected" : ""}`} aria-pressed={allSelected} onClick={() => toggleBatch(batch)}><span className="exam-checkmark">{allSelected && <Check size={13}/>}</span>{allSelected ? "取消整批" : "整批加入"}</button></div>{expanded && <div className="exam-batch-questions">{batch.rows.map((exercise, questionIndex) => { const checked = selectedExercises.includes(exercise.id); return <button type="button" role="checkbox" aria-checked={checked} className={`exam-batch-question ${checked ? "selected" : ""}`} key={exercise.id} onClick={() => setSelectedExercises((current) => checked ? current.filter((id) => id !== exercise.id) : [...current, exercise.id])}><span className="exam-checkmark">{checked && <Check size={13}/>}</span><span className="exam-question-number">{String(questionIndex + 1).padStart(2, "0")}</span><span className="exam-question-text"><strong>{exercise.title}</strong><small>{exercise.statement}</small></span><span className="exam-question-tags"><i>{exercise.questionType === "code" ? "编程题" : exercise.questionType === "multiple_choice" ? "选择题" : exercise.questionType === "fill_blank" ? "填空题" : "简答题"}</i><i>{exercise.difficulty}</i></span></button>; })}</div>}</article>; })}<ListPagination page={pickerList.page} pageCount={pickerList.pageCount} total={pickerList.filteredCount} pageSize={pickerList.pageSize} onPageChange={pickerList.setPage}/></div> : <p>先在练习题库生成练习题。</p>}</fieldset>{message && <p className="library-message">{message}</p>}{shareUrl && <><div className="share-link-box"><b>学生答题链接</b><span>{shareUrl}</span><button className="button button-quiet" type="button" onClick={() => navigator.clipboard.writeText(shareUrl)}>复制</button></div><div className="share-link-box parent-share"><b>家长只读链接</b><span>{parentShareUrl}</span><button className="button button-quiet" type="button" onClick={() => navigator.clipboard.writeText(parentShareUrl)}>复制</button></div></>}<button className="button button-dark" disabled={busy || !classroomId || selectedExercises.length === 0}>{busy ? "正在创建…" : `创建考试并生成链接${selectedExercises.length ? `（${selectedExercises.length}题）` : ""}`}<ArrowRight size={14}/></button></form></div><div className="exam-list-card"><div className="exercise-list-head"><div><h2>已创建的考试</h2><p>{exams.length} 场考试</p></div></div><ListSearch value={examList.query} onChange={examList.setQuery} placeholder="搜索考试标题" count={examList.filteredCount}/>{examList.pageItems.length ? examList.pageItems.map((exam) => <article className="exam-row" key={exam.id}><span className="exercise-type"><FileCode2 size={16}/></span><div className="exercise-info"><strong>{exam.title}</strong><small>{exam.durationMinutes} 分钟 <i>·</i> 截止 {formatBeijingDateTime(exam.endsAt)} <i>·</i> {exam.endsAt && new Date(exam.endsAt) <= new Date() ? "已结束" : exam.startsAt && new Date(exam.startsAt) > new Date() ? "尚未开始" : "进行中"}</small></div><Link className="button button-quiet" href={`/exam/${exam.shareCode}`}>学生链接</Link><Link className="button button-quiet" href={`/parent/exams/${exam.parentShareCode}`}>家长链接</Link><button type="button" className="button button-quiet exam-delete" onClick={() => deleteExam(exam)} disabled={busy} aria-label={`删除考试${exam.title}`}><Trash2 size={14}/> 删除</button></article>) : <div className="class-empty"><FileCode2 size={22}/><strong>{exams.length ? "没有匹配的考试" : "还没有考试"}</strong><p>{exams.length ? "试试其他关键词。" : "创建考试后，分享链接会显示在这里。"}</p></div>}<ListPagination page={examList.page} pageCount={examList.pageCount} total={examList.filteredCount} pageSize={examList.pageSize} onPageChange={examList.setPage}/></div>{examConfirmDialog}</section>;
}

function EmptySection({ view }: { view: Exclude<View, "overview" | "practice"> }) {
  const data = {
    classes: { title: "我的班级", copy: "管理班级名单、学生练习与学习进度。", action: "创建班级", icon: Users },
    reviews: { title: "作答批改", copy: "查看学生提交的答案并提供反馈。", action: "开始批改", icon: MessageSquareText },
    exams: { title: "考试管理", copy: "创建限时考试，分享给学生，结束后开放成绩查看。", action: "创建考试", icon: FileCode2 },
    insights: { title: "学习分析", copy: "按班级和学生查看练习表现、掌握情况与变化趋势。", action: "选择班级", icon: Activity },
    settings: { title: "模型设置", copy: "管理教师自己的大模型服务配置。", action: "配置模型", icon: Settings2 },
  }[view];
  const Icon = data.icon;
  return <section className="empty-state"><span className="empty-icon"><Icon size={24}/></span><h1>{data.title}</h1><p>{data.copy}</p><button className="button button-dark"><Plus size={16}/>{data.action}</button><small>连接 Neon 数据库后，这里会展示你的真实班级数据。</small></section>;
}

export default function TeacherDashboard({ displayName = "林老师", demoMode = false }: { displayName?: string; demoMode?: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<View>("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [adminModelFallback, setAdminModelFallback] = useState<{ provider?: string; model?: string; expiresAt: string | null; expired: boolean } | null>(null);
  const activeLabel = useMemo(() => navItems.find((item) => item.id === view)?.label ?? "工作台", [view]);
  useEffect(() => {
    if (demoMode) return;
    const controller = new AbortController();
    const loadModelStatus = () => fetch("/api/teacher/model-config", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const body = await response.json();
      setAdminModelFallback(body.adminFallbackExpired
        ? { expiresAt: body.fallbackExpiresAt, expired: true }
        : body.usingAdminFallback
          ? { ...body.effectiveModel, expiresAt: body.fallbackExpiresAt, expired: false }
          : null);
    }).catch(() => undefined);
    void loadModelStatus();
    const refreshTimer = window.setInterval(loadModelStatus, 60_000);
    window.addEventListener("teacher-model-config-updated", loadModelStatus);
    return () => { controller.abort(); window.clearInterval(refreshTimer); window.removeEventListener("teacher-model-config-updated", loadModelStatus); };
  }, [demoMode]);
  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      router.push("/login");
    }
  }
  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><span className="brand-mark"><Braces size={20}/></span><span><strong>码上学</strong><small>PYTHON CLASSROOM</small></span><button className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="关闭菜单"><X size={18}/></button></div>
      <button type="button" className="workspace-switch" onClick={() => { setView("classes"); setMenuOpen(false); }} aria-label="查看我的班级"><span className="workspace-avatar">{displayName.slice(0, 1)}</span><span className="workspace-label"><strong>{displayName}的课堂</strong><small>教师工作空间</small></span><ChevronRight size={15}/></button>
      <div className="nav-caption">教学管理</div><nav className="main-nav">{navItems.map(({ id, label, icon: Icon }) => <button key={id} className={cn(id, view)} onClick={() => { setView(id); setMenuOpen(false); }}><Icon size={18}/><span>{label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="tip-card"><span className="tip-spark"><Sparkles size={15}/></span><strong>让 AI 帮你出题</strong><p>创建专属教学 Skill，按你的思路生成练习。</p><button onClick={() => setView("practice")}>了解更多 <ArrowRight size={13}/></button></div><button className={`nav-link settings-link ${view === "settings" ? "active" : ""}`} onClick={() => setView("settings")}><Settings2 size={17}/><span>模型设置</span></button><div className="profile-row"><span className="profile-avatar">{displayName.slice(0, 1)}</span><span><strong>{displayName}</strong><small>教师账号</small></span><button className="teacher-logout" onClick={logout} disabled={loggingOut} aria-label="退出登录" title="退出登录"><LogOut size={17}/><span>{loggingOut ? "正在退出" : "退出登录"}</span></button></div></div>
    </aside>
    {menuOpen && <button className="mobile-scrim" aria-label="关闭菜单" onClick={() => setMenuOpen(false)}/>}
    <main className="main-area"><header className="topbar"><div className="topbar-left"><button className="mobile-menu" onClick={() => setMenuOpen(true)} aria-label="打开菜单"><Menu size={20}/></button><span className="top-crumb">教学管理</span><ChevronRight size={14}/><span>{activeLabel}</span></div><div className="topbar-right"><button className="top-icon" aria-label="打开练习题库搜索" title="打开练习题库搜索" onClick={() => setView("practice")}><Search size={18}/></button><button className="top-icon notification" aria-label="查看待复核答案" title="查看待复核答案" onClick={() => setView("reviews")}><Bell size={18}/></button><span className="top-divider"/><button className="help-link" onClick={() => setHelpOpen(true)}><CircleHelp size={16}/> 帮助中心</button></div></header>
      <div className="page-content">{demoMode && <div className="demo-banner"><span><Sparkles size={14}/> 预览模式</span><p>当前显示演示数据。配置 Neon 数据库后可启用账号与真实班级记录。</p><Link href="/login">登录账号 <ArrowRight size={13}/></Link></div>}{adminModelFallback && <aside className={`model-fallback-notice ${adminModelFallback.expired ? "expired" : ""}`}><span><ShieldCheck size={17}/></span><div><strong>{adminModelFallback.expired ? "管理员模型试用期已结束，AI 功能已暂停" : `当前暂用管理员的 ${adminModelFallback.provider} 配置`}</strong><p>{adminModelFallback.expired ? "请配置并测试你自己的 API Key，之后才能继续使用 AI 练习生成、判题和提示。" : adminModelFallback.expiresAt ? `这项临时配置将在 ${new Date(adminModelFallback.expiresAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 停用。请尽快设置自己的 API Key；到期后 AI 功能将暂停。` : "首次使用管理员模型时开始计算 3 天试用期。请尽快设置自己的 API Key。"}</p></div><button className="button button-quiet" onClick={() => setView("settings")}>{adminModelFallback.expired ? "立即配置" : "配置个人模型"} <ArrowRight size={14}/></button></aside>}{view === "overview" ? <Dashboard displayName={displayName} demoMode={demoMode} onOpenReviews={() => setView("reviews")} onNewPractice={() => setView("practice")} onOpenInsights={() => setView("insights")} onOpenClasses={() => setView("classes")}/> : view === "practice" ? <ExerciseLibrary/> : view === "classes" ? <ClassesView/> : view === "reviews" ? <TeacherReviews/> : view === "exams" ? <ExamsView/> : view === "insights" ? <TeacherInsights/> : view === "settings" ? <ModelSettings/> : <EmptySection view={view}/>}<footer className="page-footer"><span>码上学 · 让每一次练习都有回响</span><span>数据仅对所属老师和学生账号开放</span></footer></div>
    </main>
    {helpOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false); }}><section className="modal dashboard-help" role="dialog" aria-modal="true" aria-labelledby="dashboard-help-title"><div className="modal-head"><div><span className="modal-icon"><CircleHelp size={19}/></span><h2 id="dashboard-help-title">教师使用帮助</h2><p>按教学流程快速找到对应功能</p></div><button className="icon-button" onClick={() => setHelpOpen(false)} aria-label="关闭"><X size={18}/></button></div><div className="dashboard-help-links"><button onClick={() => { setView("classes"); setHelpOpen(false); }}>创建班级与导入学生 <ArrowRight size={15}/></button><button onClick={() => { setView("practice"); setHelpOpen(false); }}>生成并布置练习 <ArrowRight size={15}/></button><button onClick={() => { setView("reviews"); setHelpOpen(false); }}>查看和批改作答 <ArrowRight size={15}/></button><button onClick={() => { setView("settings"); setHelpOpen(false); }}>配置个人模型 <ArrowRight size={15}/></button></div></section></div>}
  </div>;
}
