"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown } from "lucide-react";

export type SelectOption = { value: string; label: string; detail?: string };

export default function CustomSelect({ value, options, onChange, placeholder = "请选择", disabled = false, className = "" }: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return <div className={`custom-select ${open ? "is-open" : ""} ${className}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
    <button type="button" className="custom-select-trigger" aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((current) => !current)}>
      <span className={selected ? "" : "custom-select-placeholder"}>{selected?.label ?? placeholder}</span><ChevronDown size={16}/>
    </button>
    {open && <div className="custom-select-menu" role="listbox">
      {options.map((option) => <button type="button" role="option" aria-selected={option.value === value} className={`custom-select-option ${option.value === value ? "selected" : ""}`} key={option.value} onClick={() => { onChange(option.value); setOpen(false); }}>
        <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>{option.value === value && <Check size={16}/>}
      </button>)}
      {options.length === 0 && <div className="custom-select-empty">暂无可选项</div>}
    </div>}
  </div>;
}

export function useConfirmDialog() {
  const [message, setMessage] = useState("");
  const resolveRef = useRef<((answer: boolean) => void) | null>(null);
  function confirm(nextMessage: string) {
    setMessage(nextMessage);
    return new Promise<boolean>((resolve) => { resolveRef.current = resolve; });
  }
  function close(answer: boolean) {
    setMessage(""); resolveRef.current?.(answer); resolveRef.current = null;
  }
  const dialog = message ? <div className="custom-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(false); }}><section className="custom-confirm-dialog" role="alertdialog" aria-modal="true" aria-label="请确认操作"><span className="confirm-dialog-icon"><AlertTriangle size={19}/></span><h2>请确认操作</h2><p>{message}</p><div><button type="button" className="button button-quiet" onClick={() => close(false)}>取消</button><button type="button" className="button button-danger" onClick={() => close(true)}>确认</button></div></section></div> : null;
  return { confirm, dialog };
}
