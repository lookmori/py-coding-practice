import { renderStudentFeedbackHtml, type StudentFeedbackReport } from "@/lib/reports/student-feedback";

const demo: StudentFeedbackReport = {
  demo: true,
  studentName: "演示同学",
  classroomName: "Python 入门班",
  teacherName: "演示老师",
  periodDays: 30,
  periodStart: "2026-09-29T00:00:00.000Z",
  periodEnd: "2026-10-28T23:59:59.000Z",
  generatedAt: "2026-10-29T00:00:00.000Z",
  stats: { submissions: 12, attemptedQuestions: 10, averageScore: 82, correctCount: 7, needsReviewCount: 1 },
  narrative: {
    encouragement: "这段时间你完成了多道 Python 练习，已经能把循环、变量和条件判断组合起来解决问题。遇到不熟悉的题目时，先拆解目标、再逐步验证代码，你的思路会越来越清楚。一次错误只是发现新线索的机会，继续保持尝试。",
    highlights: [
      "在重复计算类题目中，能够主动使用循环减少重复代码。",
      "大部分题目已经注意到输入与输出的要求，解题过程更有条理。",
      "经过练习，对变量的更新顺序和打印位置有了更清晰的认识。",
    ],
    weakPoints: [
      { title: "循环边界与结束条件", evidence: "倒数计时题遗漏了结束值，说明循环何时停止还需要巩固。", advice: "先列出变量每次循环前后的值，检查起点和终点是否都被包含。" },
      { title: "条件判断的覆盖范围", evidence: "奇偶筛选题中，部分数字没有进入预期分支。", advice: "用最小值、最大值和一个中间值分别代入条件，检查每条路径。" },
    ],
    nextSteps: [
      "用纸笔模拟两道 while 循环题，逐行记录变量变化，再运行代码核对。",
      "完成两道带边界值的条件判断题，重点检查等号和输出格式。",
      "提交前自己设计一组普通输入和一组边界输入，确认程序都能满足题意。",
    ],
  },
  mistakes: [
    { title: "倒数计时", score: 45, submittedAt: "2026-10-22T08:30:00.000Z", diagnosis: "题目要求从 5 倒数到 1，再输出“发射！”。当前循环在变量到达 1 时提前结束，因此最后一个数字没有出现。\n建议先检查循环条件是否包含终点值，再确认变量是在输出前还是输出后更新。", teacherFeedback: "先画一个变量变化表，找出数字 1 被跳过的那一步。" },
    { title: "偶数筛选", score: 55, submittedAt: "2026-10-25T09:15:00.000Z", diagnosis: "题目要求输出指定范围内的偶数。当前判断只覆盖了部分数字，导致结果不完整。\n可以从范围的起点开始，逐个代入条件，确认哪些数字应该被输出。", teacherFeedback: null },
  ],
};

export function GET(request: Request) {
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(renderStudentFeedbackHtml(demo), { headers: {
    "content-type": "text/html; charset=utf-8",
    "content-disposition": download ? "attachment; filename=student-feedback-demo.html" : "inline",
    "cache-control": "public, max-age=3600",
    "x-robots-tag": "noindex, nofollow",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  } });
}
