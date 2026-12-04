"use client";

/* Peças visuais das telas de celular do administrativo (layout de app).
   Só aparência: quem usa passa os próprios dados e funções. */

export function shortCode(id: string) {
  return `#${(id || "").replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

export function MSvg({ children, className = "h-5 w-5" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}

export const MIconSearch = () => (
  <MSvg className="h-6 w-6">
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5l-4.5-4.5" />
  </MSvg>
);
export const MIconFilter = () => (
  <MSvg className="h-6 w-6">
    <path d="M4 6h16M4 12h16M4 18h16" />
    <circle cx="9" cy="6" r="2" fill="white" />
    <circle cx="15" cy="12" r="2" fill="white" />
    <circle cx="9" cy="18" r="2" fill="white" />
  </MSvg>
);
export const MIconChevronRight = () => (
  <MSvg className="h-4 w-4">
    <path d="M9 6l6 6-6 6" />
  </MSvg>
);
export const MIconBag = () => (
  <MSvg className="h-[22px] w-[22px]">
    <path d="M5 8h14l-1 12H6z" />
    <path d="M9 8V6.5a3 3 0 016 0V8" />
  </MSvg>
);
export const MIconTruck = () => (
  <MSvg className="h-[22px] w-[22px]">
    <path d="M2 6h11v10H2zM13 10h4l4 4v2h-8" />
    <circle cx="6" cy="18" r="1.8" />
    <circle cx="17" cy="18" r="1.8" />
  </MSvg>
);
export const MIconUser = () => (
  <MSvg className="h-[22px] w-[22px]">
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20a7 7 0 0114 0" />
  </MSvg>
);
export const MIconCalendar = () => (
  <MSvg className="h-[22px] w-[22px]">
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </MSvg>
);
export const MIconBox = () => (
  <MSvg className="h-[22px] w-[22px]">
    <path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
    <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
  </MSvg>
);
export const MIconRefresh = () => (
  <MSvg className="h-5 w-5">
    <path d="M20 11a8 8 0 10-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </MSvg>
);
export const MIconDots = () => (
  <MSvg className="h-6 w-6">
    <circle cx="5" cy="12" r="1.3" fill="currentColor" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    <circle cx="19" cy="12" r="1.3" fill="currentColor" />
  </MSvg>
);

export type MTone = "blue" | "amber" | "violet" | "green" | "yellow" | "red" | "slate";

export function MPill({ tone, children }: { tone: MTone; children: React.ReactNode }) {
  const t = {
    blue: "bg-sky-50 text-cyan-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
    green: "bg-green-50 text-green-700",
    yellow: "bg-yellow-50 text-yellow-700",
    red: "bg-red-50 text-red-600",
    slate: "bg-slate-100 text-slate-600",
  }[tone];
  return <span className={`inline-flex items-center rounded-lg px-3 py-1 text-[14px] font-semibold ${t}`}>{children}</span>;
}

export function MSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-slate-950/40 md:hidden" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-white px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-3 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
        <div className="mb-3 text-[17px] font-bold text-slate-900">{title}</div>
        {children}
      </div>
    </div>
  );
}

export function MSheetButton({ children, onClick, danger, disabled }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "flex w-full items-center justify-between rounded-xl px-3 py-3.5 text-left text-[16px] font-medium transition active:bg-slate-100 disabled:opacity-40",
        danger ? "text-red-600" : "text-slate-800",
      ].join(" ")}
    >
      {children}
      <span className="text-slate-300">
        <MIconChevronRight />
      </span>
    </button>
  );
}

export function MChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "rounded-full border px-4 py-2 text-[14px] font-semibold transition",
        active ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-200 bg-white text-slate-700",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

export function MSectionLabel({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return <div className={[first ? "" : "mt-5", "text-[13px] font-semibold uppercase tracking-wide text-slate-400"].join(" ")}>{children}</div>;
}

/* Caixa cinza de resumo com 3 números lado a lado */
/* valores longos (ex.: R$ 5.016,30) ficam menores para caber sem cortar */
function mSummarySize(v: React.ReactNode) {
  const n = typeof v === "string" || typeof v === "number" ? String(v).length : 0;
  if (n > 10) return "text-[16px]";
  if (n > 7) return "text-[20px]";
  if (n > 5) return "text-[24px]";
  return "text-[28px]";
}

export function MSummary({ items }: { items: Array<{ label: string; value: React.ReactNode; danger?: boolean }> }) {
  return (
    <div className="grid grid-cols-3 rounded-2xl bg-slate-100/70 py-4">
      {items.map((it, i) => (
        <div key={it.label} className={["min-w-0 px-3", i > 0 ? "border-l border-slate-200" : ""].join(" ")}>
          <div className="truncate text-[14px] text-slate-600">{it.label}</div>
          <div className={["mt-1.5 truncate font-bold leading-none tracking-[-0.02em]", mSummarySize(it.value), it.danger ? "text-red-600" : "text-slate-900"].join(" ")}>
            {it.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/* Barra de busca + botão de filtros */
export function MSearchBar({
  value,
  onChange,
  placeholder,
  onFilter,
  filtersOn,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onFilter?: () => void;
  filtersOn?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <label className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
        <MIconSearch />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
        />
      </label>
      {onFilter ? (
        <button
          type="button"
          onClick={onFilter}
          title="Filtros"
          className={[
            "relative grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl border shadow-sm transition",
            filtersOn ? "border-cyan-600 bg-cyan-50 text-cyan-700" : "border-slate-200 bg-white text-cyan-700",
          ].join(" ")}
        >
          <MIconFilter />
          {filtersOn ? <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-cyan-600" /> : null}
        </button>
      ) : null}
    </div>
  );
}

/* Abas com contador */
export function MTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid border-b border-slate-200" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            onClick={() => onChange(t.value)}
            className={[
              "relative flex items-center justify-center gap-2 pb-3.5 pt-1 text-[17px] font-semibold",
              active ? "text-cyan-700" : "text-slate-500",
            ].join(" ")}
          >
            {t.label}
            {typeof t.count === "number" ? (
              <span
                className={[
                  "grid h-7 min-w-7 place-items-center rounded-full px-2 text-[14px] font-bold",
                  active ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-500",
                ].join(" ")}
              >
                {t.count}
              </span>
            ) : null}
            {active ? <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-cyan-600" /> : null}
          </button>
        );
      })}
    </div>
  );
}

/* Botão principal (azul) e secundário (branco) dos cartões */
export function MActionButton({
  children,
  onClick,
  disabled,
  solid = true,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  disabled?: boolean;
  solid?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        "flex h-[50px] w-full items-center justify-center gap-1.5 rounded-xl text-[17px] font-bold transition disabled:opacity-50",
        solid
          ? "bg-gradient-to-b from-cyan-600 to-cyan-700 text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] active:from-cyan-700"
          : "border border-slate-200 bg-white text-slate-700",
        className,
      ].join(" ")}
    >
      {children}
    </button>
  );
}

/* Botõezinhos redondos de atalho (ex.: Atualizar, Mapa) */
export function MQuickButton({ children, onClick, disabled }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-[14px] font-semibold text-slate-700 shadow-sm transition active:bg-slate-100 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export const mCardClass = "rounded-[22px] border border-slate-100 bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.06)]";
