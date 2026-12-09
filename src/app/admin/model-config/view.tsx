"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldCheck, Wifi } from "lucide-react";
import CustomSelect from "@/app/CustomSelect";

export default function PlatformModelSettings({ displayName }: { displayName: string }) {
  const [provider, setProvider] = useState("deepseek");
  const [model, setModel] = useState("deepseek-chat");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [testStatus, setTestStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/model-config", { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "读取平台模型配置失败。");
      const config = body.configs?.[0];
      if (config) { setProvider(config.provider); setModel(config.model); setBaseUrl(config.provider === "custom" ? config.baseUrl ?? "" : ""); setSaved(true); }
    }).catch((error) => { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "读取模型配置失败。"); });
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setTestStatus(null);
    try {
      const response = await fetch("/api/admin/model-config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, model, apiKey, ...(provider === "custom" ? { baseUrl } : {}) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "保存模型配置失败。");
      setSaved(true); setApiKey(""); setMessage("管理员模型已加密保存。尚未配置个人模型的老师会暂时使用这份配置。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存模型配置失败。"); }
    finally { setBusy(false); }
  }

  async function testConnection() {
    setTesting(true); setTestStatus(null);
    try {
      const response = await fetch("/api/admin/model-config/test", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "模型连接测试失败。");
      setTestStatus({ ok: true, text: `${body.provider} · ${body.model} 连接成功，响应 ${body.elapsedMs} ms` });
    } catch (error) { setTestStatus({ ok: false, text: error instanceof Error ? error.message : "模型连接测试失败。" }); }
    finally { setTesting(false); }
  }

  return <main className="admin-page"><header className="admin-top"><Link href="/admin" className="login-brand"><span><KeyRound size={19}/></span><strong>码上学</strong></Link><span className="admin-knowledge-user">管理员 · {displayName}</span></header><div className="admin-content platform-model-content"><Link href="/admin" className="back-link"><ArrowLeft size={14}/> 管理后台</Link><div className="admin-title"><span className="admin-eyebrow">平台级模型</span><h1>管理员模型配置</h1><p>为尚未配置个人 API Key 的老师提供临时 AI 服务。</p></div><section className="admin-form-card platform-model-card"><div className="admin-form-head"><span><ShieldCheck size={17}/></span><div><h2>共享备用模型</h2><p>老师保存自己的模型后，会自动优先切换为个人配置。</p></div></div><form className="platform-model-form" onSubmit={save}><label>模型服务商<CustomSelect value={provider} onChange={(value) => { setProvider(value); setModel(value === "deepseek" ? "deepseek-chat" : value === "openai" ? "gpt-4o-mini" : ""); }} options={[{ value: "deepseek", label: "DeepSeek" }, { value: "openai", label: "OpenAI" }, { value: "custom", label: "自定义 OpenAI 兼容服务" }]}/></label>{provider === "custom" && <label>服务地址<input type="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://api.example.com/v1" required/></label>}<label>模型名称<input value={model} onChange={(event) => setModel(event.target.value)} placeholder="例如：deepseek-chat" required maxLength={120}/></label><label>管理员 API Key<input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={saved ? "密钥已保存；输入新密钥可替换" : "输入管理员的 API Key"} required={!saved} autoComplete="new-password"/></label><div className="model-security"><ShieldCheck size={16}/><p>密钥使用 AES-256-GCM 加密后存入数据库。它只作为教师暂未配置个人模型时的临时回退。</p></div>{message && <p className="library-message" role="status">{message}</p>}{testStatus && <p className={`model-test-status ${testStatus.ok ? "success" : "failure"}`} role="status">{testStatus.text}</p>}<div className="model-actions"><button className="button button-dark" disabled={busy}>{busy ? "正在保存…" : "保存管理员配置"}</button><button type="button" className="button button-quiet" onClick={testConnection} disabled={testing || !saved}><Wifi size={15}/>{testing ? "正在测试…" : "测试连接"}</button></div><small className="model-test-note">老师每次请求时会先检查个人配置；只有个人配置不存在时才调用管理员模型。</small></form></section></div></main>;
}
