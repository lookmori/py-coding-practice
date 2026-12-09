"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowRight, CalendarDays, Plus, Users } from "lucide-react";

const teachingIdeas = [
  "先看思路，再看代码。",
  "每个错误，都是下一题的线索。",
  "把复杂题目拆成小步骤。",
];

export default function DashboardHero({ displayName, onImport, onNewPractice }: { displayName: string; onImport: () => void; onNewPractice: () => void }) {
  const root = useRef<HTMLElement>(null);
  const [ideaIndex, setIdeaIndex] = useState(0);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    import("gsap").then(({ gsap }) => {
      if (!active || !root.current) return;
      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        const context = gsap.context(() => {
          gsap.fromTo(".teacher-hero-copy > *", { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .62, stagger: .09, ease: "power2.out" });
          gsap.fromTo(".teacher-hero-mascot", { y: 20, scale: .94, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: .85, delay: .1, ease: "back.out(1.35)" });
          gsap.to(".teacher-hero-mascot img", { y: -8, rotation: 1.2, duration: 3.5, repeat: -1, yoyo: true, ease: "sine.inOut" });
          gsap.fromTo(".hero-idea", { y: 10, opacity: 0 }, { y: 0, opacity: 1, delay: .75, duration: .5, ease: "power2.out" });
        }, root);
        return () => context.revert();
      });
      cleanup = () => media.revert();
    });
    return () => { active = false; cleanup?.(); };
  }, []);

  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Shanghai" }).format(new Date()));
  const greeting = hour < 11 ? "早上好" : hour < 18 ? "下午好" : "晚上好";
  const today = new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Shanghai" });

  return <section className="teacher-hero" ref={root} aria-label="教师工作台欢迎区">
    <div className="teacher-hero-copy">
      <div className="hero-date"><CalendarDays size={16}/><span>{today}</span><i/>教师工作台</div>
      <h1>{greeting}，{displayName}<span className="hero-greeting-dot">。</span></h1>
      <p>让每一道练习，都成为学生看得见的进步。</p>
      <div className="teacher-hero-actions">
        <button className="hero-primary" onClick={onNewPractice}><Plus size={18}/> 新建练习 <ArrowRight size={16}/></button>
        <button className="hero-secondary" onClick={onImport}><Users size={17}/> 导入学生</button>
      </div>
    </div>
    <div className="teacher-hero-visual">
      <div className="hero-orbit hero-orbit-one" aria-hidden="true"/><div className="hero-orbit hero-orbit-two" aria-hidden="true"/>
      <button className="teacher-hero-mascot" type="button" onClick={() => setIdeaIndex((index) => (index + 1) % teachingIdeas.length)} aria-label="点击小蟒蛇，切换教学灵感">
        <Image src="/illustrations/python-learning.png" alt="原创 Python 小蟒蛇与代码练习插画" width={560} height={420} priority sizes="(max-width: 780px) 280px, 430px"/>
      </button>
      <div className="hero-idea" aria-live="polite"><span className="hero-idea-star">✦</span><div><small>今天的教学灵感</small><strong>{teachingIdeas[ideaIndex]}</strong></div></div>
      <span className="hero-visual-hint">点点小蟒蛇，换一句灵感</span>
    </div>
  </section>;
}
