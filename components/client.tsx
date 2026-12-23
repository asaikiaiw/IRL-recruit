"use client";
import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { X, ChevronUp, ChevronDown } from "lucide-react";
import { Button, Empty, Input, Select } from "./ui";
import type { Result } from "@/lib/types";

type Toast = { id: number; text: string; bad: boolean };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = (text: string, bad = false) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div role="status" className="fixed bottom-4 right-4 z-[60] space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className={`max-w-sm rounded-lg px-4 py-3 text-sm text-white shadow-lg ${t.bad ? "bg-red-600" : "bg-neutral-800"}`}>{t.text}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

// Runs a server action, shows the outcome as a toast, and tracks the pending state.
export function useAction() {
  const toast = useToast();
  const [pending, start] = useTransition();
  function run<T>(action: () => Promise<Result<T>>, success: string | null, after?: (data: T) => void) {
    start(async () => {
      const r = await action();
      if (!r.ok) return toast(r.error, true);
      if (success) toast(success);
      after?.(r.data as T);
    });
  }
  return { run, pending };
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className={`max-h-[90vh] w-full overflow-y-auto rounded-xl bg-white p-5 shadow-xl ${wide ? "max-w-3xl" : "max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type Column<T> = { label: string; nowrap?: boolean; breakAnywhere?: boolean; value: (r: T) => string | number | Date | null; render?: (r: T) => ReactNode };
export type Filter<T> = { label: string; value: (r: T) => string };

// Search, filter, sort, paginate and (optionally) select rows.
export function DataTable<T>({ rows, columns, rowKey, filters = [], dateFilter, search = true, selected, onSelect, toolbar, pageSize = 10, empty = "Nothing to show yet.", fit = false }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; filters?: Filter<T>[]; dateFilter?: { label: string; value: (r: T) => Date | string | null }; search?: boolean; fit?: boolean; // fit: wrap text instead of scrolling sideways
  selected?: Set<string>; onSelect?: (s: Set<string>) => void; toolbar?: ReactNode; pageSize?: number; empty?: string;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // The day of a date in the viewer's own time zone, as yyyy-mm-dd, so it compares with the date inputs.
  const day = (v: Date | string | null) => {
    if (!v) return "";
    const d = new Date(v);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const q = query.trim().toLowerCase();
  const digits = q.replace(/[\s+()-]/g, "");
  let shown = rows.filter((r) =>
    filters.every((f, i) => !picked[i] || f.value(r) === picked[i]) &&
    (!dateFilter || (!from && !to) || (() => { const d = day(dateFilter.value(r)); return !!d && (!from || d >= from) && (!to || d <= to); })()) &&
    (!q || columns.some((c) => {
      const v = c.value(r);
      if (v === null || v instanceof Date) return false;
      const s = String(v).toLowerCase();
      // Lets "9000010001" find "+91 90000 10001".
      return s.includes(q) || (/^\d{4,}$/.test(digits) && s.replace(/[\s+()-]/g, "").includes(digits));
    })));
  if (sort) {
    const get = columns[sort.i].value;
    shown = [...shown].sort((a, b) => {
      const x = get(a) ?? "", y = get(b) ?? "";
      return sort.dir * (typeof x === "string" ? x.localeCompare(String(y), undefined, { numeric: true }) : Number(x) - Number(y));
    });
  }
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * pageSize, (at + 1) * pageSize);
  const allSelected = shown.length > 0 && shown.every((r) => selected?.has(rowKey(r)));

  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(selected);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    onSelect?.(next);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {search && <Input aria-label="Search" placeholder="Search…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} className="!w-full sm:!w-64" />}
        {filters.map((f, i) => (
          <Select key={f.label} aria-label={f.label} value={picked[i] ?? ""} className="!w-auto"
            onChange={(e) => { const n = [...picked]; n[i] = e.target.value; setPicked(n); setPage(0); }}>
            <option value="">{f.label}: All</option>
            {[...new Set(rows.map(f.value))].filter(Boolean).sort().map((o) => <option key={o}>{o}</option>)}
          </Select>
        ))}
        {dateFilter && (
          <span className="flex flex-wrap items-center gap-1 text-xs text-slate-500" data-testid="date-filter">
            {dateFilter.label}
            <Input type="date" aria-label={`${dateFilter.label} from`} value={from} max={to || undefined} className="!w-auto" onChange={(e) => { setFrom(e.target.value); setPage(0); }} />
            to
            <Input type="date" aria-label={`${dateFilter.label} to`} value={to} min={from || undefined} className="!w-auto" onChange={(e) => { setTo(e.target.value); setPage(0); }} />
            {(from || to) && <button type="button" className="font-medium text-blue-700 hover:underline" onClick={() => { setFrom(""); setTo(""); setPage(0); }}>Clear</button>}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">{toolbar}</div>
      </div>
      <div className={`${fit ? "overflow-hidden" : "overflow-x-auto"} rounded-lg border border-slate-200`}>
        <table className={`w-full text-left ${fit ? "text-xs" : "text-sm"}`}>
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {onSelect && <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Select all" checked={allSelected} onChange={(e) => toggle(shown.map(rowKey), e.target.checked)} /></th>}
              {columns.map((c, i) => (
                <th key={c.label} className={`${fit ? "px-1.5 align-top" : "whitespace-nowrap px-3"} py-2 font-semibold`} aria-sort={sort?.i === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  {c.label && <button className="inline-flex items-center gap-1" onClick={() => setSort({ i, dir: sort?.i === i && sort.dir === 1 ? -1 : 1 })}>
                    {c.label}{sort?.i === i && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
                  </button>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {slice.map((r) => (
              <tr key={rowKey(r)} className="hover:bg-slate-50">
                {onSelect && <td className="px-3 py-2"><input type="checkbox" aria-label="Select row" checked={selected?.has(rowKey(r)) ?? false} onChange={(e) => toggle([rowKey(r)], e.target.checked)} /></td>}
                {columns.map((c) => <td key={c.label} className={fit && !c.nowrap ? `px-1.5 py-2 [&_span]:!whitespace-normal ${c.breakAnywhere ? "[overflow-wrap:anywhere]" : "break-words"}` : fit ? "whitespace-nowrap px-1.5 py-2" : "whitespace-nowrap px-3 py-2"}>{c.render ? c.render(r) : String(c.value(r) ?? "—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!slice.length && <Empty>{q || picked.some(Boolean) || from || to ? "No matching records." : empty}</Empty>}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
        <span>{shown.length} record{shown.length === 1 ? "" : "s"}{selected?.size ? ` · ${selected.size} selected` : ""}</span>
        <span className="flex items-center gap-2">
          <Button variant="secondary" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button>
          Page {at + 1} of {pages}
          <Button variant="secondary" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
        </span>
      </div>
    </div>
  );
}
