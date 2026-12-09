"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertCircle, BookOpenText, Check, Clock3, FileText, Users } from "lucide-react";
import CustomSelect from "./CustomSelect";
import { ListPagination, ListSearch, usePagedSearch } from "./ListControls";
import StudentFeedbackDialog from "./StudentFeedbackDialog";

type Classroom = { id: string; name: string; studentCount: number };
type StudentInsight = { id: string; name: string; submissions: number; averageScore: number | null; completionRate: number; pendingReview: number; lastActiveAt: string | null };
type TrendPoint = { date: string; submissions: number; activeStudents: number; averageScore: number | null };
type ExerciseInsight = { id: string; title: string; submissions: number; averageScore: number | null };
type Analytics = {
  classroom: { id: string; name: string };
  periodDays: number;
  studentCount: number;
  assignmentCount: number;
  submissionCount: number;
  averageScore: number | null;
  completionRate: number;
  pendingReview: number;
  studentsNeedingAttention: number;
  trend: TrendPoint[];
  students: StudentInsight[];
  exercisePerformance: ExerciseInsight[];
};

function dateLabel(value: string, includeYear = false) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("zh-CN", includeYear ? { year: "numeric", month: "numeric", day: "numeric" } : { month: "numeric", day: "numeric" });
}

function ActivityChart({ points }: { points: TrendPoint[] }) {
  const maxSubmissions = Math.max(1, ...points.map((point) => point.submissions));
  const scoredPoints = points.map((point, index) => ({ ...point, index })).filter((point) => point.averageScore !== null);
  const scorePath = scoredPoints.map((point, index) => `${index ? "L" : "M"} ${42 + point.index * 616 / Math.max(points.length - 1, 1)} ${170 - (point.averageScore ?? 0) * 1.22}`).join(" ");
  const labelEvery = points.length <= 7 ? 1 : points.length <= 30 ? 5 : 15;
  return <div className="insight-chart-wrap"><div className="insight-chart-legend"><span><i className="legend-bar"/>提交次数</span><span><i className="legend-line"/>平均得分</span></div><div className="insight-chart-scroll"><svg className="insight-chart" viewBox="0 0 700 224" role="img" aria-label="每日练习提交次数和平均得分趋势">
    {[0, 1, 2, 3].map((line) => <g key={line}><line x1="42" x2="666" y1={24 + line * 48} y2={24 + line * 48} className="chart-gridline"/><text x="8" y={28 + line * 48} className="chart-axis-label">{Math.round(maxSubmissions * (3 - line) / 3)}</text></g>)}
    {[100, 50, 0].map((score) => <text key={score} x="675" y={174 - score * 1.22} className="chart-axis-label">{score}</text>)}
    {points.map((point, index) => { const x = 42 + index * 616 / Math.max(points.length - 1, 1); const height = point.submissions ? Math.max(3, point.submissions / maxSubmissions * 132) : 0; return <g key={point.date}><rect x={x - Math.min(8, 308 / Math.max(points.length, 1))} y={170 - height} width={Math.min(16, 616 / Math.max(points.length, 1) * .55)} height={height} rx="3" className="chart-submission-bar"><title>{dateLabel(point.date, true)}：{point.submissions} 次提交</title></rect>{(index % labelEvery === 0 || index === points.length - 1) && <text x={x} y="205" textAnchor="middle" className="chart-date-label">{dateLabel(point.date)}</text>}</g>; })}
    {scorePath && <path d={scorePath} className="chart-score-line"/>}
    {scoredPoints.map((point) => <circle key={`score-${point.date}`} cx={42 + point.index * 616 / Math.max(points.length - 1, 1)} cy={170 - (point.averageScore ?? 0) * 1.22} r="3.5" className="chart-score-dot"><title>{dateLabel(point.date, true)}：平均 {point.averageScore} 分</title></circle>)}
  </svg></div></div>;
}

export default function TeacherInsights() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [classroomId, setClassroomId] = useState("");
  const [days, setDays] = useState("30");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedbackStudent, setFeedbackStudent] = useState<StudentInsight | null>(null);
  const currentClass = classrooms.find((item) => item.id === classroomId);
  const students = useMemo(() => analytics?.students ?? [], [analytics]);
  const studentList = usePagedSearch(students, (student) => student.name, 10);
  const exerciseList = usePagedSearch(analytics?.exercisePerformance ?? [], (exercise) => exercise.title, 8);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/teacher/insights?days=30", { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "无法读取班级列表。");
      setClassrooms(body.classrooms ?? []);
      setClassroomId((current) => current || body.classrooms?.[0]?.id || "");
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "无法读取班级列表。"); })
      .finally(() => { if (!controller.signal.aborted) setLoadingClasses(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!classroomId) return;
    const controller = new AbortController();
    fetch(`/api/teacher/insights?classroomId=${encodeURIComponent(classroomId)}&days=${days}`, { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "无法读取学习分析。");
      setAnalytics(body.analytics);
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "无法读取学习分析。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [classroomId, days]);

  return <section className="insights-page">
    <header className="insights-heading"><div><span className="insights-heading-mark"><Activity size={18}/></span><div><h1>学习分析</h1><p>从练习完成、得分变化和学生表现中发现下一步教学重点。</p></div></div><div className="insights-filters"><label><span>班级</span><CustomSelect value={classroomId} onChange={(value) => { setFeedbackStudent(null); setAnalytics(null); setError(""); setLoading(true); setClassroomId(value); }} placeholder={loadingClasses ? "正在读取…" : "选择班级"} options={classrooms.map((item) => ({ value: item.id, label: `${item.name} · ${item.studentCount} 人` }))}/></label><label><span>统计周期</span><CustomSelect value={days} onChange={(value) => { setAnalytics(null); setError(""); setLoading(true); setDays(value); }} options={[{ value: "7", label: "最近 7 天" }, { value: "30", label: "最近 30 天" }, { value: "90", label: "最近 90 天" }]}/></label></div></header>
    {error && <div className="insights-error" role="alert"><AlertCircle size={16}/>{error}</div>}
    {loadingClasses && <div className="insights-loading"><span className="loading-pulse"/>正在准备班级数据…</div>}
    {!loadingClasses && !error && classrooms.length === 0 && <div className="insights-empty"><span><Users size={24}/></span><h2>先创建班级并添加学生</h2><p>有学生加入班级并完成练习后，这里会显示他们的学习进度。</p></div>}
    {!loadingClasses && classrooms.length > 0 && !analytics && loading && <div className="insights-loading"><span className="loading-pulse"/>正在汇总 {currentClass?.name ?? "班级"} 的练习数据…</div>}
    {analytics && <>
      <div className="insights-overview-line"><div><strong>{analytics.classroom.name}</strong><span>{analytics.periodDays} 天内的班级学习情况</span></div><span className="insights-updated"><Clock3 size={13}/>统计按提交时间更新</span></div>
      <section className="insight-metrics" aria-label="学习概况">
        <article className="insight-metric"><span className="insight-metric-icon students"><Users size={17}/></span><div><small>班级人数</small><strong>{analytics.studentCount}<i>人</i></strong><em>当前在班学生</em></div></article>
        <article className="insight-metric"><span className="insight-metric-icon assignments"><BookOpenText size={17}/></span><div><small>布置练习</small><strong>{analytics.assignmentCount}<i>道</i></strong><em>统计周期内布置</em></div></article>
        <article className="insight-metric"><span className="insight-metric-icon completion"><Check size={17}/></span><div><small>完成率</small><strong>{analytics.completionRate}<i>%</i></strong><em>{analytics.submissionCount} 次学生提交</em></div></article>
        <article className="insight-metric"><span className="insight-metric-icon score"><Activity size={17}/></span><div><small>平均得分</small><strong>{analytics.averageScore === null ? "—" : analytics.averageScore}<i>{analytics.averageScore === null ? "" : "分"}</i></strong><em>{analytics.pendingReview} 份作答待复核</em></div></article>
      </section>
      <section className="insights-panel trend-panel"><div className="insights-panel-head"><div><h2>练习趋势</h2><p>查看每天的提交次数与平均得分</p></div><span className="trend-period">最近 {analytics.periodDays} 天</span></div>{analytics.submissionCount ? <ActivityChart points={analytics.trend}/> : <div className="insights-chart-empty"><Activity size={19}/><span>这个周期还没有学生提交练习</span></div>}</section>
      <section className="insights-panel students-panel"><div className="insights-panel-head"><div><h2>学生表现</h2><p>按平均得分从低到高排列，选择单个学生生成阶段反馈。</p></div><span className={`attention-count ${analytics.studentsNeedingAttention ? "has-attention" : ""}`}><i/>{analytics.studentsNeedingAttention ? `${analytics.studentsNeedingAttention} 位建议关注` : "暂无低分学生"}</span></div><ListSearch value={studentList.query} onChange={studentList.setQuery} placeholder="搜索学生姓名" count={studentList.filteredCount}/>{studentList.pageItems.length ? <div className="insights-table-scroll"><table className="insights-table"><thead><tr><th>学生</th><th>平均得分</th><th>完成进度</th><th>提交次数</th><th>待复核</th><th>最近活动</th><th>阶段反馈</th></tr></thead><tbody>{studentList.pageItems.map((student, index) => <tr key={student.id}><td><span className={`insight-student-avatar tone-${index % 4}`}>{student.name.slice(0, 1)}</span><strong>{student.name}</strong></td><td><span className={`insight-score ${student.averageScore !== null && student.averageScore < 60 ? "low" : student.averageScore !== null && student.averageScore >= 85 ? "high" : ""}`}>{student.averageScore === null ? "暂无评分" : `${student.averageScore} 分`}</span></td><td><div className="student-progress"><span><i style={{ width: `${student.completionRate}%` }}/></span><small>{analytics.assignmentCount ? `${student.completionRate}%` : "—"}</small></div></td><td>{student.submissions}</td><td>{student.pendingReview ? <span className="pending-pill">{student.pendingReview} 份</span> : <span className="table-muted">—</span>}</td><td className="table-muted">{student.lastActiveAt ? new Date(student.lastActiveAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : "尚无提交"}</td><td><button className="insight-feedback-button" onClick={() => setFeedbackStudent(student)}><FileText size={14}/> 生成 / 查看</button></td></tr>)}</tbody></table></div> : <div className="insights-chart-empty"><Users size={19}/><span>{students.length ? "没有匹配的学生" : "这个班级还没有学生"}</span></div>}<ListPagination page={studentList.page} pageCount={studentList.pageCount} total={studentList.filteredCount} pageSize={studentList.pageSize} onPageChange={studentList.setPage}/></section>
      <section className="insights-panel exercise-panel"><div className="insights-panel-head"><div><h2>练习掌握情况</h2><p>按题目汇总学生得分，优先查看得分偏低的内容。</p></div></div><ListSearch value={exerciseList.query} onChange={exerciseList.setQuery} placeholder="搜索练习题目" count={exerciseList.filteredCount}/>{exerciseList.pageItems.length ? <div className="exercise-insight-list">{exerciseList.pageItems.map((exercise, index) => <article className="exercise-insight-row" key={exercise.id}><span className={`exercise-insight-rank ${index < 3 ? "priority" : ""}`}>{String((exerciseList.page - 1) * exerciseList.pageSize + index + 1).padStart(2, "0")}</span><div className="exercise-insight-copy"><strong>{exercise.title}</strong><small>{exercise.submissions} 次作答</small></div><div className="exercise-insight-score"><span className={exercise.averageScore !== null && exercise.averageScore < 60 ? "low" : ""}>{exercise.averageScore === null ? "待评分" : `${exercise.averageScore} 分`}</span><i><b style={{ width: `${exercise.averageScore ?? 0}%` }}/></i></div></article>)}</div> : <div className="insights-chart-empty"><BookOpenText size={19}/><span>{analytics.exercisePerformance.length ? "没有匹配的练习" : "统计周期内还没有布置练习"}</span></div>}<ListPagination page={exerciseList.page} pageCount={exerciseList.pageCount} total={exerciseList.filteredCount} pageSize={exerciseList.pageSize} onPageChange={exerciseList.setPage}/></section>
      <p className="insights-footnote">得分采用老师最终评分；尚未复核的作答使用 AI 初判分数。无评分作答不会计入平均分。</p>
    </>}
    {feedbackStudent && classroomId && <StudentFeedbackDialog classroomId={classroomId} studentId={feedbackStudent.id} studentName={feedbackStudent.name} defaultDays={Number(days)} onClose={() => setFeedbackStudent(null)}/>}
  </section>;
}
