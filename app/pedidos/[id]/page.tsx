"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

import PortalShell from "@/app/components/PortalShell";
import { PageHeader, Card, Badge } from "@/app/components/ui";
import {
  DeskHeader, DeskRefreshButton, DeskNotice, DeskKpis, DeskCard, DeskField, DeskTable, DeskEmpty, DeskPill, DeskModal,
  DIcon, dIcons, deskSelectCls, deskBtnPrimary, deskBtnOutline, deskTdCls, deskTrCls,
} from "@/app/components/desk";
import { MPill, MSheet, MChip, MSectionLabel, MActionButton, MIconRefresh, MIconTruck, MIconChevronRight, mCardClass, shortCode } from "@/app/components/mobileUi";

function mDetDT(v: string | null | undefined) {
  if (!v) return "-";
  const d = new Date(v);
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function mDetStatusLabel(s: string) {
  const v = String(s || "").toLowerCase();
  if (v === "approved") return "Aprovado";
  if (v === "submitted") return "Enviado";
  if (v === "rejected") return "Recusado";
  if (v === "draft") return "Rascunho";
  return s || "-";
}

type OrderRow = {
  id: string;
  store_id: string | null;
  status: string;
  notes: string | null;

  created_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;

  logistic_status: "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE" | null;

  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: "PIX" | "CARTAO" | "BOLETO" | null;

  delivery_mode: "RETIRADA" | "FRETE" | null;
  freight_fee: number | null;

  due_date: string | null;
  delivery_forecast: string | null;
  credit_applied: number | null;

  edited_by_admin: boolean | null;
  edited_at: string | null;
  original_items: OriginalItem[] | null;

  delivery_status?:
    | "PENDENTE"
    | "EM_SEPARACAO"
    | "SAIU_PARA_ENTREGA"
    | "ENTREGUE"
    | "OCORRENCIA"
    | null;

  delivered_at: string | null;
  delivery_dispute_deadline: string | null;
  delivery_confirmation_status: string | null;
  delivery_disputed_at: string | null;
  delivery_dispute_reason: string | null;
  delivery_dispute_notes: string | null;
};

type ProductRow = {
  sku: string | null;
  name: string | null;
  unit: string | null;
};

type ItemRow = {
  id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  product_id: string;
  products: ProductRow | ProductRow[] | null;
};

type OriginalItem = {
  id: string;
  product_id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  sku: string | null;
  name: string | null;
  product_unit: string | null;
};

function money(n: number) {
  return (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDT(v: string | null | undefined) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString("pt-BR");
  } catch {
    return String(v);
  }
}

function fmtYMD(ymd: string | null | undefined) {
  if (!ymd) return "-";
  try {
    const [y, m, d] = String(ymd).split("-").map(Number);
    if (!y || !m || !d) return String(ymd);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return dt.toLocaleDateString("pt-BR");
  } catch {
    return String(ymd);
  }
}

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isOrderOverdue(order: Pick<OrderRow, "due_date" | "is_paid">) {
  if (!order.due_date) return false;
  if (order.is_paid) return false;
  return order.due_date < todayYMD();
}

function logisticLabel(v: OrderRow["logistic_status"]) {
  if (v === "RECEBIDO") return "Recebido";
  if (v === "EM_SEPARACAO") return "Em separação";
  if (v === "SAIU_PARA_ENTREGA") return "Saiu para entrega";
  if (v === "ENTREGUE") return "Entregue";
  return "—";
}

function deliveryLabel(v: OrderRow["delivery_mode"]) {
  return v === "FRETE" ? "Frete" : "Retirada";
}

function statusTone(status: string): "green" | "red" | "yellow" | "neutral" {
  const s = (status || "").toLowerCase();
  if (s === "approved") return "green";
  if (s === "rejected") return "red";
  if (s === "submitted") return "yellow";
  return "neutral";
}

function logisticTone(
  v: OrderRow["logistic_status"]
): "green" | "yellow" | "blue" | "neutral" {
  if (v === "ENTREGUE") return "green";
  if (v === "SAIU_PARA_ENTREGA") return "blue";
  if (v === "EM_SEPARACAO") return "yellow";
  return "neutral";
}

function forecastTone(
  forecast: string | null,
  logistic: OrderRow["logistic_status"]
): "green" | "red" | "neutral" {
  if (!forecast) return "neutral";
  if (logistic === "ENTREGUE") return "green";
  return forecast < todayYMD() ? "red" : "green";
}

function deliveryTrackingTone(
  status: OrderRow["delivery_status"]
): "green" | "red" | "yellow" | "blue" | "neutral" {
  if (status === "ENTREGUE") return "green";
  if (status === "SAIU_PARA_ENTREGA") return "blue";
  if (status === "EM_SEPARACAO") return "yellow";
  if (status === "OCORRENCIA") return "red";
  return "neutral";
}

function deliveryTrackingLabel(status: OrderRow["delivery_status"]) {
  if (status === "PENDENTE") return "Pendente";
  if (status === "EM_SEPARACAO") return "Em separação";
  if (status === "SAIU_PARA_ENTREGA") return "Saiu para entrega";
  if (status === "ENTREGUE") return "Entregue";
  if (status === "OCORRENCIA") return "Ocorrência";
  return "Sem acompanhamento";
}

function getProduct(p: ItemRow["products"]): ProductRow | null {
  if (!p) return null;
  if (Array.isArray(p)) return p[0] ?? null;
  return p;
}

function PrimaryActionButton({
  children,
  onClick,
  disabled,
  fullWidth,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "inline-flex h-12 items-center justify-center rounded-[18px] bg-cyan-600 px-5 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(8,145,178,0.26)] transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function SecondaryActionButton({
  children,
  onClick,
  disabled,
  fullWidth,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "inline-flex h-12 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function MetricCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <div className="rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm md:rounded-[24px]">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:text-xs">
        {title}
      </div>
      <div className="mt-2 text-xl font-semibold tracking-[-0.03em] text-slate-900 md:text-2xl">
        {value}
      </div>
      {subtitle ? <div className="mt-1 text-xs text-slate-500">{subtitle}</div> : null}
    </div>
  );
}

function MobileItemCard({ item }: { item: ItemRow }) {
  const prod = getProduct(item.products);
  const sku = prod?.sku ?? "-";
  const name = prod?.name ?? "-";
  const unit = prod?.unit ?? item.unit ?? "-";
  const unitCost = Number(item.unit_cost ?? 0) || 0;
  const qty = Number(item.qty ?? 0) || 0;
  const line = qty * unitCost;

  return (
    <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 break-words">{name}</div>
          <div className="mt-1 font-mono text-[11px] text-slate-500">{sku}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total</div>
          <div className="text-sm font-semibold text-slate-900">{money(line)}</div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Unid.</div>
          <div className="mt-1 font-semibold text-slate-900">{unit}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Qtd</div>
          <div className="mt-1 font-semibold text-slate-900">{qty}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Preço</div>
          <div className="mt-1 font-semibold text-slate-900">{money(unitCost)}</div>
        </div>
      </div>
    </div>
  );
}

function MobileOriginalItemCard({ item }: { item: OriginalItem }) {
  const sku = item.sku ?? "-";
  const name = item.name ?? "-";
  const unit = item.product_unit ?? item.unit ?? "-";
  const unitCost = Number(item.unit_cost ?? 0) || 0;
  const qty = Number(item.qty ?? 0) || 0;
  const line = qty * unitCost;

  return (
    <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 break-words">{name}</div>
          <div className="mt-1 font-mono text-[11px] text-slate-500">{sku}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total</div>
          <div className="text-sm font-semibold text-slate-900">{money(line)}</div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Unid.</div>
          <div className="mt-1 font-semibold text-slate-900">{unit}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Qtd</div>
          <div className="mt-1 font-semibold text-slate-900">{qty}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Preço</div>
          <div className="mt-1 font-semibold text-slate-900">{money(unitCost)}</div>
        </div>
      </div>
    </div>
  );
}

const DISPUTE_REASONS = [
  "Não recebi o pedido",
  "Produto faltando",
  "Produto errado",
  "Quantidade divergente",
  "Produto avariado",
  "Outro motivo",
];

// ──────────────────────────────────────────────────────────────────────────────
// Banner: pedido aguardando pagamento com cartão de crédito
// Busca a invoiceUrl salva em order_payments e exibe link para concluir.
// ──────────────────────────────────────────────────────────────────────────────
function AwaitingPaymentBanner({ orderId }: { orderId: string }) {
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("order_payments")
        .select("invoice_url")
        .eq("order_id", orderId)
        .eq("gateway", "ASAAS")
        .eq("billing_type", "CREDIT_CARD")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      setInvoiceUrl((data as any)?.invoice_url ?? null);
      setLoadingUrl(false);
    })();
  }, [orderId]);

  return (
    <div className="rounded-[24px] border border-amber-300 bg-amber-50 p-4 shadow-sm md:rounded-[30px] md:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-amber-900">
            💳 Pagamento pendente
          </div>
          <div className="mt-1 text-sm text-amber-800">
            Este pedido aguarda a confirmação do pagamento com cartão de crédito.
            Após o pagamento ser aprovado pela Asaas, o pedido será enviado
            automaticamente para a franqueadora.
          </div>
        </div>

        {!loadingUrl ? (
          invoiceUrl ? (
            <a
              href={invoiceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-[16px] bg-amber-500 px-5 text-sm font-semibold text-white shadow-md transition hover:bg-amber-600"
            >
              Concluir pagamento
            </a>
          ) : (
            <div className="shrink-0 rounded-[14px] border border-amber-200 bg-amber-100 px-4 py-2 text-xs text-amber-700">
              Link de pagamento não encontrado. Entre em contato com o suporte.
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}

export default function PedidoDetalhePage() {
  const router = useRouter();
  const params = useParams();

  const rawId = (params as any)?.id as string | string[] | undefined;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId;

  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [msg, setMsg] = useState("");
  const [mShowOriginal, setMShowOriginal] = useState(false);

  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeNotes, setDisputeNotes] = useState("");
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [disputeError, setDisputeError] = useState("");

  const [order, setOrder] = useState<OrderRow | null>(null);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [originalItems, setOriginalItems] = useState<OriginalItem[] | null>(null);
  const [focusDoc, setFocusDoc] = useState<{ reference: string | null; status: string | null; numero: string | null; serie: string | null } | null>(null);

  const totalItens = useMemo(() => {
    return items.reduce((acc, it) => {
      const unitCost = Number(it.unit_cost ?? 0);
      return acc + (Number(it.qty ?? 0) || 0) * unitCost;
    }, 0);
  }, [items]);

  const frete = useMemo(() => {
    if (!order) return 0;
    if (order.delivery_mode !== "FRETE") return 0;
    return Number(order.freight_fee ?? 0) || 0;
  }, [order]);

  const totalComFrete = useMemo(() => totalItens + frete, [totalItens, frete]);

  const edited = useMemo(() => !!order?.edited_by_admin, [order?.edited_by_admin]);

  const overdue = useMemo(() => {
    if (!order) return false;
    return isOrderOverdue(order);
  }, [order]);

  const forecastOverdue = useMemo(() => {
    if (!order?.delivery_forecast) return false;
    if ((order.logistic_status ?? null) === "ENTREGUE") return false;
    return order.delivery_forecast < todayYMD();
  }, [order?.delivery_forecast, order?.logistic_status]);

  const creditApplied = useMemo(
    () => Number(order?.credit_applied ?? 0) || 0,
    [order?.credit_applied]
  );

  const totalLiquido = useMemo(() => {
    return Math.max(totalComFrete - creditApplied, 0);
  }, [totalComFrete, creditApplied]);

  const originalTotal = useMemo(() => {
    if (!originalItems || originalItems.length === 0) return 0;
    return originalItems.reduce((acc, it) => {
      const unitCost = Number(it.unit_cost ?? 0);
      return acc + (Number(it.qty ?? 0) || 0) * unitCost;
    }, 0);
  }, [originalItems]);

  const canTrackDelivery = useMemo(() => {
    if (!order) return false;
    return (
      order.logistic_status === "EM_SEPARACAO" ||
      order.logistic_status === "SAIU_PARA_ENTREGA" ||
      order.logistic_status === "ENTREGUE"
    );
  }, [order]);

  // Status efetivo da contestação — calcula automaticamente confirmação após prazo
  const effectiveConfirmationStatus = useMemo(() => {
    if (!order) return null;
    if (order.delivery_confirmation_status === "AGUARDANDO_CONTESTACAO") {
      const deadline = order.delivery_dispute_deadline
        ? new Date(order.delivery_dispute_deadline)
        : null;
      if (deadline && deadline < new Date()) {
        return "CONFIRMADA_AUTOMATICAMENTE";
      }
    }
    return order.delivery_confirmation_status ?? null;
  }, [order]);

  const canDispute = useMemo(() => {
    if (!order) return false;
    if (order.logistic_status !== "ENTREGUE") return false;
    if (effectiveConfirmationStatus !== "AGUARDANDO_CONTESTACAO") return false;
    return true;
  }, [order, effectiveConfirmationStatus]);

  const disputeDeadlineLabel = useMemo(() => {
    if (!order?.delivery_dispute_deadline) return null;
    try {
      return new Date(order.delivery_dispute_deadline).toLocaleString("pt-BR");
    } catch {
      return null;
    }
  }, [order?.delivery_dispute_deadline]);

  useEffect(() => {
    (async () => {
      setMsg("");
      setLoading(true);

      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) {
        router.push("/login");
        return;
      }

      if (!orderId) {
        setMsg("Pedido inválido.");
        setOrder(null);
        setItems([]);
        setOriginalItems(null);
        setLoading(false);
        return;
      }

      await loadAll(orderId);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function loadAll(id: string) {
    setMsg("");

    const { data: o, error: oErr } = await supabase
      .from("orders")
      .select(
        "id,store_id,status,notes,created_at,submitted_at,approved_at,logistic_status,is_paid,paid_at,payment_method,delivery_mode,freight_fee,due_date,delivery_forecast,credit_applied,edited_by_admin,edited_at,original_items,delivery_status,delivered_at,delivery_dispute_deadline,delivery_confirmation_status,delivery_disputed_at,delivery_dispute_reason,delivery_dispute_notes"
      )
      .eq("id", id)
      .maybeSingle();

    if (oErr || !o) {
      setMsg(oErr?.message || "Pedido não encontrado.");
      setOrder(null);
      setItems([]);
      setOriginalItems(null);
      return;
    }

    const ord = o as OrderRow;
    setOrder(ord);
    setOriginalItems((ord.original_items ?? null) as any);

    const { data: it, error: itErr } = await supabase
      .from("order_items")
      .select("id,qty,unit,unit_cost,product_id, products:products (sku,name,unit)")
      .eq("order_id", id);

    if (itErr) {
      setMsg(itErr.message);
      setItems([]);
      return;
    }

    const safe = (it ?? []) as unknown as ItemRow[];
    setItems(safe);

    // Busca NF-e emitida para este pedido
    const { data: focusData } = await supabase
      .from("focus_nfe_documents")
      .select("reference,status,numero,serie")
      .eq("order_id", id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    setFocusDoc(focusData ?? null);
  }

  async function refresh() {
    if (!orderId) return;
    setWorking(true);
    await loadAll(orderId);
    setWorking(false);
  }

  async function handleContestar() {
    if (!disputeReason) {
      setDisputeError("Selecione o motivo da contestação.");
      return;
    }
    setDisputeSubmitting(true);
    setDisputeError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const res = await fetch(`/api/logistica/order/${orderId}/contestar-entrega`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reason: disputeReason, notes: disputeNotes }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDisputeError(data.message || "Erro ao registrar contestação.");
        return;
      }
      setDisputeModalOpen(false);
      setDisputeReason("");
      setDisputeNotes("");
      await refresh();
    } catch {
      setDisputeError("Erro ao registrar contestação. Tente novamente.");
    } finally {
      setDisputeSubmitting(false);
    }
  }

  const backTo = "/pedidos";

  return (
    <PortalShell title="Pedidos" subtitle="Detalhe do pedido">
      <>
      {/* ===== Celular (layout de app) ===== */}
      <div className="-mx-4 -my-4 md:hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-white px-2 py-2">
          <button type="button" onClick={() => router.push(backTo)} aria-label="Voltar"
            className="grid h-11 w-11 place-items-center rounded-xl text-slate-700 active:bg-slate-100">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[18px] font-bold text-slate-900">Pedido {orderId ? shortCode(orderId) : ""}</div>
            {order ? <div className="truncate text-[13px] text-slate-500">Criado em {mDetDT(order.created_at)}</div> : null}
          </div>
          <button type="button" onClick={refresh} disabled={working || loading} aria-label="Atualizar"
            className="grid h-11 w-11 place-items-center rounded-xl text-cyan-700 active:bg-slate-100 disabled:opacity-50">
            <span className={working ? "animate-spin" : ""}><MIconRefresh /></span>
          </button>
        </div>

        <div className="min-h-[70vh] space-y-3 bg-slate-50 px-4 pb-6 pt-4">
          {msg ? (
            <div className="whitespace-pre-wrap rounded-2xl border border-red-200 bg-red-50 p-4 text-[15px] text-red-700">{msg}</div>
          ) : null}

          {loading ? (
            <div className={mCardClass + " text-center text-[15px] text-slate-500"}>Carregando...</div>
          ) : !order ? (
            <div className={mCardClass + " text-center text-[15px] text-slate-500"}>Pedido não encontrado.</div>
          ) : (
            <>
              {order.status === "awaiting_payment" ? <AwaitingPaymentBanner orderId={orderId!} /> : null}

              {order.logistic_status === "ENTREGUE" ? (
                <div className={[
                  "rounded-[22px] border p-4",
                  effectiveConfirmationStatus === "CONTESTADA" ? "border-orange-200 bg-orange-50"
                    : effectiveConfirmationStatus === "CONFIRMADA_AUTOMATICAMENTE" ? "border-green-200 bg-green-50"
                    : "border-amber-200 bg-amber-50",
                ].join(" ")}>
                  {effectiveConfirmationStatus === "CONTESTADA" ? (
                    <>
                      <div className="text-[16px] font-bold text-orange-800">Entrega contestada</div>
                      {order.delivery_disputed_at ? <div className="mt-1 text-[14px] text-orange-700">Em {mDetDT(order.delivery_disputed_at)}</div> : null}
                      {order.delivery_dispute_reason ? <div className="mt-1 text-[14px] text-orange-800">Motivo: <b>{order.delivery_dispute_reason}</b></div> : null}
                      {order.delivery_dispute_notes ? <div className="mt-1 text-[14px] text-orange-700">{order.delivery_dispute_notes}</div> : null}
                      <div className="mt-2 text-[13px] text-orange-600">Nossa equipe analisará a contestação e entrará em contato em breve.</div>
                    </>
                  ) : effectiveConfirmationStatus === "CONFIRMADA_AUTOMATICAMENTE" ? (
                    <>
                      <div className="text-[16px] font-bold text-green-800">Entrega confirmada</div>
                      <div className="mt-1 text-[14px] text-green-700">O prazo de contestação expirou e a entrega foi confirmada automaticamente.</div>
                    </>
                  ) : (
                    <>
                      <div className="text-[16px] font-bold text-amber-900">Pedido entregue</div>
                      <div className="mt-1 text-[14px] text-amber-800">
                        Se algo veio errado, você pode contestar até <b>{disputeDeadlineLabel ?? "—"}</b>. Depois disso a entrega é confirmada automaticamente.
                      </div>
                    </>
                  )}
                  {effectiveConfirmationStatus === "AGUARDANDO_CONTESTACAO" ? (
                    <div className="mt-3">
                      <MActionButton solid={false} disabled={!canDispute}
                        onClick={() => { setDisputeError(""); setDisputeReason(""); setDisputeNotes(""); setDisputeModalOpen(true); }}>
                        Contestar entrega
                      </MActionButton>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* resumo */}
              <div className="rounded-[22px] bg-gradient-to-br from-cyan-600 to-cyan-800 p-5 text-white shadow-[0_10px_30px_rgba(8,145,178,0.30)]">
                <div className="text-[14px] font-medium text-cyan-100">Total do pedido</div>
                <div className="mt-1 text-[32px] font-extrabold leading-tight tracking-[-0.02em]">{money(totalLiquido)}</div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-white/20 px-2.5 py-1 text-[13px] font-semibold">
                    {order.status === "awaiting_payment" ? "Aguardando pagamento" : mDetStatusLabel(order.status)}
                  </span>
                  {order.logistic_status ? (
                    <span className="rounded-full bg-white/20 px-2.5 py-1 text-[13px] font-semibold">{logisticLabel(order.logistic_status)}</span>
                  ) : null}
                  <span className={["rounded-full px-2.5 py-1 text-[13px] font-semibold", order.is_paid ? "bg-green-400/30" : overdue ? "bg-red-500/40" : "bg-white/20"].join(" ")}>
                    {order.is_paid ? "Pago" : overdue ? "Vencido" : "Pagamento pendente"}
                  </span>
                  {edited ? <span className="rounded-full bg-white/20 px-2.5 py-1 text-[13px] font-semibold">Ajustado pela O2</span> : null}
                </div>
              </div>

              <MActionButton disabled={!canTrackDelivery} onClick={() => router.push(`/pedidos/${order.id}/entrega`)}>
                <MIconTruck /> Acompanhar entrega
              </MActionButton>
              {!canTrackDelivery ? (
                <div className="px-1 text-[13px] leading-5 text-slate-500">
                  O acompanhamento é liberado quando o pedido entrar em separação, sair para entrega ou for entregue.
                </div>
              ) : null}

              {/* entrega e pagamento */}
              <div className={mCardClass}>
                <div className="px-1 text-[16px] font-bold text-slate-900">Entrega e pagamento</div>
                <div className="mt-2 divide-y divide-slate-100 px-1 text-[15px]">
                  {[
                    { k: "Modalidade", v: deliveryLabel(order.delivery_mode) },
                    { k: "Previsão de entrega", v: fmtYMD(order.delivery_forecast), red: forecastOverdue },
                    { k: "Status da entrega", v: deliveryTrackingLabel(order.delivery_status) },
                    { k: "Vencimento", v: fmtYMD(order.due_date), red: overdue },
                    { k: "Pagamento", v: order.is_paid ? `Pago${order.paid_at ? " · " + mDetDT(order.paid_at) : ""}` : order.payment_method ?? "Não pago" },
                  ].map((r) => (
                    <div key={r.k} className="flex items-start justify-between gap-3 py-2.5">
                      <span className="text-slate-500">{r.k}</span>
                      <span className={["text-right font-semibold", r.red ? "text-red-600" : "text-slate-900"].join(" ")}>{r.v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* valores */}
              <div className={mCardClass}>
                <div className="px-1 text-[16px] font-bold text-slate-900">Valores</div>
                <div className="mt-2 space-y-2 px-1 text-[15px]">
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Itens</span><span className="text-slate-900">{money(totalItens)}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Frete</span><span className="text-slate-900">{money(frete)}</span></div>
                  {creditApplied > 0 ? (
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Crédito abatido</span><span className="text-green-700">- {money(creditApplied)}</span></div>
                  ) : null}
                  <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
                    <span className="font-bold text-slate-900">Total líquido</span>
                    <span className="text-[18px] font-extrabold text-slate-900">{money(totalLiquido)}</span>
                  </div>
                </div>
              </div>

              {/* itens */}
              <div className={mCardClass}>
                <div className="flex items-center justify-between px-1">
                  <div className="text-[16px] font-bold text-slate-900">Itens ({items.length})</div>
                  {edited ? <MPill tone="blue">Ajustado</MPill> : null}
                </div>
                {items.length === 0 ? (
                  <div className="mt-2 px-1 text-[15px] text-slate-500">Nenhum item.</div>
                ) : (
                  <div className="mt-1 divide-y divide-slate-100">
                    {items.map((it) => {
                      const prod = getProduct(it.products);
                      const unitCost = Number(it.unit_cost ?? 0) || 0;
                      const qty = Number(it.qty ?? 0) || 0;
                      return (
                        <div key={it.id} className="flex items-start justify-between gap-3 px-1 py-3">
                          <div className="min-w-0">
                            <div className="break-words text-[15px] font-semibold text-slate-900">{prod?.name ?? "-"}</div>
                            <div className="text-[13px] text-slate-500">
                              {qty} {prod?.unit ?? it.unit ?? ""} × {money(unitCost)}{prod?.sku ? ` · ${prod.sku}` : ""}
                            </div>
                          </div>
                          <div className="shrink-0 text-[15px] font-bold text-slate-900">{money(qty * unitCost)}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {edited && originalItems && originalItems.length > 0 ? (
                <div className={mCardClass}>
                  <button type="button" onClick={() => setMShowOriginal((v) => !v)} className="flex w-full items-center justify-between gap-3 px-1 text-left">
                    <div className="min-w-0">
                      <div className="text-[16px] font-bold text-slate-900">Pedido original ({originalItems.length})</div>
                      <div className="text-[13px] text-slate-500">Antes do ajuste · total {money(originalTotal)}</div>
                    </div>
                    <span className={["text-slate-400 transition", mShowOriginal ? "rotate-90" : ""].join(" ")}><MIconChevronRight /></span>
                  </button>
                  {mShowOriginal ? (
                    <div className="mt-1 divide-y divide-slate-100">
                      {originalItems.map((it) => {
                        const unitCost = Number(it.unit_cost ?? 0) || 0;
                        const qty = Number(it.qty ?? 0) || 0;
                        return (
                          <div key={it.id} className="flex items-start justify-between gap-3 px-1 py-3">
                            <div className="min-w-0">
                              <div className="break-words text-[15px] font-semibold text-slate-700">{it.name ?? "-"}</div>
                              <div className="text-[13px] text-slate-500">{qty} {it.product_unit ?? it.unit ?? ""} × {money(unitCost)}</div>
                            </div>
                            <div className="shrink-0 text-[15px] font-semibold text-slate-700">{money(qty * unitCost)}</div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* linha do tempo */}
              <div className={mCardClass}>
                <div className="px-1 text-[16px] font-bold text-slate-900">Linha do tempo</div>
                <div className="mt-3 space-y-3 px-1">
                  {[
                    { k: "Criado", v: order.created_at },
                    { k: "Enviado", v: order.submitted_at },
                    { k: "Aprovado", v: order.approved_at },
                    ...(edited ? [{ k: "Ajustado pela O2", v: order.edited_at }] : []),
                    ...(order.delivered_at ? [{ k: "Entregue", v: order.delivered_at }] : []),
                  ].map((s) => (
                    <div key={s.k} className="flex items-center gap-3">
                      <span className={["h-3 w-3 shrink-0 rounded-full", s.v ? "bg-cyan-600" : "border-2 border-slate-300 bg-white"].join(" ")} />
                      <span className={["flex-1 text-[15px]", s.v ? "font-semibold text-slate-900" : "text-slate-400"].join(" ")}>{s.k}</span>
                      <span className="text-[14px] text-slate-500">{s.v ? mDetDT(s.v) : "—"}</span>
                    </div>
                  ))}
                </div>
              </div>

              {order.notes ? (
                <div className={mCardClass}>
                  <div className="px-1 text-[16px] font-bold text-slate-900">Observações</div>
                  <div className="mt-2 whitespace-pre-wrap px-1 text-[15px] leading-6 text-slate-700">{order.notes}</div>
                </div>
              ) : null}

              {focusDoc?.reference ? (
                <div className="rounded-[22px] border border-emerald-200 bg-emerald-50 p-4">
                  <div className="text-[16px] font-bold text-emerald-800">Nota fiscal</div>
                  <div className="mt-1 text-[14px] text-emerald-700">
                    {focusDoc.numero ? <>Nº {focusDoc.numero}{focusDoc.serie ? ` · Série ${focusDoc.serie}` : ""} · </> : null}
                    <span className="capitalize">{focusDoc.status || "emitida"}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <a href={`/api/focus/nfe/danfe?reference=${encodeURIComponent(focusDoc.reference)}`} target="_blank" rel="noreferrer"
                      className="flex h-12 items-center justify-center rounded-xl bg-emerald-600 text-[16px] font-bold text-white">
                      Baixar DANFE
                    </a>
                    <a href={`/api/focus/nfe/xml?reference=${encodeURIComponent(focusDoc.reference)}`} target="_blank" rel="noreferrer"
                      className="flex h-12 items-center justify-center rounded-xl border border-emerald-300 bg-white text-[16px] font-bold text-emerald-700">
                      Baixar XML
                    </a>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        <MSheet open={disputeModalOpen} onClose={() => { if (!disputeSubmitting) setDisputeModalOpen(false); }} title="Contestar entrega">
          <div className="text-[15px] text-slate-600">Escolha o motivo e conte o que aconteceu.</div>
          <MSectionLabel>Motivo</MSectionLabel>
          <div className="mt-2 flex flex-wrap gap-2">
            {DISPUTE_REASONS.map((r) => (
              <MChip key={r} active={disputeReason === r} onClick={() => setDisputeReason(r)}>{r}</MChip>
            ))}
          </div>
          <MSectionLabel>Observação (opcional)</MSectionLabel>
          <textarea value={disputeNotes} onChange={(e) => setDisputeNotes(e.target.value)} rows={3}
            placeholder="Descreva a divergência com mais detalhes..."
            className="mt-2 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[16px] text-slate-900 outline-none focus:border-cyan-500" />
          {disputeError ? (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[14px] text-red-700">{disputeError}</div>
          ) : null}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setDisputeModalOpen(false)} disabled={disputeSubmitting}
              className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700 disabled:opacity-50">
              Cancelar
            </button>
            <button type="button" onClick={handleContestar} disabled={disputeSubmitting || !disputeReason}
              className="h-12 rounded-xl bg-cyan-600 font-semibold text-white disabled:opacity-50">
              {disputeSubmitting ? "Registrando..." : "Confirmar"}
            </button>
          </div>
        </MSheet>
      </div>

      {/* ===== Computador (layout original) ===== */}
      {/* ===== Computador (layout novo) ===== */}
      <div className="hidden space-y-6 md:block">
        {(() => {
          const tn = (t: string) => (t === "green" ? "green" : t === "red" ? "red" : t === "yellow" ? "amber" : t === "blue" ? "violet" : "slate") as "green" | "red" | "amber" | "violet" | "slate";
          const stLabel = (s: string) => { const x = (s || "").toLowerCase(); return x === "approved" ? "Aprovado" : x === "rejected" ? "Recusado" : x === "submitted" ? "Enviado" : x === "draft" ? "Rascunho" : x === "awaiting_payment" ? "Aguardando pagamento" : s || "-"; };
          return (
            <>
              <DeskHeader
                back={{ label: "Voltar", onClick: () => router.push(backTo) }}
                title={`Pedido ${orderId ? shortCode(orderId) : ""}`}
                subtitle={order ? `Feito em ${fmtDT(order.created_at)} · ${deliveryLabel(order.delivery_mode)}` : undefined}
                actions={<>
                  <DeskRefreshButton onClick={refresh} loading={working} disabled={working || loading} />
                  {order ? (
                    <button type="button" onClick={() => router.push(`/pedidos/${order.id}/entrega`)} disabled={!canTrackDelivery} className={deskBtnPrimary}
                      title={!canTrackDelivery ? "Liberado quando o pedido entrar em separação" : undefined}>
                      <DIcon>{dIcons.truck}</DIcon>
                      Acompanhar entrega
                    </button>
                  ) : null}
                </>}
              />

              {msg ? <DeskNotice>{msg}</DeskNotice> : null}

              {!loading && order && order.logistic_status === "ENTREGUE" ? (
                <div className={["flex flex-wrap items-start justify-between gap-4 rounded-2xl border p-5",
                  effectiveConfirmationStatus === "CONTESTADA" ? "border-orange-200 bg-orange-50"
                    : effectiveConfirmationStatus === "CONFIRMADA_AUTOMATICAMENTE" ? "border-green-200 bg-green-50"
                    : "border-amber-200 bg-amber-50"].join(" ")}>
                  <div className="min-w-0 flex-1 text-[15px]">
                    {effectiveConfirmationStatus === "CONTESTADA" ? (
                      <>
                        <div className="text-[17px] font-bold text-orange-900">Entrega contestada</div>
                        <div className="mt-1 text-orange-800">
                          Contestação registrada em {fmtDT(order.delivery_disputed_at)}. Motivo: <b>{order.delivery_dispute_reason}</b>.
                          {order.delivery_dispute_notes ? <> Observação: {order.delivery_dispute_notes}</> : null}
                        </div>
                        <div className="mt-1 text-[14px] text-orange-700">Nossa equipe analisará a contestação e entrará em contato em breve.</div>
                      </>
                    ) : effectiveConfirmationStatus === "CONFIRMADA_AUTOMATICAMENTE" ? (
                      <>
                        <div className="text-[17px] font-bold text-green-900">Entrega confirmada automaticamente</div>
                        <div className="mt-1 text-green-800">O prazo de contestação expirou e a entrega foi confirmada automaticamente.</div>
                      </>
                    ) : (
                      <>
                        <div className="text-[17px] font-bold text-amber-900">Este pedido foi marcado como entregue</div>
                        <div className="mt-1 text-amber-800">
                          Se algo não bateu, você pode contestar até <b>{disputeDeadlineLabel ?? "—"}</b>. Depois disso, a entrega é confirmada automaticamente.
                        </div>
                      </>
                    )}
                  </div>
                  {effectiveConfirmationStatus === "AGUARDANDO_CONTESTACAO" ? (
                    <button type="button" disabled={!canDispute} className={deskBtnOutline}
                      onClick={() => { setDisputeError(""); setDisputeReason(""); setDisputeNotes(""); setDisputeModalOpen(true); }}>
                      Contestar entrega
                    </button>
                  ) : null}
                </div>
              ) : null}

              <DeskModal
                open={disputeModalOpen}
                onClose={() => { if (!disputeSubmitting) setDisputeModalOpen(false); }}
                title="Contestar entrega"
                subtitle="Informe o motivo e os detalhes da divergência."
                width={520}
                footer={<>
                  <button type="button" onClick={() => setDisputeModalOpen(false)} disabled={disputeSubmitting} className={deskBtnOutline}>Cancelar</button>
                  <button type="button" onClick={handleContestar} disabled={disputeSubmitting || !disputeReason} className={deskBtnPrimary}>
                    {disputeSubmitting ? "Registrando…" : "Confirmar contestação"}
                  </button>
                </>}
              >
                <div className="space-y-4">
                  <DeskField label="Motivo da contestação" req>
                    <select value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} className={deskSelectCls}>
                      <option value="">Selecione o motivo...</option>
                      {DISPUTE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </DeskField>
                  <DeskField label="Observação (opcional)">
                    <textarea value={disputeNotes} onChange={(e) => setDisputeNotes(e.target.value)} rows={3}
                      placeholder="Descreva a divergência com mais detalhes..."
                      className="w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" />
                  </DeskField>
                  {disputeError ? <DeskNotice>{disputeError}</DeskNotice> : null}
                </div>
              </DeskModal>

              {loading ? (
                <DeskCard><DeskEmpty>Carregando…</DeskEmpty></DeskCard>
              ) : !order ? (
                <DeskCard><DeskEmpty>Pedido não encontrado.</DeskEmpty></DeskCard>
              ) : (
                <>
                  {order.status === "awaiting_payment" ? <AwaitingPaymentBanner orderId={orderId!} /> : null}

                  <div className="flex flex-wrap gap-2">
                    <DeskPill tone={order.status === "awaiting_payment" ? "amber" : tn(statusTone(order.status))}>{stLabel(order.status)}</DeskPill>
                    <DeskPill tone={tn(logisticTone(order.logistic_status))}>{logisticLabel(order.logistic_status) === "—" ? "Recebido" : logisticLabel(order.logistic_status)}</DeskPill>
                    <DeskPill tone={tn(deliveryTrackingTone(order.delivery_status))}>{deliveryTrackingLabel(order.delivery_status)}</DeskPill>
                    {edited ? <DeskPill tone="blue">Ajustado pela O2 Distribuidora</DeskPill> : null}
                    {order.delivery_forecast && forecastOverdue ? <DeskPill tone="red">Entrega atrasada</DeskPill> : null}
                  </div>

                  <DeskKpis items={[
                    { label: "Total do pedido", value: money(totalLiquido), sub: creditApplied > 0 ? `Crédito abatido ${money(creditApplied)}` : `Itens ${money(totalItens)} + frete ${money(frete)}`, icon: dIcons.money, tone: "cyan" },
                    { label: "Pagamento", value: order.is_paid ? "Pago" : order.due_date && overdue ? "Vencido" : "Não pago", sub: order.paid_at ? fmtDT(order.paid_at) : order.payment_method ?? "—", icon: dIcons.check, tone: order.is_paid ? "green" : overdue ? "red" : "amber" },
                    { label: "Vencimento", value: fmtYMD(order.due_date), sub: order.due_date ? (order.is_paid ? "Quitado" : overdue ? "Em atraso" : "Em dia") : "Sem vencimento", icon: dIcons.clock, tone: "slate" },
                    { label: "Previsão de entrega", value: fmtYMD(order.delivery_forecast), sub: deliveryLabel(order.delivery_mode), icon: dIcons.truck, tone: forecastOverdue ? "red" : "violet" },
                  ]} />

                  <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
                    <div className="min-w-0 space-y-6">
                      <DeskCard
                        title={`Itens do pedido (${items.length})`}
                        subtitle={edited ? "Pedido atual, já com os ajustes feitos pela distribuidora" : "Itens considerados no pedido"}
                      >
                        {items.length === 0 ? (
                          <DeskEmpty>Nenhum item.</DeskEmpty>
                        ) : (
                          <DeskTable minWidth={0} headers={["Produto", "Preço", "Qtd", <span key="t" className="block text-right">Total</span>]}>
                            {items.map((it) => {
                              const prod = getProduct(it.products);
                              const unitCost = Number(it.unit_cost ?? 0) || 0;
                              const qty = Number(it.qty ?? 0) || 0;
                              return (
                                <tr key={it.id} className={deskTrCls}>
                                  <td className={deskTdCls}>
                                    <div className="font-semibold text-slate-900">{prod?.name ?? "-"}</div>
                                    <div className="text-[13px] text-slate-500">SKU {prod?.sku ?? "-"} · {prod?.unit ?? it.unit ?? "-"}</div>
                                  </td>
                                  <td className={deskTdCls + " whitespace-nowrap text-slate-700"}>{money(unitCost)}</td>
                                  <td className={deskTdCls + " font-semibold text-slate-900"}>{qty}</td>
                                  <td className={deskTdCls + " whitespace-nowrap text-right font-bold text-slate-900"}>{money(qty * unitCost)}</td>
                                </tr>
                              );
                            })}
                          </DeskTable>
                        )}
                      </DeskCard>

                      {edited && originalItems && originalItems.length > 0 ? (
                        <DeskCard
                          title={`Pedido original (${originalItems.length})`}
                          subtitle={`Como você enviou · salvo em ${fmtDT(order.edited_at)}`}
                          right={<div className="text-right"><div className="text-[13px] text-slate-500">Total original</div><div className="font-bold text-slate-900">{money(originalTotal)}</div></div>}
                        >
                          <DeskTable minWidth={0} headers={["Produto", "Preço", "Qtd", <span key="t" className="block text-right">Total</span>]}>
                            {originalItems.map((it) => {
                              const unitCost = Number(it.unit_cost ?? 0) || 0;
                              const qty = Number(it.qty ?? 0) || 0;
                              return (
                                <tr key={it.id} className={deskTrCls}>
                                  <td className={deskTdCls}>
                                    <div className="font-semibold text-slate-700">{it.name ?? "-"}</div>
                                    <div className="text-[13px] text-slate-500">SKU {it.sku ?? "-"} · {it.product_unit ?? it.unit ?? "-"}</div>
                                  </td>
                                  <td className={deskTdCls + " whitespace-nowrap text-slate-600"}>{money(unitCost)}</td>
                                  <td className={deskTdCls + " text-slate-700"}>{qty}</td>
                                  <td className={deskTdCls + " whitespace-nowrap text-right font-semibold text-slate-700"}>{money(qty * unitCost)}</td>
                                </tr>
                              );
                            })}
                          </DeskTable>
                        </DeskCard>
                      ) : null}

                      <DeskCard title="Observações">
                        <div className="whitespace-pre-wrap text-[15px] text-slate-700">{order.notes || "Nenhuma observação."}</div>
                      </DeskCard>
                    </div>

                    <div className="space-y-6">
                      <DeskCard title="Resumo financeiro">
                        <div className="space-y-3 text-[15px]">
                          <div className="flex justify-between"><span className="text-slate-600">Itens</span><b className="text-slate-900">{money(totalItens)}</b></div>
                          <div className="flex justify-between"><span className="text-slate-600">Frete</span><b className="text-slate-900">{money(frete)}</b></div>
                          <div className="flex justify-between"><span className="text-slate-600">Total com frete</span><b className="text-slate-900">{money(totalComFrete)}</b></div>
                          <div className="flex justify-between"><span className="text-slate-600">Crédito abatido</span><b className="text-slate-900">- {money(creditApplied)}</b></div>
                          <div className="flex items-end justify-between border-t border-slate-200 pt-3">
                            <span className="font-semibold text-slate-700">Total líquido</span>
                            <span className="text-[24px] font-extrabold text-slate-900">{money(totalLiquido)}</span>
                          </div>
                        </div>
                      </DeskCard>

                      <DeskCard title="Linha do tempo">
                        <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
                          {([["Criado", fmtDT(order.created_at), !!order.created_at], ["Enviado", fmtDT(order.submitted_at), !!order.submitted_at], ["Aprovado", fmtDT(order.approved_at), !!order.approved_at], ["Previsão de entrega", fmtYMD(order.delivery_forecast), !!order.delivery_forecast]] as const).map(([l, v, on]) => (
                            <li key={l} className="relative">
                              <span className={["absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white", on ? "bg-cyan-600" : "bg-slate-300"].join(" ")} />
                              <div className="text-[14px] text-slate-500">{l}</div>
                              <div className="font-semibold text-slate-900">{v}</div>
                            </li>
                          ))}
                          {edited ? (
                            <li className="relative">
                              <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-blue-500" />
                              <div className="text-[14px] text-slate-500">Ajustado pela distribuidora</div>
                              <div className="font-semibold text-slate-900">{fmtDT(order.edited_at)}</div>
                            </li>
                          ) : null}
                        </ol>
                        {!canTrackDelivery ? (
                          <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[14px] text-slate-600">
                            O acompanhamento da entrega é liberado quando o pedido entra em separação, sai para entrega, é entregue ou tem ocorrência.
                          </div>
                        ) : null}
                      </DeskCard>

                      {focusDoc?.reference ? (
                        <DeskCard title="Nota fiscal" right={<DeskPill tone="green">{focusDoc.status || "emitida"}</DeskPill>}>
                          {focusDoc.numero ? (
                            <div className="mb-4 text-[15px] text-slate-700">Número <b className="text-slate-900">{focusDoc.numero}{focusDoc.serie ? ` / Série ${focusDoc.serie}` : ""}</b></div>
                          ) : null}
                          <div className="grid grid-cols-2 gap-2">
                            <a href={`/api/focus/nfe/danfe?reference=${encodeURIComponent(focusDoc.reference)}`} target="_blank" rel="noreferrer" className={deskBtnOutline + " justify-center"}>
                              <DIcon>{dIcons.download}</DIcon>DANFE
                            </a>
                            <a href={`/api/focus/nfe/xml?reference=${encodeURIComponent(focusDoc.reference)}`} target="_blank" rel="noreferrer" className={deskBtnOutline + " justify-center"}>
                              <DIcon>{dIcons.download}</DIcon>XML
                            </a>
                          </div>
                        </DeskCard>
                      ) : null}
                    </div>
                  </div>
                </>
              )}
            </>
          );
        })()}
      </div>
      </>
    </PortalShell>
  );
}