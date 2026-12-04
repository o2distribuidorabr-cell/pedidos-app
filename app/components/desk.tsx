"use client";

/**
 * Peças do layout novo do computador (mesmo estilo dos modelos:
 * Pedidos, Lojas, Financeiro). Só aparência — quem usa passa os próprios
 * dados e funções. Use dentro de um bloco "hidden md:block".
 */

import React, { useState } from "react";

export const deskSelectCls =
  "h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-[16px] text-slate-800 outline-none focus:border-cyan-500";
export const deskInputCls =
  "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-500";
export const deskCardCls = "rounded-2xl border border-slate-100 bg-white p-6 shadow-[0_4px_18px_rgba(15,23,42,0.06)]";
export const deskBtnPrimary =
  "flex h-12 items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 text-[16px] font-semibold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-40";
export const deskBtnOutline =
  "flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-cyan-600 bg-white px-5 text-[16px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-40";
export const deskBtnSecondary =
  "flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-[16px] font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
export const deskBtnDanger =
  "flex h-12 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-5 text-[16px] font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40";
export const deskLink = "font-semibold text-cyan-700 hover:underline disabled:opacity-40";

/* ------------------------------ ícones ------------------------------ */

export function DIcon({ children, className = "h-5 w-5", strokeWidth = 2 }: { children: React.ReactNode; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}

export const dIcons = {
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  download: <><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M4 20h16" /></>,
  upload: <><path d="M12 20V9" /><path d="M7 14l5-5 5 5" /><path d="M4 4h16" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5l-4.5-4.5" /></>,
  box: <><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></>,
  pause: <><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8L3 12z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  truck: <><path d="M3 6h11v10H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v4" /><path d="M12 17.5v.5" /></>,
  money: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M7 12h.01M17 12h.01" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 010 7" /><path d="M18 14.5c2 .6 3.3 2.4 3.8 5.5" /></>,
  doc: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>,
  store: <><path d="M4 9l1.5-5h13L20 9" /><path d="M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 2 3s2-1.3 2-3c0 1.7 1.3 3 3 3s3-1.3 3-3" /><path d="M5 12v8h14v-8" /><path d="M10 20v-5h4v5" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  map: <><path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" /></>,
  layers: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>,
  arrowLeft: <><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></>,
  arrowRight: <><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></>,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronLeft: <path d="M15 6l-6 6 6 6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  dots: null,
} as const;

/* ------------------------------ cabeçalho ------------------------------ */

export function DeskHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { onClick: () => void; label?: string };
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {back ? (
          <button type="button" onClick={back.onClick} title={back.label ?? "Voltar"}
            className="mt-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-slate-100">
            <DIcon className="h-6 w-6" strokeWidth={2.2}>{dIcons.arrowLeft}</DIcon>
          </button>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-slate-900">{title}</h1>
          {subtitle ? <div className="text-[16px] text-slate-500">{subtitle}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">{actions}</div> : null}
    </div>
  );
}

export function DeskRefreshButton({ onClick, loading, disabled }: { onClick: () => void; loading?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title="Atualizar"
      className="grid h-12 w-12 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40">
      <DIcon className={["h-5 w-5", loading ? "animate-spin" : ""].join(" ")}>{dIcons.refresh}</DIcon>
    </button>
  );
}

/* ------------------------------ avisos ------------------------------ */

export function DeskNotice({ tone = "red", children }: { tone?: "red" | "green" | "amber" | "blue"; children: React.ReactNode }) {
  const cls = {
    red: "border-red-200 bg-red-50 text-red-700",
    green: "border-emerald-200 bg-emerald-50 text-emerald-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    blue: "border-cyan-200 bg-cyan-50 text-cyan-800",
  }[tone];
  return <div className={["whitespace-pre-wrap rounded-2xl border px-4 py-3 text-[15px]", cls].join(" ")}>{children}</div>;
}

/* ------------------------------ indicadores ------------------------------ */

export type DeskKpi = {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: React.ReactNode;
  tone?: "cyan" | "green" | "slate" | "amber" | "red" | "violet" | "blue";
  onClick?: () => void;
  valueClass?: string;
  active?: boolean;
};

const KPI_TONE: Record<NonNullable<DeskKpi["tone"]>, string> = {
  cyan: "bg-cyan-50 text-cyan-700",
  green: "bg-emerald-50 text-emerald-600",
  slate: "bg-slate-100 text-slate-600",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
  violet: "bg-violet-50 text-violet-600",
  blue: "bg-sky-50 text-sky-600",
};

export function DeskKpis({ items, cols }: { items: DeskKpi[]; cols?: number }) {
  const n = cols ?? items.length;
  const compact = n >= 4;
  const grid = n >= 5 ? "grid-cols-3 2xl:grid-cols-5" : n === 4 ? "grid-cols-2 xl:grid-cols-4" : n === 3 ? "grid-cols-3" : n === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <div className={["grid gap-4", grid].join(" ")}>
      {items.map((k) => {
        const v = typeof k.value === "string" ? k.value : "";
        const size = v.length > 13 ? "text-[20px] 2xl:text-[24px]" : v.length > 10 ? "text-[22px] 2xl:text-[26px]" : "text-[26px] 2xl:text-[30px]";
        const inner = (
          <>
            <div className={["grid shrink-0 place-items-center rounded-2xl", compact ? "h-12 w-12" : "h-14 w-14", KPI_TONE[k.tone ?? "cyan"]].join(" ")}>
              <DIcon className={compact ? "h-6 w-6" : "h-7 w-7"} strokeWidth={1.8}>{k.icon}</DIcon>
            </div>
            <div className="min-w-0 text-left">
              <div className="text-[15px] font-medium leading-snug text-slate-700">{k.label}</div>
              <div className={["whitespace-nowrap font-extrabold leading-tight", k.valueClass ?? "text-slate-900", size].join(" ")}>{k.value}</div>
              {k.sub ? <div className="truncate text-[13px] text-slate-500">{k.sub}</div> : null}
            </div>
          </>
        );
        const base = ["flex items-center rounded-2xl border bg-white py-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]", compact ? "gap-3 px-4" : "gap-4 px-5"].join(" ");
        return k.onClick ? (
          <button key={k.label} type="button" onClick={k.onClick}
            className={[base, k.active ? "border-cyan-400 ring-2 ring-cyan-100" : "border-slate-100 hover:border-cyan-200"].join(" ")}>
            {inner}
          </button>
        ) : (
          <div key={k.label} className={[base, "border-slate-100"].join(" ")}>{inner}</div>
        );
      })}
    </div>
  );
}

/* ------------------------------ cartão / seção ------------------------------ */

export function DeskCard({
  title,
  subtitle,
  right,
  children,
  className = "",
  pad = "p-6",
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  pad?: string;
}) {
  return (
    <div className={["rounded-2xl border border-slate-100 bg-white shadow-[0_4px_18px_rgba(15,23,42,0.06)]", pad, className].join(" ")}>
      {title || subtitle || right ? (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-[260px] flex-1">
            {title ? <div className="text-[22px] font-bold tracking-[-0.01em] text-slate-900">{title}</div> : null}
            {subtitle ? <div className="mt-0.5 text-[15px] text-slate-500">{subtitle}</div> : null}
          </div>
          {right ? <div className="ml-auto flex flex-wrap items-center justify-end gap-3">{right}</div> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function DeskField({ label, req, hint, children }: { label: string; req?: boolean; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-semibold text-slate-800">
        {label}
        {req ? <span className="text-red-500"> *</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[13px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function DeskSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
      <DIcon className="h-5 w-5 shrink-0">{dIcons.search}</DIcon>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400" />
    </label>
  );
}

/* ------------------------------ abas ------------------------------ */

export function DeskTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: Array<{ id: T; label: string; count?: number }> }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" onClick={() => onChange(t.id)}
            className={["-mb-px flex items-center gap-2 border-b-[3px] px-4 pb-3 pt-2 text-[16px] transition",
              on ? "border-cyan-600 font-bold text-cyan-700" : "border-transparent font-medium text-slate-600 hover:text-slate-900"].join(" ")}>
            {t.label}
            {t.count != null ? (
              <span className={["rounded-full px-2 py-0.5 text-[13px] font-semibold", on ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-600"].join(" ")}>{t.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------ tabela ------------------------------ */

export const deskThCls = "px-3 py-3 first:rounded-l-xl last:rounded-r-xl";
export const deskTdCls = "px-3 py-3";
export const deskTrCls = "border-b border-slate-100 hover:bg-slate-50/70";

export function DeskTable({ headers, children, minWidth = 760 }: { headers: React.ReactNode[]; children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[15px]" style={{ minWidth }}>
        <thead>
          <tr className="bg-slate-100 text-left text-[14px] font-semibold text-slate-700">
            {headers.map((h, i) => <th key={i} className={deskThCls}>{h}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function DeskEmpty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-[15px] text-slate-500">{children}</div>;
}

export type DeskPillTone = "green" | "amber" | "red" | "blue" | "violet" | "slate" | "cyan";
const PILL: Record<DeskPillTone, string> = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-700",
  blue: "bg-sky-50 text-sky-700",
  violet: "bg-violet-50 text-violet-700",
  slate: "bg-slate-100 text-slate-600",
  cyan: "bg-cyan-50 text-cyan-700",
};
export function DeskPill({ tone, children }: { tone: DeskPillTone; children: React.ReactNode }) {
  return <span className={["inline-block whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold", PILL[tone]].join(" ")}>{children}</span>;
}

/* ------------------------------ menu ⋯ ------------------------------ */

export type DeskMenuItem = { label: string; onClick: () => void; disabled?: boolean; tone?: "danger" | "warn" | "ok" };

export function DeskRowMenu({ items }: { items: DeskMenuItem[] }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  return (
    <div className="relative">
      <button type="button" title="Mais ações"
        onClick={(e) => {
          const rc = e.currentTarget.getBoundingClientRect();
          const below = window.innerHeight - rc.bottom - 12;
          const need = 12 + items.length * 44;
          setPos((p) => (p ? null : below >= need || below >= rc.top ? { top: rc.bottom + 4, right: window.innerWidth - rc.right } : { bottom: window.innerHeight - rc.top + 4, right: window.innerWidth - rc.right }));
        }}
        className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {pos ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} onWheel={() => setPos(null)} />
          <div className="fixed z-50 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-left shadow-xl" style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}>
            {items.map((it) => (
              <button key={it.label} type="button" disabled={it.disabled} onClick={() => { setPos(null); it.onClick(); }}
                className={["block w-full px-4 py-2.5 text-left text-[15px] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40",
                  it.tone === "danger" ? "font-semibold text-red-600" : it.tone === "warn" ? "text-amber-700" : it.tone === "ok" ? "text-emerald-700" : "text-slate-800"].join(" ")}>
                {it.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------ paginação ------------------------------ */

export function DeskPager({ page, pages, total, shown, label, onPage }: { page: number; pages: number; total: number; shown: number; label: string; onPage: (p: number) => void }) {
  if (total === 0) return null;
  const nums: number[] = [];
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  for (let i = start; i <= Math.min(pages, start + 4); i++) nums.push(i);
  return (
    <div className="mt-4 flex items-center justify-between gap-4">
      <div className="text-[15px] text-slate-600">Exibindo {shown} de {total} {label}</div>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}
            className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <DIcon className="h-4 w-4">{dIcons.chevronLeft}</DIcon>
          </button>
          {nums.map((n) => (
            <button key={n} type="button" onClick={() => onPage(n)}
              className={["grid h-10 min-w-10 place-items-center rounded-lg px-3 text-[15px] font-semibold",
                n === page ? "bg-cyan-600 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"].join(" ")}>
              {n}
            </button>
          ))}
          <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}
            className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <DIcon className="h-4 w-4">{dIcons.chevronRight}</DIcon>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Divide a lista em páginas: devolve as linhas da página e o total de páginas. */
export function deskPaginate<T>(list: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const safe = Math.min(Math.max(1, page), pages);
  return { pages, page: safe, rows: list.slice((safe - 1) * size, safe * size) };
}

/* ------------------------------ barra fixa embaixo ------------------------------ */

export function DeskBottomBar({ left, children }: { left?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-[272px]">
      <div className="flex items-center justify-between gap-3 py-3 pl-8 pr-24">
        <div className="text-[15px] text-slate-600">{left}</div>
        <div className="flex items-center gap-3">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------ janela (modal) ------------------------------ */

export function DeskModal({ open, onClose, title, subtitle, children, footer, width = 560 }: {
  open: boolean; onClose: () => void; title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: number;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-6" onClick={onClose}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white shadow-2xl" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 pb-4 pt-5">
          <div>
            <div className="text-[22px] font-bold text-slate-900">{title}</div>
            {subtitle ? <div className="mt-0.5 text-[15px] text-slate-500">{subtitle}</div> : null}
          </div>
          <button type="button" onClick={onClose} title="Fechar" className="grid h-10 w-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100">
            <DIcon className="h-5 w-5"><path d="M6 6l12 12M18 6L6 18" /></DIcon>
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer ? <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}
