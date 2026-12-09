"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpenText, Braces, Check, GraduationCap, KeyRound, LogOut, Plus, ShieldCheck, Users } from "lucide-react";
import { ListPagination, ListSearch, usePagedSearch } from "@/app/ListControls";

export default function AdminConsole({ displayName }: { displayName: string }) {
  type Teacher = { id: string; username: string; displayName: string; active: boolean; createdAt: string };
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const teacherList = usePagedSearch(teachers, (teacher) => `${teacher.displayName} ${teacher.username}`, 10);
  const [listError, setListError] = useState("");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function loadTeachers() {
    try {
      const response = await fetch("/api/admin/teachers");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "读取老师账号失败。");
      setTeachers(body.teachers ?? []); setListError("");
    } catch (cause) { setListError(cause instanceof Error ? cause.message : "读取老师账号失败。"); }
  }
  useEffect(() => { void loadTeachers(); }, []);
  async function createTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/teachers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, displayName: name, password }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "创建失败。");
      setNotice(`已创建老师账号：${body.teacher.username}`); setUsername(""); setName(""); setPassword(""); await loadTeachers();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "创建失败，请重试。"); }
    finally { setBusy(false); }
  }
  return <main className="admin-page"><header className="admin-top"><Link href="/" className="login-brand"><span><Braces size={20}/></span><strong>码上学</strong></Link><div className="admin-top-actions"><span><ShieldCheck size={15}/> 管理员空间</span><form action="/api/auth/logout" method="post"><button type="submit" className="admin-logout"><LogOut size={15}/>退出登录</button></form></div></header><div className="admin-content"><Link href="/" className="back-link"><ArrowLeft size={14}/> 返回工作台</Link><div className="admin-title"><span className="admin-eyebrow">系统管理</span><h1>管理课堂与教师</h1><p>你好，{displayName}。在这里创建老师账号并管理平台。</p></div><Link href="/admin/model-config" className="admin-knowledge-link"><span><KeyRound size={18}/></span><div><strong>平台模型配置</strong><small>为暂未配置个人 API Key 的老师提供 AI 临时服务</small></div><ArrowRight size={15}/></Link><Link href="/admin/knowledge" className="admin-knowledge-link"><span><BookOpenText size={18}/></span><div><strong>知识点总结资料库</strong><small>管理文件夹，使用 AI 生成并预览学生学习笔记</small></div><ArrowRight size={15}/></Link><div className="admin-stats"><article><span><GraduationCap size={17}/></span><small>教师管理</small><strong>{teachers.length} 位老师账号</strong></article><article><span><Users size={17}/></span><small>学生账号</small><strong>由教师导入到所属班级</strong></article></div><section className="admin-teachers-card"><div className="admin-teachers-head"><div><h2>老师账号</h2><p>所有老师的登录名、账号状态和创建时间。</p></div><span>{teachers.length} 个账号</span></div>{listError && <p className="form-error" role="alert">{listError}</p>}<ListSearch value={teacherList.query} onChange={teacherList.setQuery} placeholder="搜索老师姓名或登录名" count={teacherList.filteredCount}/>{teacherList.pageItems.length ? <div className="admin-teacher-list">{teacherList.pageItems.map((teacher) => <article className="admin-teacher-row" key={teacher.id}><span className="admin-teacher-avatar"><GraduationCap size={16}/></span><div className="admin-teacher-copy"><strong>{teacher.displayName}</strong><small>登录名：{teacher.username} <i>·</i> 创建于 {new Date(teacher.createdAt).toLocaleDateString("zh-CN")}</small></div><span className={`admin-teacher-status ${teacher.active ? "active" : "inactive"}`}>{teacher.active ? "正常" : "已停用"}</span></article>)}</div> : !listError ? <div className="admin-teachers-empty">{teachers.length ? "没有匹配的老师账号" : "还没有老师账号，创建后会显示在这里。"}</div> : null}<ListPagination page={teacherList.page} pageCount={teacherList.pageCount} total={teacherList.filteredCount} pageSize={teacherList.pageSize} onPageChange={teacherList.setPage}/></section><section className="admin-form-card"><div className="admin-form-head"><span><Plus size={17}/></span><div><h2>创建老师账号</h2><p>老师创建后即可登录并建立自己的班级。</p></div></div><form onSubmit={createTeacher}><label>老师姓名<input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：王老师" required maxLength={100}/></label><label>登录名<input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="设置一个唯一的登录名" required minLength={3} maxLength={80}/></label><label>初始密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 位" required minLength={8} autoComplete="new-password"/></label>{error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success"><Check size={14}/>{notice}</p>}<button className="button button-dark" disabled={busy}>{busy ? "正在创建…" : "创建老师账号"}</button></form></section></div></main>;
}
