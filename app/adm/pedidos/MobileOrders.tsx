"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

/* Tela de pedidos do administrativo no celular (layout de app).
   No computador a página continua usando o layout original. */

type Logistic = "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE";
export type MobileTab = Logistic;

export type MobileOrder = {
  id: string;
  created_at: string;
  status: string;
  logistic_status: Logistic | null;
  is_paid: boolean | null;
  payment_method: "PIX" | "CARTAO" | "BOLETO" | null;
  delivery_mode: "RETIRADA" | "FRETE" | null;
  freight_fee: number | null;
  store_name: string | null;
  total_with_freight: number;
  due_date: string | null;
  parent_order_id?: string | null;
  is_split_child?: boolean | null;
};

const STATUS_OPTIONS = [
  { value: "draft", label: "Rascunho" },
  { value: "submitted", label: "Enviado" },
  { value: "approved", label: "Aprovado" },
  { value: "rejected", label: "Recusado" },
];

const TAB_LABEL: Record<Logistic, string> = {
  RECEBIDO: "Recebidos",
  EM_SEPARACAO: "Separação",
  SAIU_PARA_ENTREGA: "Em rota",
  ENTREGUE: "Entregues",
};

const LIST_LABEL: Record<Logistic, string> = {
  RECEBIDO: "recebido",
  EM_SEPARACAO: "em separação",
  SAIU_PARA_ENTREGA: "em rota",
  ENTREGUE: "entregue",
};

type PayFilter = "all" | "paid" | "unpaid" | "overdue";
type DeliveryFilter = "all" | "FRETE" | "RETIRADA";

/* ---------------- utilidades ---------------- */

function brl(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function shortDate(v: string) {
  const d = new Date(v);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm} às ${hh}:${mi}`;
}

function todayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isOverdue(o: MobileOrder) {
  return !o.is_paid && !!o.due_date && o.due_date < todayYMD();
}

function payMethodLabel(m: MobileOrder["payment_method"]) {
  if (m === "PIX") return "Pix";
  if (m === "CARTAO") return "Cartão";
  if (m === "BOLETO") return "Boleto";
  return null;
}

export function orderCode(id: string) {
  return "#" + id.replace(/-/g, "").slice(0, 6).toUpperCase();
}

/* ---------------- ícones ---------------- */

function Svg({ children, className = "h-5 w-5" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}
const IconSearch = () => (
  <Svg className="h-6 w-6">
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5l-4.5-4.5" />
  </Svg>
);
const IconFilter = () => (
  <Svg className="h-6 w-6">
    <path d="M4 6h16M4 12h16M4 18h16" />
    <circle cx="9" cy="6" r="2" fill="white" />
    <circle cx="15" cy="12" r="2" fill="white" />
    <circle cx="9" cy="18" r="2" fill="white" />
  </Svg>
);
const IconChevronDown = () => (
  <Svg className="h-4 w-4">
    <path d="M6 9l6 6 6-6" />
  </Svg>
);
const IconChevronRight = () => (
  <Svg className="h-4 w-4">
    <path d="M9 6l6 6-6 6" />
  </Svg>
);
const IconBag = () => (
  <Svg className="h-[22px] w-[22px]">
    <path d="M5 8h14l-1 12H6z" />
    <path d="M9 8V6.5a3 3 0 016 0V8" />
  </Svg>
);
const IconTruck = () => (
  <Svg className="h-[22px] w-[22px]">
    <path d="M2 6h11v10H2zM13 10h4l4 4v2h-8" />
    <circle cx="6" cy="18" r="1.8" />
    <circle cx="17" cy="18" r="1.8" />
  </Svg>
);
const IconDots = () => (
  <Svg className="h-6 w-6">
    <circle cx="5" cy="12" r="1.3" fill="currentColor" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    <circle cx="19" cy="12" r="1.3" fill="currentColor" />
  </Svg>
);

/* ---------------- peças ---------------- */

function Pill({ tone, children }: { tone: "blue" | "amber" | "violet" | "green" | "yellow" | "red" | "slate"; children: React.ReactNode }) {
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

function logisticPill(s: Logistic | null) {
  switch (s ?? "RECEBIDO") {
    case "EM_SEPARACAO":
      return <Pill tone="amber">Em separação</Pill>;
    case "SAIU_PARA_ENTREGA":
      return <Pill tone="violet">Saiu para entrega</Pill>;
    case "ENTREGUE":
      return <Pill tone="green">Entregue</Pill>;
    default:
      return <Pill tone="blue">Recebido</Pill>;
  }
}

function paymentPill(o: MobileOrder) {
  const m = payMethodLabel(o.payment_method);
  const suffix = m ? ` · ${m}` : "";
  if (o.is_paid) return <Pill tone="green">Pago{suffix}</Pill>;
  if (isOverdue(o)) return <Pill tone="red">Vencido{suffix}</Pill>;
  return <Pill tone="yellow">Não pago{suffix}</Pill>;
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-slate-950/40" onClick={onClose}>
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

function SheetButton({ children, onClick, danger, disabled }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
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
        <IconChevronRight />
      </span>
    </button>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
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

/* ---------------- tela ---------------- */

export default function MobileOrders({
  loading,
  tab,
  setTab,
  counts,
  list,
  q,
  setQ,
  saving,
  selected,
  toggleSelect,
  clearSelection,
  deleteSelected,
  deleting,
  onReload,
  onStartSeparation,
  onDispatch,
  onTogglePaid,
  onUpdate,
}: {
  loading: boolean;
  tab: MobileTab;
  setTab: (t: MobileTab) => void;
  counts: Record<MobileTab, number>;
  list: MobileOrder[];
  q: string;
  setQ: (v: string) => void;
  saving: boolean;
  selected: Set<string>;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  deleteSelected: () => void;
  deleting: boolean;
  onReload: () => void;
  onStartSeparation: (o: MobileOrder) => void;
  onDispatch: (o: MobileOrder) => void;
  onTogglePaid: (o: MobileOrder) => void;
  onUpdate: (id: string, patch: { status?: string; due_date?: string | null; logistic_status?: Logistic }) => void;
}) {
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>("all");
  const [selecting, setSelecting] = useState(false);
  const [actionOrder, setActionOrder] = useState<MobileOrder | null>(null);

  const shown = useMemo(
    () =>
      list.filter((o) => {
        if (payFilter === "paid" && !o.is_paid) return false;
        if (payFilter === "unpaid" && o.is_paid) return false;
        if (payFilter === "overdue" && !isOverdue(o)) return false;
        if (deliveryFilter !== "all" && o.delivery_mode !== deliveryFilter) return false;
        return true;
      }),
    [list, payFilter, deliveryFilter]
  );

  const total = shown.reduce((acc, o) => acc + (Number(o.total_with_freight) || 0), 0);
  const overdue = shown.filter(isOverdue).length;
  const filtersOn = payFilter !== "all" || deliveryFilter !== "all";
  const inMore = tab === "SAIU_PARA_ENTREGA" || tab === "ENTREGUE";

  function changeTab(t: MobileTab) {
    setTab(t);
    setMoreOpen(false);
    setSelecting(false);
  }

  function stopSelecting() {
    setSelecting(false);
    clearSelection();
  }

  function primaryAction(o: MobileOrder) {
    const s = o.logistic_status ?? "RECEBIDO";
    if (s === "RECEBIDO") {
      return { label: "Iniciar separação", run: () => onStartSeparation(o), solid: true };
    }
    if (s === "EM_SEPARACAO") {
      if (o.delivery_mode === "RETIRADA") {
        return { label: "Ir para expedição", run: () => router.push(`/adm/expedicao/pedido/${o.id}`), solid: true };
      }
      return { label: "Saída para entrega", run: () => onDispatch(o), solid: true };
    }
    if (s === "SAIU_PARA_ENTREGA") {
      return { label: "Acompanhar entrega", run: () => router.push(`/adm/logistica/${o.id}`), solid: true };
    }
    return { label: "Ver pedido", run: () => router.push(`/adm/pedidos/${o.id}`), solid: false };
  }

  const tabBtn = (t: MobileTab) => {
    const active = tab === t;
    return (
      <button
        key={t}
        type="button"
        onClick={() => changeTab(t)}
        className={[
          "relative flex items-center justify-center gap-2 pb-3.5 pt-1 text-[17px] font-semibold transition",
          active ? "text-cyan-700" : "text-slate-500",
        ].join(" ")}
      >
        {TAB_LABEL[t]}
        <span
          className={[
            "grid h-7 min-w-7 place-items-center rounded-full px-2 text-[14px] font-bold",
            active ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-500",
          ].join(" ")}
        >
          {counts[t]}
        </span>
        {active ? <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-cyan-600" /> : null}
      </button>
    );
  };

  return (
    <div className="-mx-4 -my-4">
      <div className="px-4 pt-4">
        {/* resumo */}
        <div className="grid grid-cols-[1fr_1.5fr_1fr] rounded-2xl bg-slate-100/70 py-4">
          <div className="px-4">
            <div className="text-[14px] text-slate-600">{TAB_LABEL[tab] === "Separação" ? "Em separação" : TAB_LABEL[tab]}</div>
            <div className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.02em] text-slate-900">{shown.length}</div>
          </div>
          <div className="border-l border-slate-200 px-4">
            <div className="text-[14px] text-slate-600">Valor total</div>
            <div className="mt-1 truncate text-[22px] font-bold leading-tight tracking-[-0.02em] text-slate-900">{brl(total)}</div>
          </div>
          <div className="border-l border-slate-200 px-4">
            <div className="text-[14px] text-slate-600">Vencidos</div>
            <div className={["mt-1.5 text-[28px] font-bold leading-none", overdue ? "text-red-600" : "text-slate-900"].join(" ")}>{overdue}</div>
          </div>
        </div>

        {/* busca + filtro */}
        <div className="mt-5 flex gap-3">
          <label className="flex h-[52px] flex-1 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
            <IconSearch />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar pedido ou loja"
              className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
            />
          </label>
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            title="Filtros"
            className={[
              "relative grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl border shadow-sm transition",
              filtersOn ? "border-cyan-600 bg-cyan-50 text-cyan-700" : "border-slate-200 bg-white text-cyan-700",
            ].join(" ")}
          >
            <IconFilter />
            {filtersOn ? <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-cyan-600" /> : null}
          </button>
        </div>

        {/* abas */}
        <div className="relative mt-5 grid grid-cols-3 border-b border-slate-200">
          {tabBtn("RECEBIDO")}
          {tabBtn("EM_SEPARACAO")}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={[
              "relative flex items-center justify-center gap-1.5 pb-3.5 pt-1 text-[17px] font-semibold",
              inMore ? "text-cyan-700" : "text-slate-500",
            ].join(" ")}
          >
            {inMore ? TAB_LABEL[tab] : "Mais"}
            {inMore ? (
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-cyan-50 px-2 text-[14px] font-bold text-cyan-700">{counts[tab]}</span>
            ) : null}
            <IconChevronDown />
            {inMore ? <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-cyan-600" /> : null}
          </button>

          {moreOpen ? (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} />
              <div className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl">
                {(["SAIU_PARA_ENTREGA", "ENTREGUE"] as MobileTab[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => changeTab(t)}
                    className={[
                      "flex w-full items-center justify-between px-4 py-3 text-[16px]",
                      tab === t ? "font-semibold text-cyan-700" : "text-slate-700",
                    ].join(" ")}
                  >
                    {t === "SAIU_PARA_ENTREGA" ? "Saiu para entrega" : "Entregues"}
                    <span className="text-sm text-slate-400">{counts[t]}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* lista */}
      <div className="min-h-[50vh] bg-slate-50 px-4 pb-6 pt-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[17px] font-bold text-slate-900">
            {shown.length} {shown.length === 1 ? "pedido" : "pedidos"} {LIST_LABEL[tab]}
            {shown.length === 1 ? "" : tab === "EM_SEPARACAO" || tab === "SAIU_PARA_ENTREGA" ? "" : "s"}
          </div>
          {shown.length > 0 ? (
            <button
              type="button"
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
              className="text-[16px] font-medium text-cyan-700"
            >
              {selecting ? "Cancelar" : "Selecionar"}
            </button>
          ) : null}
        </div>

        {loading ? <div className="py-10 text-center text-slate-500">Carregando…</div> : null}

        {!loading && shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
            Nenhum pedido aqui{filtersOn ? " com esses filtros" : ""}.
          </div>
        ) : null}

        {!loading ? (
          <div className="space-y-4">
            {shown.map((o) => {
              const action = primaryAction(o);
              const isSel = selected.has(o.id);
              const partial = !!o.is_split_child || !!o.parent_order_id;
              return (
                <div
                  key={o.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => (selecting ? toggleSelect(o.id) : router.push(`/adm/pedidos/${o.id}`))}
                  className={[
                    "rounded-[22px] border bg-white p-4 pb-4 shadow-[0_4px_18px_rgba(15,23,42,0.06)] transition active:scale-[0.995]",
                    isSel ? "border-cyan-500 ring-2 ring-cyan-100" : "border-slate-100",
                  ].join(" ")}
                >
                  <div className="flex items-start gap-3 px-1">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[19px] font-extrabold uppercase tracking-[-0.01em] text-slate-900">
                        {o.store_name ?? "Loja não vinculada"}
                      </div>
                      <div className="mt-1 text-[15px] text-slate-500">
                        {orderCode(o.id)} <span className="mx-1">•</span> {shortDate(o.created_at)}
                      </div>
                    </div>
                    <div className="shrink-0 pt-0.5 text-[19px] font-bold text-slate-900">{brl(o.total_with_freight)}</div>
                    {selecting ? (
                      <span
                        className={[
                          "mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2",
                          isSel ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-300",
                        ].join(" ")}
                      >
                        {isSel ? "✓" : ""}
                      </span>
                    ) : (
                      <button
                        type="button"
                        title="Mais opções"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionOrder(o);
                        }}
                        className="-mr-1 -mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-700 active:bg-slate-100"
                      >
                        <IconDots />
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 px-1">
                    {logisticPill(o.logistic_status)}
                    {paymentPill(o)}
                    {partial ? <Pill tone="slate">Parcial</Pill> : null}
                  </div>

                  <div className="mt-3 flex items-center gap-3 px-1 text-[16px] text-slate-800">
                    <span className="text-slate-700">{o.delivery_mode === "FRETE" ? <IconTruck /> : <IconBag />}</span>
                    {o.delivery_mode === "FRETE" ? (
                      <span>
                        Entrega
                        {Number(o.freight_fee) > 0 ? <span className="text-slate-500"> · frete {brl(Number(o.freight_fee))}</span> : null}
                      </span>
                    ) : o.delivery_mode === "RETIRADA" ? (
                      "Retirada"
                    ) : (
                      <span className="text-slate-500">Entrega não definida</span>
                    )}
                  </div>

                  {!selecting ? (
                    <>
                      <div className="mt-3 border-t border-slate-200" />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={(e) => {
                          e.stopPropagation();
                          action.run();
                        }}
                        className={[
                          "mt-3 flex h-[50px] w-full items-center justify-center gap-1.5 rounded-xl text-[17px] font-bold transition disabled:opacity-50",
                          action.solid
                            ? "bg-gradient-to-b from-cyan-600 to-cyan-700 text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] active:from-cyan-700"
                            : "border border-slate-200 bg-white text-slate-700",
                        ].join(" ")}
                      >
                        {action.label}
                        <IconChevronRight />
                      </button>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {!loading && shown.length > 0 && !selecting ? (
          <div className="mt-5 text-center text-[14px] text-slate-500">Toque no pedido para ver os detalhes</div>
        ) : null}
      </div>

      {/* barra de seleção */}
      {selecting ? (
        <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 px-4 pb-3">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="flex-1 pl-1 text-[15px] font-semibold text-slate-700">
              {selected.size} selecionado{selected.size === 1 ? "" : "s"}
            </div>
            <button
              type="button"
              disabled={selected.size === 0 || deleting}
              onClick={deleteSelected}
              className="h-11 rounded-xl bg-red-600 px-4 text-[15px] font-semibold text-white disabled:opacity-40"
            >
              {deleting ? "Excluindo…" : "Excluir"}
            </button>
          </div>
        </div>
      ) : null}

      {/* filtros */}
      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filtros">
        <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">Pagamento</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Chip active={payFilter === "all"} onClick={() => setPayFilter("all")}>Todos</Chip>
          <Chip active={payFilter === "paid"} onClick={() => setPayFilter("paid")}>Pagos</Chip>
          <Chip active={payFilter === "unpaid"} onClick={() => setPayFilter("unpaid")}>Não pagos</Chip>
          <Chip active={payFilter === "overdue"} onClick={() => setPayFilter("overdue")}>Vencidos</Chip>
        </div>
        <div className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-slate-400">Entrega</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Chip active={deliveryFilter === "all"} onClick={() => setDeliveryFilter("all")}>Todas</Chip>
          <Chip active={deliveryFilter === "FRETE"} onClick={() => setDeliveryFilter("FRETE")}>Entrega</Chip>
          <Chip active={deliveryFilter === "RETIRADA"} onClick={() => setDeliveryFilter("RETIRADA")}>Retirada</Chip>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setPayFilter("all");
              setDeliveryFilter("all");
            }}
            className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700"
          >
            Limpar
          </button>
          <button type="button" onClick={() => setFilterOpen(false)} className="h-12 rounded-xl bg-cyan-600 font-semibold text-white">
            Ver pedidos
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setFilterOpen(false);
            onReload();
          }}
          className="mt-3 h-12 w-full rounded-xl text-[15px] font-semibold text-cyan-700"
        >
          Atualizar lista
        </button>
      </Sheet>

      {/* opções do pedido */}
      <Sheet
        open={actionOrder !== null}
        onClose={() => setActionOrder(null)}
        title={actionOrder ? `${actionOrder.store_name ?? "Pedido"} · ${orderCode(actionOrder.id)}` : ""}
      >
        {actionOrder ? (
          <div>
            <SheetButton onClick={() => router.push(`/adm/pedidos/${actionOrder.id}`)}>Abrir pedido</SheetButton>
            <SheetButton onClick={() => router.push(`/adm/pedidos/${actionOrder.id}?edit=1`)}>Editar pedido</SheetButton>
            <SheetButton
              onClick={() => {
                const o = actionOrder;
                setActionOrder(null);
                onTogglePaid(o);
              }}
            >
              {actionOrder.is_paid ? "Desmarcar pagamento" : "Marcar como pago"}
            </SheetButton>
            {actionOrder.logistic_status === "EM_SEPARACAO" ? (
              <SheetButton
                onClick={() => {
                  onUpdate(actionOrder.id, { logistic_status: "RECEBIDO" });
                  setActionOrder(null);
                }}
              >
                Voltar para Recebido
              </SheetButton>
            ) : null}
            {actionOrder.parent_order_id ? (
              <SheetButton onClick={() => router.push(`/adm/pedidos/${actionOrder.parent_order_id}`)}>Abrir pedido original</SheetButton>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold uppercase tracking-wide text-slate-400">Status</span>
                <select
                  value={actionOrder.status}
                  onChange={(e) => {
                    onUpdate(actionOrder.id, { status: e.target.value });
                    setActionOrder({ ...actionOrder, status: e.target.value });
                  }}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold uppercase tracking-wide text-slate-400">Vencimento</span>
                <input
                  type="date"
                  value={actionOrder.due_date ?? ""}
                  onChange={(e) => {
                    const v = e.target.value || null;
                    onUpdate(actionOrder.id, { due_date: v });
                    setActionOrder({ ...actionOrder, due_date: v });
                  }}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900"
                />
              </label>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
