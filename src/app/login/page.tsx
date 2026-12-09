"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Braces, Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "登录失败，请重试。");
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const safeStudentNext = result.user.role === "student" && (requestedNext?.startsWith("/exam/") || requestedNext?.startsWith("/practice/")) && !requestedNext.startsWith("//")
        ? requestedNext
        : null;
      router.push(safeStudentNext ?? (result.user.role === "student" ? "/student" : result.user.role === "admin" ? "/admin" : "/"));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "登录失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-page"><div className="login-decoration" aria-hidden="true"><div className="code-stamp">码上学 · PYTHON CLASSROOM</div><div className="orbit orbit-one"/><div className="orbit orbit-two"/><span className="float-dot dot-a"/><span className="float-dot dot-b"/><span className="float-dot dot-c"/><div className="login-illustration"><Image src="/illustrations/python-learning.png" alt="" width={640} height={480} priority sizes="(max-width: 900px) 0px, 540px"/></div><div className="login-visual-copy"><h2>编程，从好奇开始。</h2><p>练习、反馈与进步，都在同一个课堂里。</p></div></div><section className="login-card"><Link className="login-brand" href="/"><span><Braces size={20}/></span><strong>码上学</strong></Link><div className="login-heading"><small>你的 Python 课堂</small><h1>欢迎回来</h1><p>登录后，继续今天的学习。</p></div><form onSubmit={signIn}><label htmlFor="username">登录名</label><div className="input-wrap"><UserRound size={17}/><input id="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="输入登录名" required/></div><label htmlFor="password">密码</label><div className="input-wrap"><LockKeyhole size={17}/><input id="password" type={visible ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="输入密码" required/><button type="button" aria-label={visible ? "隐藏密码" : "显示密码"} onClick={() => setVisible((current) => !current)}>{visible ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>{error && <p className="login-error" role="alert">{error}</p>}<button className="login-submit" disabled={busy}>{busy ? "正在登录…" : "登录课堂"}</button></form><div className="login-help">学生账号由老师导入。家长可使用学生账号，在考试结束后查看考试说明和成绩。</div><div className="login-foot"><span>安全连接</span><span>·</span><span>教师与学生专属空间</span></div></section></main>;
}
