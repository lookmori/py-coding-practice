"use client";

import { useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";

const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDate = (value: string) => {
  if (!value) return null;
  const [day, time = "09:00"] = value.split("T");
  const [year, month, date] = day.split("-").map(Number);
  const [hour = 9, minute = 0] = time.split(":").map(Number);
  return new Date(year, month - 1, date, hour, minute);
};

export default function CustomDateTimePicker({ value, onChange, placeholder = "选择日期和时间" }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  const selected = parseDate(value);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => selected ?? new Date());
  const hour = selected?.getHours() ?? 9;
  const minute = selected?.getMinutes() ?? 0;
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (firstDay.getDay() + 6) % 7;
  const today = new Date();
  function update(date: Date, nextHour = hour, nextMinute = minute) {
    onChange(`${dateKey(date)}T${pad(nextHour)}:${pad(nextMinute)}`);
  }
  function chooseDay(day: number) {
    const date = new Date(month.getFullYear(), month.getMonth(), day);
    update(date);
  }
  function changeTime(part: "hour" | "minute", raw: string) {
    const parsed = Number(raw.replace(/\D/g, "").slice(0, 2));
    const nextHour = part === "hour" ? Math.min(23, parsed || 0) : hour;
    const nextMinute = part === "minute" ? Math.min(59, parsed || 0) : minute;
    const date = selected ?? new Date(month.getFullYear(), month.getMonth(), 1);
    update(date, nextHour, nextMinute);
  }
  const display = selected ? `${selected.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "short" })} · ${pad(hour)}:${pad(minute)}` : "";
  return <div className={`custom-datetime ${open ? "is-open" : ""}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
    <button type="button" className="custom-datetime-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open && selected) setMonth(selected); setOpen((current) => !current); }}>
      <CalendarDays size={16}/><span className={selected ? "" : "custom-datetime-placeholder"}>{display || placeholder}</span><ChevronDown size={15}/>
    </button>
    {open && <div className="custom-calendar" role="dialog" aria-label="选择考试截止时间">
      <div className="calendar-month"><button type="button" aria-label="上个月" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16}/></button><strong>{month.toLocaleDateString("zh-CN", { year: "numeric", month: "long" })}</strong><button type="button" aria-label="下个月" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16}/></button></div>
      <div className="calendar-grid calendar-weekdays">{"一二三四五六日".split("").map((day) => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid calendar-days">{Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />)}{Array.from({ length: daysInMonth }, (_, index) => { const day = index + 1; const date = new Date(month.getFullYear(), month.getMonth(), day); const active = selected && dateKey(date) === dateKey(selected); const isToday = dateKey(date) === dateKey(today); return <button type="button" key={day} className={`${active ? "active" : ""} ${isToday ? "today" : ""}`} aria-pressed={Boolean(active)} onClick={() => chooseDay(day)}>{day}</button>; })}</div>
      <div className="calendar-time"><span><Clock3 size={15}/> 时间</span><label><input aria-label="小时" inputMode="numeric" value={pad(hour)} onChange={(event) => changeTime("hour", event.target.value)}/><small>时</small></label><b>:</b><label><input aria-label="分钟" inputMode="numeric" value={pad(minute)} onChange={(event) => changeTime("minute", event.target.value)}/><small>分</small></label><button type="button" onClick={() => { if (selected) update(selected); else chooseDay(today.getDate()); setOpen(false); }}>完成</button></div>
    </div>}
  </div>;
}
