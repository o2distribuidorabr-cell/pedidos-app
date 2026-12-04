"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { orderCode } from "../MobileOrders";

/* Detalhe do pedido no celular (layout de app).
   Toda a lógica (salvar, pagar, crédito, parcial, NF-e...) continua na página;
   aqui só fica a apresentação e os botões chamam as mesmas funções. */

type Logistic = "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE";

type Order = {
  id: string;
  status: string;
  notes: string | null;
  created_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  logistic_status: Logistic | null;
  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: "PIX" | "CARTAO" | "BOLETO" | null;
  delivery_mode: "RETIRADA" | "FRETE" | null;
  freight_fee: number | null;
  credit_applied: number | null;
  due_date: string | null;
  delivery_forecast: string | null;
  edited_by_admin: boolean | null;
  edited_at: string | null;
  delivered_at: string | null;
  delivery_confirmation_status: string | null;
  delivery_disputed_at: string | null;
  delivery_dispute_reason: string | null;
  delivery_dispute_notes: string | null;
};

type Item = {
  id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  products: { sku: string | null; name: string | null; unit: string | null } | null;
};

type OriginalItem = {
  id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  sku: string | null;
  name: string | null;
  product_unit: string | null;
};

type Store = {
  name: string | null;
  legal_name?: string | null;
  cnpj?: string | null;
  ie?: string | null;
  ind_ie_dest?: string | null;
  email_nf?: string | null;
  phone_nf?: string | null;
  address_zip?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
} | null;

type FocusDoc = {
  status: string | null;
  reference: string | null;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  protocolo: string | null;
  url_danfe: string | null;
  url_xml: string | null;
  error_message: string | null;
  created_at: string | null;
  updated_at: string | null;
} | null;

type OrderPatch = Partial<{
  status: string;
  notes: string | null;
  logistic_status: Logistic;
  payment_method: "PIX" | "CARTAO" | "BOLETO";
  delivery_mode: "RETIRADA" | "FRETE";
  freight_fee: number;
  due_date: string | null;
  delivery_forecast: string | null;
}>;

type PayPatch = { is_paid?: boolean; paid_at?: string | null; payment_method?: string };

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  submitted: "Enviado",
  approved: "Aprovado",
  rejected: "Recusado",
};

/* ---------------- utilidades ---------------- */

function brl(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateTime(v: string | null | undefined) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

function dateOnly(v: string | null | undefined) {
  if (!v) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split("-");
    return `${d}/${m}/${y}`;
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("pt-BR");
}

function isoToDateInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function todayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function payMethodLabel(m: string | null) {
  if (m === "PIX") return "Pix";
  if (m === "CARTAO") return "Cartão";
  if (m === "BOLETO") return "Boleto";
  return m ?? "";
}

function fmtCNPJ(v: string | null | undefined) {
  const d = (v ?? "").replace(/\D/g, "");
  if (d.length !== 14) return v || "—";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function fmtQty(n: number) {
  return Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/* ---------------- ícones ---------------- */

function Svg({ children, className = "h-6 w-6" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}
const IBack = () => <Svg className="h-7 w-7"><path d="M15 5l-7 7 7 7" /></Svg>;
const IDots = () => (
  <Svg className="h-7 w-7">
    <circle cx="5" cy="12" r="1.5" fill="currentColor" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    <circle cx="19" cy="12" r="1.5" fill="currentColor" />
  </Svg>
);
const IBox = () => <Svg className="h-7 w-7"><path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" /></Svg>;
const ICard = () => <Svg><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M16 15h2" /></Svg>;
const ITruck = () => <Svg><path d="M2.5 6.5h11v9h-11zM13.5 10h4l3.5 3.5v2h-7.5" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></Svg>;
const IDoc = () => <Svg><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></Svg>;
const IStore = () => <Svg><path d="M4 9l1.5-5h13L20 9M4 9h16v2a2.7 2.7 0 01-5.3 0 2.7 2.7 0 01-5.4 0A2.7 2.7 0 014 11zM5 13v8h14v-8M10 21v-5h4v5" /></Svg>;
const IChat = () => <Svg><path d="M4 12a8 8 0 1 1 3.3 6.5L4 20l1.2-3.6A7.9 7.9 0 014 12z" /><path d="M9 12h.01M12 12h.01M15 12h.01" /></Svg>;
const IHistory = () => <Svg><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2" /></Svg>;
const IChevDown = () => <Svg className="h-6 w-6"><path d="M6 9l6 6 6-6" /></Svg>;
const IArrow = () => <Svg className="h-7 w-7"><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;

/* ---------------- peças ---------------- */

function Pill({ tone, children }: { tone: "slate" | "amber" | "violet" | "green" | "yellow" | "red" | "blue"; children: React.ReactNode }) {
  const t = {
    slate: "bg-slate-200/80 text-slate-700",
    amber: "bg-amber-100 text-amber-800",
    violet: "bg-violet-100 text-violet-700",
    green: "bg-green-100 text-green-800",
    yellow: "bg-yellow-100 text-yellow-800",
    red: "bg-red-100 text-red-700",
    blue: "bg-sky-100 text-sky-800",
  }[tone];
  return <span className={`inline-flex items-center rounded-lg px-3 py-1.5 text-[15px] font-semibold ${t}`}>{children}</span>;
}

function Section({
  icon,
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-4 px-4 py-4 text-left">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-cyan-50 text-cyan-700">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[18px] font-bold text-slate-900">{title}</span>
          <span className="mt-0.5 block truncate text-[15px] text-slate-600">{subtitle}</span>
        </span>
        <span className={["text-slate-600 transition-transform duration-200", open ? "rotate-180" : ""].join(" ")}>
          <IChevDown />
        </span>
      </button>
      {open ? <div className="space-y-4 border-t border-slate-100 px-4 pb-4 pt-4">{children}</div> : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 text-[15px]">
      <span className="text-slate-500">{label}</span>
      <span className="min-w-0 break-words text-right font-semibold text-slate-900">{value}</span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}

const inputCls =
  "h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900 outline-none focus:border-cyan-500 disabled:bg-slate-50 disabled:text-slate-500";

function Btn({
  children,
  onClick,
  disabled,
  kind = "secondary",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  kind?: "primary" | "secondary" | "danger";
}) {
  const k = {
    primary: "bg-cyan-600 text-white active:bg-cyan-700",
    secondary: "border border-slate-200 bg-white text-slate-800 active:bg-slate-50",
    danger: "border border-red-200 bg-red-50 text-red-600",
  }[kind];
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`flex h-12 w-full items-center justify-center rounded-xl px-4 text-[16px] font-semibold transition disabled:opacity-40 ${k}`}>
      {children}
    </button>
  );
}

function SheetItem({ children, onClick, danger, disabled }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={["flex w-full items-center rounded-xl px-3 py-3.5 text-left text-[16px] font-medium active:bg-slate-100 disabled:opacity-40", danger ? "text-red-600" : "text-slate-800"].join(" ")}
    >
      {children}
    </button>
  );
}

/* ---------------- tela ---------------- */

export default function MobileOrderDetail(p: {
  order: Order;
  items: Item[];
  originalItems: OriginalItem[] | null;
  store: Store;
  focusDoc: FocusDoc;
  focusRefreshing: boolean;
  creditBalance: number;
  totals: { itens: number; frete: number; credito: number; liquido: number };
  msg: string;
  saving: boolean;
  editMode: boolean;
  locked: boolean;
  itemEdits: Record<string, { qty: string; removed: boolean }>;
  packText: (item: Item, qty: number) => string | null;
  installments: React.ReactNode;
  onUpdate: (patch: OrderPatch) => void;
  onTogglePaid: () => void;
  paidVia?: string | null;
  onPaymentDate: (patch: PayPatch) => void;
  onOpenCredit: () => void;
  onOpenSplit: () => void;
  onOpenDispatch: () => void;
  onDelete: () => void;
  onPrint: () => void;
  onReload: () => void;
  onRefreshNfe: () => void;
  onSetQty: (id: string, v: string) => void;
  onToggleRemove: (id: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
}) {
  const router = useRouter();
  const { order, store, focusDoc } = p;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const status = order.logistic_status ?? "RECEBIDO";
  const overdue = !order.is_paid && !!order.due_date && order.due_date < todayYMD();
  const forecastLate = !!order.delivery_forecast && status !== "ENTREGUE" && order.delivery_forecast < todayYMD();
  const disputed = order.delivery_confirmation_status === "CONTESTADA";
  const blockedLog = status === "SAIU_PARA_ENTREGA" || status === "ENTREGUE";
  const orderHref = `/adm/pedidos/${order.id}`;
  const logisticsHref = `/adm/logistica/${order.id}`;
  const fiscalHref = `/adm/emissao-fiscal/${order.id}`;

  const logPill =
    status === "EM_SEPARACAO" ? <Pill tone="amber">Em separação</Pill>
    : status === "SAIU_PARA_ENTREGA" ? <Pill tone="violet">Saiu para entrega</Pill>
    : status === "ENTREGUE" ? <Pill tone="green">Entregue</Pill>
    : <Pill tone="slate">Recebido</Pill>;

  const method = payMethodLabel(order.payment_method);
  const payPill = order.is_paid ? (
    <Pill tone="green">Pago{method ? ` · ${method}` : ""}</Pill>
  ) : overdue ? (
    <Pill tone="red">Vencido{method ? ` · ${method}` : ""}</Pill>
  ) : (
    <Pill tone="yellow">Não pago{method ? ` · ${method}` : ""}</Pill>
  );

  const paySubtitle = order.is_paid
    ? `Pago via ${method || "—"}${order.paid_at ? ` • ${dateOnly(order.paid_at)}` : ""}`
    : order.due_date
      ? `${overdue ? "Vencido" : "Pendente"} • vence ${dateOnly(order.due_date)}`
      : `Pendente${method ? ` • ${method}` : ""}`;

  const stepText =
    status === "RECEBIDO" ? "Aguardando separação"
    : status === "EM_SEPARACAO" ? "Em separação"
    : status === "SAIU_PARA_ENTREGA" ? "Saiu para entrega"
    : "Entregue";
  const logSubtitle = `${order.delivery_mode === "FRETE" ? "Entrega" : "Retirada"} • ${stepText}`;

  const nfeSubtitle = focusDoc
    ? [focusDoc.status || "Sem status", focusDoc.numero ? `nº ${focusDoc.numero}` : null].filter(Boolean).join(" • ")
    : "Não emitida";

  const storeSubtitle =
    [store?.legal_name || store?.name, [store?.city, store?.state].filter(Boolean).join("/")].filter(Boolean).join(" • ") || "—";

  const notesSubtitle = `${STATUS_LABEL[order.status] ?? order.status} • ${order.notes?.trim() ? order.notes.trim().split("\n")[0] : "Sem observações"}`;

  // ação principal (barra de baixo)
  let primary: { label: string; run: () => void } | null = null;
  if (!p.editMode) {
    if (status === "RECEBIDO") primary = { label: "Iniciar separação", run: () => p.onUpdate({ logistic_status: "EM_SEPARACAO" }) };
    else if (status === "EM_SEPARACAO" && order.delivery_mode !== "RETIRADA") primary = { label: "Saída para entrega", run: p.onOpenDispatch };
    else if (status === "EM_SEPARACAO") primary = { label: "Ir para expedição", run: () => router.push(`/adm/expedicao/pedido/${order.id}`) };
    else if (status === "SAIU_PARA_ENTREGA") primary = { label: "Acompanhar entrega", run: () => router.push(logisticsHref) };
  }

  const itemsCount = p.items.length;

  return (
    <div className="-mx-4 -my-4 bg-white pb-6">
      {/* topo */}
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-white/95 px-3 py-3 backdrop-blur">
        <button
          type="button"
          title="Voltar"
          onClick={() => (window.history.length > 1 ? router.back() : router.push("/adm/pedidos"))}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-800 active:bg-slate-100"
        >
          <IBack />
        </button>
        <span className="h-8 w-px shrink-0 bg-slate-200" />
        <span className="shrink-0 text-[34px] font-extrabold leading-none tracking-[-0.06em] text-cyan-700">O2</span>
        <span className="h-8 w-px shrink-0 bg-slate-200" />
        <span className="min-w-0 flex-1 truncate text-[21px] font-bold tracking-[-0.02em] text-slate-900">
          Pedido {orderCode(order.id)}
        </span>
        <button type="button" title="Mais opções" onClick={() => setMenuOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-900 active:bg-slate-100">
          <IDots />
        </button>
      </header>

      <div className="space-y-4 px-3 pt-1">
        {p.msg ? <div className="whitespace-pre-wrap rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-700">{p.msg}</div> : null}

        {disputed ? (
          <div className="rounded-2xl border border-orange-300 bg-orange-50 px-4 py-3 text-[15px] text-orange-900">
            <div className="font-bold">⚠️ Entrega contestada pelo franqueado</div>
            <div className="mt-1">Motivo: {order.delivery_dispute_reason ?? "—"}</div>
            {order.delivery_dispute_notes ? <div>Observação: {order.delivery_dispute_notes}</div> : null}
            <div>Contestado em: {dateTime(order.delivery_disputed_at)}</div>
            <div>Entregue em: {dateTime(order.delivered_at)}</div>
            <div className="mt-1 text-[13px] text-orange-700">O status continua ENTREGUE. Divergência registrada para análise manual.</div>
          </div>
        ) : null}

        {/* resumo */}
        <div className="rounded-2xl border border-slate-200 px-4 py-4">
          <div className="text-[22px] font-extrabold uppercase leading-tight tracking-[-0.01em] text-slate-900">
            {store?.legal_name || store?.name || "Loja não vinculada"}
          </div>
          <div className="mt-1 text-[16px] text-slate-600">{dateTime(order.submitted_at || order.created_at)}</div>
          <div className="mt-3 flex items-end justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {logPill}
              {payPill}
              {order.edited_by_admin ? <Pill tone="blue">Editado</Pill> : null}
            </div>
            <div className="shrink-0 text-[26px] font-bold tracking-[-0.02em] text-slate-900">{brl(p.totals.liquido)}</div>
          </div>
        </div>

        {/* itens */}
        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between bg-slate-50 px-4 py-4">
            <div className="text-[20px] font-bold text-slate-900">
              Itens do pedido ({itemsCount}){p.editMode ? <span className="ml-2 text-[14px] font-semibold text-cyan-700">editando</span> : null}
            </div>
            {p.locked ? (
              <span className="text-[13px] font-semibold text-red-600">Bloqueado</span>
            ) : p.editMode ? (
              <button type="button" onClick={p.onCancelEdit} className="text-[17px] font-semibold text-slate-600">Cancelar</button>
            ) : (
              <button type="button" onClick={() => router.push(`${orderHref}?edit=1`)} className="text-[17px] font-semibold text-cyan-700">Editar</button>
            )}
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-200">
            {p.items.map((it) => {
              const edit = p.itemEdits[it.id];
              const removed = p.editMode ? (edit?.removed ?? false) : false;
              const qtyStr = p.editMode ? (edit?.qty ?? String(it.qty ?? 0)) : String(it.qty ?? 0);
              const qty = Number(qtyStr.replace(",", ".")) || 0;
              const unitCost = Number(it.unit_cost ?? 0);
              const unit = it.products?.unit ?? it.unit ?? "un";
              const pack = p.packText(it, qty);
              return (
                <div key={it.id} className={["flex gap-4 px-4 py-4", removed ? "opacity-50" : ""].join(" ")}>
                  <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-cyan-50 text-cyan-700"><IBox /></span>
                  <div className="min-w-0 flex-1">
                    <div className={["text-[17px] font-bold uppercase leading-snug text-slate-900", removed ? "line-through" : ""].join(" ")}>
                      {it.products?.name ?? "-"}
                    </div>
                    <div className="mt-0.5 text-[15px] text-slate-500">
                      SKU {it.products?.sku ?? "-"} • {unit}
                    </div>
                    {p.editMode ? (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={qtyStr}
                          disabled={p.saving || p.locked || removed}
                          onChange={(e) => p.onSetQty(it.id, e.target.value)}
                          className="h-11 w-24 rounded-xl border border-slate-200 px-3 text-slate-900 outline-none focus:border-cyan-500 disabled:bg-slate-50"
                        />
                        <span className="text-[15px] text-slate-600">× {brl(unitCost)}</span>
                        <button
                          type="button"
                          disabled={p.saving || p.locked}
                          onClick={() => p.onToggleRemove(it.id)}
                          className={["ml-auto h-11 rounded-xl px-3 text-[14px] font-semibold", removed ? "border border-slate-200 text-slate-700" : "border border-red-200 bg-red-50 text-red-600"].join(" ")}
                        >
                          {removed ? "Desfazer" : "Remover"}
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1 flex items-end justify-between gap-2">
                        <span className="text-[16px] text-slate-700">{fmtQty(qty)} {unit.toLowerCase().includes("kg") ? "kg" : "un"} × {brl(unitCost)}</span>
                        <span className="shrink-0 text-[17px] font-bold text-slate-900">{brl(qty * unitCost)}</span>
                      </div>
                    )}
                    {pack ? <div className="mt-1 text-[13px] text-slate-500">Embalagem: {pack}</div> : null}
                  </div>
                </div>
              );
            })}
            {itemsCount === 0 ? <div className="px-4 py-6 text-center text-slate-500">Nenhum item.</div> : null}
          </div>

          <div className="mx-4 space-y-2 border-t border-slate-200 py-3 text-[16px]">
            <div className="flex justify-between text-slate-700"><span>Subtotal</span><span>{brl(p.totals.itens)}</span></div>
            <div className="flex justify-between text-slate-700"><span>Frete</span><span>{brl(p.totals.frete)}</span></div>
            {p.totals.credito > 0 ? (
              <div className="flex justify-between text-slate-700"><span>Crédito abatido</span><span>- {brl(p.totals.credito)}</span></div>
            ) : null}
          </div>
          <div className="mx-4 flex items-center justify-between border-t border-slate-200 py-4">
            <span className="text-[18px] font-bold text-slate-900">Total do pedido</span>
            <span className="text-[22px] font-bold text-slate-900">{brl(p.totals.liquido)}</span>
          </div>
        </div>

        {/* seções */}
        <Section icon={<ICard />} title="Pagamento" subtitle={paySubtitle} open={!!open.pay} onToggle={() => toggle("pay")}>
          {p.paidVia ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[15px] text-emerald-800">
              Pago pelo <b>{p.paidVia}</b> (confirmação automática). Não dá para desfazer nem mudar a data.
            </div>
          ) : null}
          <Btn kind="primary" onClick={p.onTogglePaid} disabled={p.saving || !!p.paidVia}>
            {order.is_paid ? "Marcar como não pago" : "Marcar como pago"}
          </Btn>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Forma">
              <select className={inputCls} value={order.payment_method ?? "PIX"} onChange={(e) => p.onUpdate({ payment_method: e.target.value as "PIX" })}>
                <option value="PIX">Pix</option>
                <option value="CARTAO">Cartão</option>
                <option value="BOLETO">Boleto</option>
              </select>
            </Field>
            <Field label="Data pagamento">
              <input
                type="date"
                className={inputCls}
                value={isoToDateInput(order.paid_at)}
                disabled={!!p.paidVia}
                onChange={(e) => {
                  const v = e.target.value;
                  p.onPaymentDate({
                    paid_at: v ? new Date(`${v}T12:00:00`).toISOString() : null,
                    is_paid: !!v,
                    payment_method: order.payment_method ?? "PIX",
                  });
                }}
              />
            </Field>
          </div>
          <Field label="Vencimento">
            <input type="date" className={inputCls} value={order.due_date ?? ""} disabled={p.saving} onChange={(e) => p.onUpdate({ due_date: e.target.value || null })} />
          </Field>

          <div className="rounded-xl bg-slate-50 p-4">
            <Row label="Saldo de crédito da loja" value={brl(p.creditBalance)} />
            <div className="mt-2"><Row label="Abatido neste pedido" value={brl(p.totals.credito)} /></div>
            <div className="mt-3"><Btn onClick={p.onOpenCredit} disabled={p.saving || p.creditBalance <= 0}>Abater crédito</Btn></div>
          </div>

          <div className="-mx-1">{p.installments}</div>
        </Section>

        <Section icon={<ITruck />} title="Logística" subtitle={logSubtitle} open={!!open.log} onToggle={() => toggle("log")}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Entrega">
              <select className={inputCls} value={order.delivery_mode ?? "RETIRADA"} onChange={(e) => p.onUpdate({ delivery_mode: e.target.value as "FRETE" })}>
                <option value="RETIRADA">Retirada</option>
                <option value="FRETE">Entrega (frete)</option>
              </select>
            </Field>
            <Field label="Frete (R$)">
              <input type="number" inputMode="decimal" className={inputCls} value={String(Number(order.freight_fee ?? 0))} onChange={(e) => p.onUpdate({ freight_fee: Number(e.target.value) })} />
            </Field>
          </div>

          {blockedLog ? (
            <div className={["rounded-xl p-4 text-[15px]", status === "ENTREGUE" ? "bg-green-50 text-green-800" : "bg-violet-50 text-violet-800"].join(" ")}>
              🔒 {status === "ENTREGUE" ? "Pedido entregue. O status não pode mais ser alterado manualmente." : "Pedido saiu para entrega. O status não pode mais ser alterado manualmente."}
            </div>
          ) : (
            <Field label="Status logístico">
              <select className={inputCls} value={status} disabled={p.saving} onChange={(e) => p.onUpdate({ logistic_status: e.target.value as Logistic })}>
                <option value="RECEBIDO">Recebido</option>
                <option value="EM_SEPARACAO">Em separação</option>
              </select>
            </Field>
          )}

          <Field label={`Previsão de entrega${forecastLate ? " (atrasada)" : ""}`}>
            <input type="date" className={inputCls} value={order.delivery_forecast ?? ""} disabled={p.saving} onChange={(e) => p.onUpdate({ delivery_forecast: e.target.value || null })} />
          </Field>

          <div className="grid gap-2">
            {!blockedLog && status !== "EM_SEPARACAO" ? (
              <Btn onClick={() => p.onUpdate({ logistic_status: "EM_SEPARACAO" })} disabled={p.saving}>Marcar em separação</Btn>
            ) : null}
            {!blockedLog && order.delivery_mode !== "RETIRADA" ? <Btn onClick={p.onOpenDispatch} disabled={p.saving}>Saída para entrega</Btn> : null}
            <Link href={logisticsHref}><Btn>Ir para logística</Btn></Link>
          </div>
          <div className="text-[13px] text-slate-500">🔒 “Entregue” só é marcado automaticamente — pelo código do cliente ou pela Lalamove.</div>
        </Section>

        <Section icon={<IDoc />} title="Nota fiscal" subtitle={nfeSubtitle} open={!!open.nfe} onToggle={() => toggle("nfe")}>
          <div className="space-y-2 rounded-xl bg-slate-50 p-4">
            <Row label="Status" value={focusDoc?.status || "—"} />
            <Row label="Referência" value={focusDoc?.reference || `PED-${order.id}`} />
            <Row label="Número / Série" value={`${focusDoc?.numero || "—"} / ${focusDoc?.serie || "—"}`} />
            <Row label="Chave" value={<span className="text-[13px]">{focusDoc?.chave || "—"}</span>} />
            <Row label="Protocolo" value={focusDoc?.protocolo || "—"} />
            <Row label="Criado em" value={dateTime(focusDoc?.created_at)} />
            <Row label="Atualizado em" value={dateTime(focusDoc?.updated_at)} />
          </div>
          {focusDoc?.error_message ? (
            <div className="whitespace-pre-wrap rounded-xl bg-red-50 p-3 text-[14px] text-red-700">{focusDoc.error_message}</div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {focusDoc?.url_danfe ? (
              <a href={focusDoc.url_danfe} target="_blank" rel="noreferrer"><Btn>Abrir DANFE</Btn></a>
            ) : (
              <Btn disabled>DANFE indisponível</Btn>
            )}
            {focusDoc?.url_xml ? (
              <a href={focusDoc.url_xml} target="_blank" rel="noreferrer"><Btn>Abrir XML</Btn></a>
            ) : (
              <Btn disabled>XML indisponível</Btn>
            )}
          </div>
          <Btn onClick={p.onRefreshNfe} disabled={!focusDoc?.reference || p.focusRefreshing}>
            {p.focusRefreshing ? "Consultando..." : "Consultar status"}
          </Btn>
          <Link href={fiscalHref}><Btn kind="primary">Ir para emissão fiscal</Btn></Link>
        </Section>

        <Section icon={<IStore />} title="Dados da loja" subtitle={storeSubtitle} open={!!open.store} onToggle={() => toggle("store")}>
          <div className="space-y-2">
            <Row label="Loja" value={store?.name ?? "—"} />
            <Row label="Razão social" value={store?.legal_name ?? "—"} />
            <Row label="CNPJ" value={fmtCNPJ(store?.cnpj)} />
            <Row label="IE" value={store?.ie ?? "—"} />
            <Row label="Indicador IE" value={store?.ind_ie_dest ?? "—"} />
            <Row label="E-mail NF-e" value={store?.email_nf ?? "—"} />
            <Row label="Telefone NF-e" value={store?.phone_nf ?? "—"} />
            <Row label="CEP" value={store?.address_zip ?? "—"} />
            <Row
              label="Endereço"
              value={[store?.address_street, store?.address_number, store?.address_complement, store?.address_neighborhood].filter(Boolean).join(", ") || "—"}
            />
            <Row label="Cidade/UF" value={[store?.city, store?.state].filter(Boolean).join("/") || "—"} />
          </div>
        </Section>

        <Section icon={<IChat />} title="Observações e histórico" subtitle={notesSubtitle} open={!!open.notes} onToggle={() => toggle("notes")}>
          <Field label="Status do pedido">
            <select className={inputCls} value={order.status} disabled={p.saving} onChange={(e) => p.onUpdate({ status: e.target.value })}>
              {Object.entries(STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Observações">
            <textarea
              className="min-h-[110px] w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 outline-none focus:border-cyan-500"
              value={order.notes ?? ""}
              disabled={p.saving}
              onChange={(e) => p.onUpdate({ notes: e.target.value })}
              placeholder="Observações do pedido..."
            />
          </Field>
          <div className="space-y-2 rounded-xl bg-slate-50 p-4">
            <Row label="Criado" value={dateTime(order.created_at)} />
            <Row label="Enviado" value={dateTime(order.submitted_at)} />
            <Row label="Aprovado" value={dateTime(order.approved_at)} />
            <Row label="Editado pelo ADM" value={order.edited_by_admin ? dateTime(order.edited_at) : "Não"} />
            {order.delivered_at ? <Row label="Entregue" value={dateTime(order.delivered_at)} /> : null}
          </div>
        </Section>

        {p.originalItems && p.originalItems.length > 0 ? (
          <Section
            icon={<IHistory />}
            title="Pedido original do cliente"
            subtitle={`${p.originalItems.length} ${p.originalItems.length === 1 ? "item" : "itens"} • antes da edição`}
            open={!!open.orig}
            onToggle={() => toggle("orig")}
          >
            <div className="divide-y divide-slate-100">
              {p.originalItems.map((it) => {
                const q = Number(it.qty ?? 0);
                const c = Number(it.unit_cost ?? 0);
                return (
                  <div key={it.id} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                    <div className="min-w-0">
                      <div className="font-semibold uppercase text-slate-900">{it.name ?? "-"}</div>
                      <div className="text-[14px] text-slate-500">SKU {it.sku ?? "-"} • {fmtQty(q)} × {brl(c)}</div>
                    </div>
                    <div className="shrink-0 font-semibold text-slate-900">{brl(q * c)}</div>
                  </div>
                );
              })}
            </div>
          </Section>
        ) : null}
      </div>

      {/* barra fixa embaixo */}
      {p.editMode ? (
        <div className="fixed inset-x-0 bottom-0 z-40 flex gap-3 border-t border-slate-200 bg-white px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={p.onCancelEdit} disabled={p.saving} className="h-14 flex-1 rounded-2xl border border-slate-200 text-[17px] font-semibold text-slate-700">Cancelar</button>
          <button type="button" onClick={p.onSaveEdit} disabled={p.saving || p.locked} className="h-14 flex-[2] rounded-2xl bg-cyan-600 text-[17px] font-bold text-white disabled:opacity-50">
            {p.saving ? "Salvando..." : "Salvar alterações"}
          </button>
        </div>
      ) : primary ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            onClick={primary.run}
            disabled={p.saving}
            className="flex h-14 w-full items-center justify-between rounded-2xl bg-gradient-to-b from-cyan-600 to-cyan-700 px-6 text-[19px] font-bold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] disabled:opacity-50"
          >
            {p.saving ? "Aguarde..." : primary.label}
            <IArrow />
          </button>
        </div>
      ) : null}

      {/* opções (⋯) */}
      {menuOpen ? (
        <div className="fixed inset-0 z-[60] flex items-end bg-slate-950/40" onClick={() => setMenuOpen(false)}>
          <div className="w-full rounded-t-3xl bg-white px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="px-3 pb-1 text-[13px] text-slate-500">ID: {order.id}</div>
            {(() => {
              const act = (fn: () => void) => () => {
                setMenuOpen(false);
                fn();
              };
              return (
                <>
                  <SheetItem onClick={act(() => router.push(`${orderHref}?edit=1`))} disabled={p.saving || p.locked || p.editMode}>Editar itens</SheetItem>
                  <SheetItem onClick={act(p.onOpenSplit)} disabled={p.saving || p.locked || p.editMode}>Gerar pedido parcial</SheetItem>
                  <SheetItem onClick={act(p.onOpenCredit)} disabled={p.saving || p.creditBalance <= 0}>Abater crédito</SheetItem>
                  <SheetItem onClick={act(() => router.push(logisticsHref))}>Ir para logística</SheetItem>
                  <SheetItem onClick={act(() => router.push(fiscalHref))}>Ir para emissão fiscal</SheetItem>
                  <SheetItem onClick={act(p.onPrint)}>Imprimir pedido</SheetItem>
                  <SheetItem onClick={act(p.onReload)} disabled={p.saving}>Recarregar</SheetItem>
                  <SheetItem onClick={act(p.onDelete)} disabled={p.saving} danger>Excluir pedido</SheetItem>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}
    </div>
  );
}
