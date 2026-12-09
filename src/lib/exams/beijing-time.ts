/** Exam dates entered in the teacher UI are wall-clock times in mainland China. */
export function beijingDateTimeToIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("请选择有效的北京时间。");
  const date = new Date(`${value}:00+08:00`);
  if (Number.isNaN(date.getTime())) throw new Error("请选择有效的北京时间。");
  return date.toISOString();
}

export function formatBeijingDateTime(value: string | Date | null) {
  if (!value) return "未设置";
  return `${new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value))}（北京时间）`;
}
