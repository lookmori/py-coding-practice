import { z } from "zod";

export const narrativeSchema = z.object({
  encouragement: z.string().trim().min(12).max(900),
  highlights: z.array(z.string().trim().min(5).max(300)).min(1).transform((items) => items.slice(0, 4)),
  weakPoints: z.array(z.object({
    title: z.string().trim().min(2).max(80),
    evidence: z.string().trim().min(5).max(300),
    advice: z.string().trim().min(5).max(300),
  })).transform((items) => items.slice(0, 5)),
  nextSteps: z.array(z.string().trim().min(5).max(300)).min(1).transform((items) => items.slice(0, 4)),
  mistakeReviews: z.array(z.object({
    submissionId: z.string().uuid(),
    analysis: z.string().trim().min(8).max(500),
  })).transform((items) => items.slice(0, 20)).optional(),
});

export type StudentFeedbackReport = {
  demo?: boolean;
  studentName: string;
  classroomName: string;
  teacherName: string;
  periodDays: number;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  stats: { submissions: number; attemptedQuestions: number; averageScore: number | null; correctCount: number; needsReviewCount: number };
  narrative: z.infer<typeof narrativeSchema>;
  mistakes: Array<{ title: string; score: number | null; submittedAt: string; diagnosis: string; teacherFeedback: string | null; question?: string; analysis?: string }>;
};

export function parseAnswerAnalysis(value: string | null) {
  if (!value) return "这道题尚无详细的 AI 解析，建议结合题目要求和代码逐步复盘。";
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object") {
      const object = parsed as Record<string, unknown>;
      const parts = [object.questionAnalysis, object.explanation, ...(Array.isArray(object.issues) ? object.issues : []), ...(Array.isArray(object.suggestions) ? object.suggestions : [])]
        .filter((part): part is string => typeof part === "string" && part.trim().length > 0);
      if (parts.length) return [...new Set(parts)].join("\n").slice(0, 1600);
    }
  } catch { /* Older feedback may be plain text. */ }
  return value.slice(0, 1600);
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
const lineBreaks = (value: string) => escapeHtml(value).replace(/\n/g, "<br>");
const date = (value: string) => new Date(value).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Shanghai" });
const legacySummary = (value: string) => value.split("\n").map((line) => line.trim()).find((line) => line && !/^(题目要求|题目目标|输入|输出)\s*[:：]/.test(line))?.slice(0, 220) ?? "展开查看这道题的原始解析。";

export function renderStudentFeedbackHtml(report: StudentFeedbackReport) {
  const { stats, narrative } = report;
  const title = `${report.studentName}的阶段学习反馈`;
  const score = stats.averageScore === null ? "待评分" : `${stats.averageScore} 分`;
  const wrongCards = report.mistakes.length ? report.mistakes.map((item, index) => `<article class="mistake" id="mistake-${index + 1}"><div class="mistake-top"><span class="number">${String(index + 1).padStart(2, "0")}</span><div><h3>${escapeHtml(item.title)}</h3><small>${date(item.submittedAt)} · ${item.score === null ? "待评分" : `${item.score} 分`}</small></div></div><div class="mistake-summary"><b>${item.analysis ? "综合分析" : item.teacherFeedback ? "老师指出" : "分析摘要"}</b><p>${lineBreaks(item.analysis ?? item.teacherFeedback ?? legacySummary(item.diagnosis))}</p></div>${item.teacherFeedback && item.analysis ? `<div class="teacher-note"><b>老师的原评语</b><p>${lineBreaks(item.teacherFeedback)}</p></div>` : ""}<details class="mistake-detail"><summary>查看题目与原解析</summary>${item.question ? `<div class="detail-block"><b>题目要求</b><p>${lineBreaks(item.question)}</p></div>` : ""}<div class="detail-block"><b>AI 原解析</b><p>${lineBreaks(item.diagnosis)}</p></div></details></article>`).join("") : `<div class="empty">本阶段没有低于 60 分的练习题。继续保持好奇心，尝试更有挑战的题目。</div>`;
  const weakCards = narrative.weakPoints.length ? narrative.weakPoints.map((point, index) => `<article class="weak"><span class="number">${String(index + 1).padStart(2, "0")}</span><div><h3>${escapeHtml(point.title)}</h3><p>${escapeHtml(point.evidence)}</p><div class="advice">下一步：${escapeHtml(point.advice)}</div></div></article>`).join("") : `<div class="empty">当前记录中没有足够证据确定薄弱知识点，继续练习后可以生成新的阶段反馈。</div>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title><style>
  :root{color-scheme:light;font-family:Inter,"PingFang SC","Microsoft YaHei",sans-serif;color:#233b36;background:#f5f8f5}*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0}.page{max-width:1120px;margin:auto;padding:28px 28px 80px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;color:#668077;font-size:13px;margin-bottom:24px}.brand{font-weight:800;letter-spacing:.14em;color:#32695c}.hero{position:relative;overflow:hidden;border-radius:28px;padding:46px 48px;color:#fff;background:linear-gradient(125deg,#234e45,#3d7969 65%,#77a58b);box-shadow:0 20px 60px #244e4020}.hero:after{content:"";position:absolute;width:350px;height:350px;border:1px solid #ffffff38;border-radius:50%;right:-90px;top:-125px;box-shadow:0 0 0 55px #ffffff0c,0 0 0 110px #ffffff0a}.eyebrow{font-size:13px;letter-spacing:.15em;font-weight:700;color:#d7ebe0}.hero h1{font-size:clamp(30px,5vw,48px);line-height:1.2;margin:18px 0 12px;position:relative;z-index:1}.hero p{margin:0;position:relative;z-index:1;color:#e3f0e9;line-height:1.8}.hero-meta{display:flex;gap:20px;flex-wrap:wrap;margin-top:38px;font-size:13px;color:#e6f4ed;position:relative;z-index:1}.nav{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 32px}.nav a{color:#3b6e60;text-decoration:none;border:1px solid #dbe9e1;background:#fff;padding:10px 15px;border-radius:999px;font-size:13px;font-weight:700}.nav a:hover{background:#e8f2ec}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.stat,.card,.mistake,.weak{background:#fff;border:1px solid #e3ece5;border-radius:20px;box-shadow:0 4px 18px #27513d08}.stat{padding:22px}.stat small{display:block;color:#779087;font-size:12px}.stat strong{display:block;margin-top:11px;font-size:26px;color:#25483e}.section{margin-top:48px;scroll-margin-top:24px}.section-head{display:flex;align-items:baseline;gap:13px;margin-bottom:18px}.section-head span{font-weight:800;color:#82a68e;font-size:13px}.section h2{font-size:23px;margin:0}.lead{font-size:14px;color:#7b8e83;margin:0 0 18px}.encourage{padding:30px;background:linear-gradient(135deg,#e8f4e9,#f8fbf2);border-radius:22px;border:1px solid #d8e9da;font-size:16px;line-height:1.95;color:#2d5145}.highlights,.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.card{padding:20px 22px;line-height:1.8;color:#425a50}.card b{display:block;color:#3f856c;font-size:12px;margin-bottom:6px}.mistakes,.weakness{display:grid;gap:14px}.mistake{padding:24px}.mistake-top,.weak{display:flex;align-items:flex-start;gap:15px}.number{display:inline-grid;place-items:center;flex:none;width:35px;height:35px;border-radius:10px;background:#e9f3eb;color:#407960;font-size:12px;font-weight:800}.mistake h3,.weak h3{margin:2px 0 4px;font-size:17px}.mistake small{color:#84998f}.mistake>p,.weak p{line-height:1.85;color:#50675b;white-space:normal;margin:16px 0 0}.teacher-note,.advice{background:#f3f7f1;border-left:3px solid #91b99c;border-radius:0 9px 9px 0;padding:13px 16px;margin-top:16px;line-height:1.8;color:#3a624b}.teacher-note p{margin:5px 0 0}.weak{padding:23px}.weak p{margin:10px 0}.advice{margin-top:10px}.empty{border:1px dashed #cddfd1;border-radius:16px;padding:24px;color:#789083;background:#fbfdf9}.footer{margin-top:46px;border-top:1px solid #dde8df;padding-top:20px;color:#8a9c91;font-size:12px;line-height:1.8}.footer a{color:#3c7560}.print{border:0;background:#fff;color:#315f4d;padding:9px 14px;border-radius:9px;font-weight:700;cursor:pointer}@media(max-width:700px){.page{padding:16px 16px 50px}.hero{padding:35px 25px}.stats{grid-template-columns:repeat(2,1fr)}.stat{padding:17px}.section{margin-top:36px}}@media print{body{background:#fff}.page{padding:0}.top .print,.nav{display:none}.hero,.stat,.card,.mistake,.weak{box-shadow:none}.section,.mistake,.weak{break-inside:avoid}}
  .mistake-summary{margin-top:18px;padding:17px 19px;border-radius:14px;background:#f2f8f3;color:#355b49;line-height:1.85}.mistake-summary b{display:block;font-size:13px;color:#36745b}.mistake-summary p{margin:6px 0 0}.mistake-detail{margin-top:16px;border-top:1px solid #e3ece5;padding-top:13px}.mistake-detail summary{cursor:pointer;color:#3b7560;font-size:13px;font-weight:700;list-style:none}.mistake-detail summary::-webkit-details-marker{display:none}.mistake-detail summary:after{content:"⌄";display:inline-block;margin-left:7px;transition:transform .2s}.mistake-detail[open] summary:after{transform:rotate(180deg)}.detail-block{padding:13px 0 0;color:#51675c;line-height:1.8}.detail-block b{font-size:13px}.detail-block p{margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}.teacher-note{margin-top:12px}</style></head><body><main class="page"><div class="top"><span class="brand">码上学 · PYTHON CLASSROOM</span><span>${report.demo ? "演示报告 · 示例数据" : "阶段成长记录"}</span></div><header class="hero"><div class="eyebrow">PERSONAL LEARNING REPORT</div><h1>${escapeHtml(title)}</h1><p>每一次尝试都在积累能力。让我们一起看见进步，也找到下一步练习方向。</p><div class="hero-meta"><span>班级：${escapeHtml(report.classroomName)}</span><span>指导老师：${escapeHtml(report.teacherName)}</span><span>统计周期：${date(report.periodStart)} — ${date(report.periodEnd)}</span></div></header><nav class="nav" aria-label="报告目录"><a href="#summary">阶段概览</a><a href="#strengths">值得肯定</a><a href="#mistakes">错题分析</a><a href="#weakness">薄弱点</a><a href="#next">下一步</a></nav><section class="stats" id="summary"><div class="stat"><small>提交练习</small><strong>${stats.submissions} 次</strong></div><div class="stat"><small>涉及题目</small><strong>${stats.attemptedQuestions} 道</strong></div><div class="stat"><small>平均得分</small><strong>${score}</strong></div><div class="stat"><small>待老师复核</small><strong>${stats.needsReviewCount} 份</strong></div></section><section class="section" id="strengths"><div class="section-head"><span>01 / GROWTH</span><h2>值得肯定的进步</h2></div><div class="encourage">${lineBreaks(narrative.encouragement)}</div><div class="highlights" style="margin-top:13px">${narrative.highlights.map((item, index) => `<div class="card"><b>亮点 ${String(index + 1).padStart(2, "0")}</b>${escapeHtml(item)}</div>`).join("")}</div></section><section class="section" id="mistakes"><div class="section-head"><span>02 / REVIEW</span><h2>错题分析</h2></div><p class="lead">根据本阶段低于 60 分的正式作答整理；AI 初判仍可由老师复核。</p><div class="mistakes">${wrongCards}</div></section><section class="section" id="weakness"><div class="section-head"><span>03 / FOCUS</span><h2>需要继续巩固的知识点</h2></div><div class="weakness">${weakCards}</div></section><section class="section" id="next"><div class="section-head"><span>04 / NEXT</span><h2>下一步练习建议</h2></div><div class="steps">${narrative.nextSteps.map((step, index) => `<div class="card"><b>建议 ${String(index + 1).padStart(2, "0")}</b>${escapeHtml(step)}</div>`).join("")}</div></section><footer class="footer">${report.demo ? "这是一份用于预览版式的演示报告，姓名、成绩、作答和分析均为示例数据。" : `报告生成于 ${date(report.generatedAt)}。评分优先采用老师复核结果，其次采用 AI 初判；未评分的作答不计入平均分。报告仅供学习反馈，分享链接请只发送给相关学生及家长。`}</footer></main></body></html>`;
}
