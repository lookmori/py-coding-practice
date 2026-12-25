"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookMarked, Copy, RotateCcw } from "lucide-react";

type Round = { shareCode: string; count: number; createdAt: string };

export default function WrongBookSummary() {
  const [count, setCount] = useState<number | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function load() {
    const response = await fetch("/api/student/wrong-book", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "错题本读取失败。");
    setCount(data.count);
    setRounds(data.rounds);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/student/wrong-book", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "错题本读取失败。");
        return data;
      })
      .then((data) => { setCount(data.count); setRounds(data.rounds); })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, []);

  async function createRound() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/student/wrong-book", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "生成错题链接失败。");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "生成错题链接失败。");
    } finally { setBusy(false); }
  }

  async function copyLatest() {
    if (!rounds[0]) return;
    await navigator.clipboard.writeText(`${location.origin}/student/wrong-book/${rounds[0].shareCode}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return <section className="wrong-book-summary" aria-label="错题本">
    <div className="wrong-book-summary-top"><span className="wrong-book-symbol"><BookMarked size={22}/></span><div><h2>我的错题本</h2><p>低于 60 分的练习自动收录；重做及格后，下次生成时自动移除。</p></div><strong className="wrong-book-count">{count ?? "—"}<small> 道待巩固</small></strong></div>
    <div className="wrong-book-actions"><button type="button" className="wrong-book-create" onClick={createRound} disabled={busy || count === null || count === 0}><RotateCcw size={16}/>{busy ? "正在生成…" : "根据最新错题生成链接"}</button>{rounds[0] && <><Link href={`/student/wrong-book/${rounds[0].shareCode}`} className="wrong-book-open">打开最新一轮 <ArrowRight size={16}/></Link><button type="button" className="wrong-book-copy" onClick={() => copyLatest().catch(() => setError("复制失败，请直接打开链接。"))}><Copy size={15}/>{copied ? "已复制" : "复制链接"}</button></>}</div>
    {rounds[0] && <p className="wrong-book-latest">最近生成：{new Date(rounds[0].createdAt).toLocaleString("zh-CN")} · {rounds[0].count} 道题</p>}
    {error && <p className="wrong-book-error" role="alert">{error}</p>}
  </section>;
}
