"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

export function usePagedSearch<T>(items: T[], searchableText: (item: T) => string, pageSize = 8) {
  const [query, setQueryState] = useState("");
  const [page, setPage] = useState(1);
  const normalized = query.trim().toLocaleLowerCase();
  const filtered = normalized ? items.filter((item) => searchableText(item).toLocaleLowerCase().includes(normalized)) : items;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  return {
    query,
    setQuery(value: string) { setQueryState(value); setPage(1); },
    page: currentPage,
    setPage,
    pageCount,
    filteredCount: filtered.length,
    pageItems: filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    pageSize,
  };
}

export function ListSearch({ value, onChange, placeholder, count }: { value: string; onChange: (value: string) => void; placeholder: string; count?: number }) {
  return <div className="list-search-row"><label className="list-search"><Search size={15}/><input type="text" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder}/></label>{count !== undefined && <span className="list-search-count">{count} 项结果</span>}</div>;
}

export function ListPagination({ page, pageCount, total, pageSize, onPageChange }: { page: number; pageCount: number; total: number; pageSize: number; onPageChange: (page: number) => void }) {
  if (total <= pageSize) return null;
  return <nav className="list-pagination" aria-label="列表分页"><span>显示 {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} 项，共 {total} 项</span><div><button type="button" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1}><ChevronLeft size={15}/>上一页</button><strong>{page} / {pageCount}</strong><button type="button" onClick={() => onPageChange(Math.min(pageCount, page + 1))} disabled={page >= pageCount}>下一页<ChevronRight size={15}/></button></div></nav>;
}
