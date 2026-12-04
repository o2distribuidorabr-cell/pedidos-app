"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { submitManualPayment, type ManualPaymentPatch } from "@/lib/manualPayment";
import ManualPaymentModal from "@/app/components/ManualPaymentModal";
import { findProviderPayment, providerLockMessage } from "@/lib/providerPayment";
import MobileOrders, { orderCode } from "./MobileOrders";

import { PageHeader, Card, Input, Select, Badge, StatCard } from "@/app/components/ui";

type PaymentMethod = "PIX" | "CARTAO" | "BOLETO";
type DeliveryProvider = "autonomo" | "lalamove";
type DeliveryMode = "RETIRADA" | "FRETE";
type UnifiedLogisticStatus =
  | "RECEBIDO"
  | "EM_SEPARACAO"
  | "SAIU_PARA_ENTREGA"
  | "ENTREGUE";

type OrderRow = {
  id: string;
  created_at: string;
  status: string;
  approved_at: string | null;
  logistic_status: UnifiedLogisticStatus | null;
  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: PaymentMethod | null;
  delivery_mode: DeliveryMode | null;
  freight_fee: number | null;
  store_name: string | null;
  total: number;
  total_with_freight: number;

  due_date: string | null;

  parent_order_id?: string | null;
  split_group_id?: string | null;
  is_split_child?: boolean | null;
};

const STATUS_OPTIONS = ["draft", "submitted", "approved", "rejected"] as const;
const LOG_OPTIONS: UnifiedLogisticStatus[] = [
  "RECEBIDO",
  "EM_SEPARACAO",
  // "SAIU_PARA_ENTREGA" e "ENTREGUE" removidos — só via botão de dispatch ou automático
];

type TabKey = "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE";
type OrdersAdminListRow = OrderRow;

function isOrdersAdminListRowArray(v: unknown): v is OrdersAdminListRow[] {
  return Array.isArray(v);
}

function fmtBRL(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDT(v: string) {
  return new Date(v).toLocaleString("pt-BR");
}

function fmtDateOnly(v: string | null | undefined) {
  if (!v) return "-";
  try {
    const [y, m, d] = String(v).split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString("pt-BR");
  } catch {
    return String(v);
  }
}

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isPastDateYMD(ymd: string) {
  return ymd < todayYMD();
}

function getLogisticLabel(value: UnifiedLogisticStatus | null) {
  switch (value) {
    case "RECEBIDO":
      return "Recebido";
    case "EM_SEPARACAO":
      return "Em separação";
    case "SAIU_PARA_ENTREGA":
      return "Saiu para entrega";
    case "ENTREGUE":
      return "Entregue";
    default:
      return "—";
  }
}

function getLogisticTone(
  value: UnifiedLogisticStatus | null
): "green" | "yellow" | "blue" | "neutral" {
  switch (value) {
    case "ENTREGUE":
      return "green";
    case "SAIU_PARA_ENTREGA":
      return "blue";
    case "EM_SEPARACAO":
      return "yellow";
    default:
      return "neutral";
  }
}

function getStatusTone(status: string): "green" | "red" | "yellow" | "neutral" {
  const s = (status || "").toLowerCase();
  if (s === "approved") return "green";
  if (s === "rejected") return "red";
  if (s === "submitted") return "yellow";
  return "neutral";
}

function getPaymentBadgeTone(
  isPaid: boolean | null,
  dueDate: string | null
): "green" | "red" | "yellow" {
  if (isPaid) return "green";
  if (dueDate && isPastDateYMD(dueDate)) return "red";
  return "yellow";
}

function getPaymentBadgeLabel(isPaid: boolean | null, dueDate: string | null) {
  if (isPaid) return "Pago";
  if (dueDate && isPastDateYMD(dueDate)) return "Vencido";
  return "Não pago";
}

function getDeliveryLabel(mode: DeliveryMode | null) {
  if (mode === "FRETE") return "Frete";
  if (mode === "RETIRADA") return "Retirada";
  return "—";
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
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold text-white transition",
        "bg-cyan-600 shadow-[0_14px_34px_rgba(8,145,178,0.22)] hover:bg-cyan-700",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "w-full sm:w-auto",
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
  danger,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition",
        danger
          ? "border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
          : "border border-slate-200 bg-white text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] hover:bg-slate-50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "w-full sm:w-auto",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-slate-900 sm:text-base">{title}</div>
        {subtitle ? (
          <div className="mt-1 text-sm leading-6 text-slate-600">{subtitle}</div>
        ) : null}
      </div>
      {right ? <div className="w-full sm:w-auto">{right}</div> : null}
    </div>
  );
}

function InfoLine({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
      <span className="text-sm text-slate-500">{label}</span>
      <span className="text-sm font-semibold text-slate-900 sm:text-right">{value}</span>
    </div>
  );
}

function ProviderChoiceCard({ title, subtitle, accent, onClick, disabled }: {
  title: string; subtitle: string; accent: "cyan" | "violet"; onClick?: () => void; disabled?: boolean;
}) {
  const toneClass = accent === "violet"
    ? "border-violet-200 bg-violet-50 hover:bg-violet-100"
    : "border-cyan-200 bg-cyan-50 hover:bg-cyan-100";
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["w-full rounded-[24px] border p-4 text-left transition", toneClass, "disabled:cursor-not-allowed disabled:opacity-50"].join(" ")}>
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <div className="mt-1 text-sm text-slate-600">{subtitle}</div>
    </button>
  );
}

export default function AdmPedidosPage() {
  const router = useRouter();

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dispatchOrder, setDispatchOrder] = useState<OrderRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [dispatchSaving, setDispatchSaving] = useState(false);
  const [q, setQ] = useState("");

  const [tab, setTab] = useState<TabKey>("RECEBIDO");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [payTarget, setPayTarget] = useState<{ id: string; patch: ManualPaymentPatch } | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState("");

  // computador: filtros/ordem/página só de exibição (não mexem nos dados)
  const [dStore, setDStore] = useState("");
  const [dPay, setDPay] = useState<"" | "paid" | "unpaid" | "overdue">("");
  const [dSort, setDSort] = useState<"new" | "old">("new");
  const [dPage, setDPage] = useState(1);
  const [dMenuId, setDMenuId] = useState<string | null>(null);
  const [dMenuPos, setDMenuPos] = useState<{ top?: number; bottom?: number; right: number; maxH: number }>({ top: 0, right: 0, maxH: 400 });

  async function loadOrders() {
    setLoading(true);

    const { data, error } = await supabase
      .from("v_orders_admin_list")
      .select("*")
      .neq("status", "awaiting_payment")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("loadOrders error:", error);
      setOrders([]);
      setLoading(false);
      return;
    }

    const safe = isOrdersAdminListRowArray(data) ? data : [];
    setOrders(safe);
    setLoading(false);
  }

  useEffect(() => {
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) {
        router.push("/login");
        return;
      }
      await loadOrders();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ordersByTab = useMemo(() => {
    return {
      RECEBIDO: orders.filter((o) => (o.logistic_status ?? "RECEBIDO") === "RECEBIDO"),
      EM_SEPARACAO: orders.filter((o) => o.logistic_status === "EM_SEPARACAO"),
      SAIU_PARA_ENTREGA: orders.filter((o) => o.logistic_status === "SAIU_PARA_ENTREGA"),
      ENTREGUE: orders.filter((o) => o.logistic_status === "ENTREGUE"),
    };
  }, [orders]);

  const counts = useMemo(() => ({
    RECEBIDO: ordersByTab.RECEBIDO.length,
    EM_SEPARACAO: ordersByTab.EM_SEPARACAO.length,
    SAIU_PARA_ENTREGA: ordersByTab.SAIU_PARA_ENTREGA.length,
    ENTREGUE: ordersByTab.ENTREGUE.length,
  }), [ordersByTab]);

  const filtered = useMemo(() => {
    const base = ordersByTab[tab];
    const qq = q.trim().toLowerCase();
    if (!qq) return base;
    return base.filter(
      (o) =>
        o.id.toLowerCase().includes(qq) ||
        (o.store_name ?? "").toLowerCase().includes(qq)
    );
  }, [ordersByTab, tab, q]);

  useEffect(() => {
    setSelected(new Set());
  }, [tab]);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function deleteSelected() {
    if (selected.size === 0) return;

    const ok = confirm(`Excluir ${selected.size} pedido(s)?`);
    if (!ok) return;

    setDeleting(true);
    const ids = Array.from(selected);

    await Promise.all(
      ids.map((id) =>
        fetch(`/api/adm/orders/${id}/delete`, { method: "DELETE" }).catch((e) =>
          console.error("delete order error:", id, e)
        )
      )
    );

    setSelected(new Set());
    await loadOrders();
    setDeleting(false);
  }

  async function updateOrder(id: string, patch: Partial<OrderRow>) {
    // Se está alterando logistic_status, passa pela API com validações de bloqueio
    if (patch.logistic_status !== undefined) {
      if (patch.logistic_status === "ENTREGUE") {
        console.warn("Status ENTREGUE não pode ser marcado manualmente.");
        return;
      }
      if (patch.logistic_status === "SAIU_PARA_ENTREGA") {
        console.warn("Use o botão de dispatch para saída para entrega.");
        return;
      }
      const response = await fetch(`/api/logistica/admin/order/${id}/set-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryStatus: patch.logistic_status }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        console.error("set-status error:", data.message);
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === id ? ({ ...o, ...patch } as OrderRow) : o)));
      await loadOrders();
      return;
    }

    // Para outros campos, atualiza diretamente
    const prevOrder = orders.find((o) => o.id === id);
    if (patch.status === "approved" && prevOrder?.status !== "approved") {
      patch = { ...patch, approved_at: new Date().toISOString() };
    } else if (patch.status && patch.status !== "approved") {
      patch = { ...patch, approved_at: null };
    }
    const { error } = await supabase.from("orders").update(patch).eq("id", id);
    if (error) { console.error("updateOrder error:", error); return; }
    setOrders((prev) => prev.map((o) => (o.id === id ? ({ ...o, ...patch } as OrderRow) : o)));

    if (patch.status !== undefined) {
      const wasApproved = prevOrder?.status === "approved";
      const nowApproved = patch.status === "approved";

      if (nowApproved && !wasApproved) {
        // Aprovando: dá baixa no estoque
        fetch("/api/estoque/baixa-pedido", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: id }),
        }).catch((e) => console.error("[baixa-pedido]", e));
      } else if (wasApproved && !nowApproved) {
        // Voltando de aprovado: estorna a baixa
        fetch("/api/estoque/estorno-pedido", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: id }),
        }).catch((e) => console.error("[estorno-pedido]", e));
      }
    }

    await loadOrders();
  }

  async function confirmPayment(password: string) {
    if (!payTarget) return;
    setPayBusy(true);
    setPayError("");

    const result = await submitManualPayment(payTarget.id, password, payTarget.patch);
    setPayBusy(false);

    if (!result.ok) {
      setPayError(result.message);
      return;
    }

    setPayTarget(null);
    await loadOrders();
  }

  async function handleMarkSeparation(order: OrderRow) {
    setSaving(true);
    try {
      const response = await fetch(`/api/logistica/admin/order/${order.id}/mark-separation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        console.error("Erro ao marcar separação:", data.message);
        return;
      }
      setOrders((prev) => prev.map((o) =>
        o.id === order.id ? { ...o, logistic_status: "EM_SEPARACAO" } : o
      ));
    } catch (e) {
      console.error("Erro ao marcar separação:", e);
    } finally {
      setSaving(false);
    }
  }

  function openDispatchChooser(order: OrderRow) {
    if (order.delivery_mode === "RETIRADA") return;
    setDispatchOrder(order);
  }

  function closeDispatchChooser() {
    if (dispatchSaving) return;
    setDispatchOrder(null);
  }

  async function goToLogisticsWithProvider(provider: DeliveryProvider) {
    if (!dispatchOrder) return;
    setDispatchSaving(true);
    try {
      const currentStatus = dispatchOrder.logistic_status ?? "RECEBIDO";
      if (currentStatus === "RECEBIDO") {
        await fetch(`/api/logistica/admin/order/${dispatchOrder.id}/set-status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deliveryStatus: "EM_SEPARACAO" }),
        });
      }
      setDispatchOrder(null);
      router.push(`/adm/logistica/${dispatchOrder.id}?mode=dispatch&provider=${provider}`);
    } finally {
      setDispatchSaving(false);
    }
  }

  const summary = useMemo(() => {
    const base = ordersByTab[tab];
    const totalValue = base.reduce((acc, o) => acc + (Number(o.total_with_freight) || 0), 0);
    const paid = base.filter((o) => !!o.is_paid).length;
    const unpaid = base.filter((o) => !o.is_paid).length;
    const overdue = base.filter((o) => !!o.due_date && !o.is_paid && isPastDateYMD(o.due_date)).length;

    return {
      totalOrders: base.length,
      totalValue,
      paid,
      unpaid,
      overdue,
    };
  }, [ordersByTab, tab]);

  const D_PAGE_SIZE = 20;
  const dStoreOptions = useMemo(
    () => Array.from(new Set(orders.map((o) => o.store_name).filter((n): n is string => !!n))).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [orders]
  );
  const dList = useMemo(() => {
    let list = filtered;
    if (dStore) list = list.filter((o) => o.store_name === dStore);
    if (dPay === "paid") list = list.filter((o) => !!o.is_paid);
    if (dPay === "unpaid") list = list.filter((o) => !o.is_paid);
    if (dPay === "overdue") list = list.filter((o) => !o.is_paid && !!o.due_date && isPastDateYMD(o.due_date));
    if (dSort === "old") list = [...list].reverse();
    return list;
  }, [filtered, dStore, dPay, dSort]);
  const dPages = Math.max(1, Math.ceil(dList.length / D_PAGE_SIZE));
  const dPageSafe = Math.min(dPage, dPages);
  const dPageRows = dList.slice((dPageSafe - 1) * D_PAGE_SIZE, dPageSafe * D_PAGE_SIZE);

  async function askTogglePaid(o: OrderRow) {
    // pago por provedor (webhook): não deixa desfazer
    if (o.is_paid) {
      const via = await findProviderPayment(supabase, o.id).catch(() => null);
      if (via) {
        alert(providerLockMessage(via));
        return;
      }
    }
    setPayError("");
    setPayTarget({
      id: o.id,
      patch: {
        is_paid: !o.is_paid,
        paid_at: !o.is_paid ? new Date().toISOString() : null,
      },
    });
  }

  return (
    <>
    <div className="md:hidden">
      <MobileOrders
        loading={loading}
        tab={tab}
        setTab={setTab}
        counts={counts}
        list={filtered}
        q={q}
        setQ={setQ}
        saving={saving}
        selected={selected}
        toggleSelect={toggleSelect}
        clearSelection={() => setSelected(new Set())}
        deleteSelected={deleteSelected}
        deleting={deleting}
        onReload={loadOrders}
        onStartSeparation={(o) => handleMarkSeparation(o as OrderRow)}
        onDispatch={(o) => openDispatchChooser(o as OrderRow)}
        onTogglePaid={(o) => askTogglePaid(o as OrderRow)}
        onUpdate={(id, patch) => updateOrder(id, patch)}
      />
    </div>

    {/* ===================== COMPUTADOR (layout novo) ===================== */}
    <div className="hidden md:block">
      {/* título + ações */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-slate-900">Pedidos</h1>
          <div className="text-[16px] text-slate-500">Acompanhe os pedidos das lojas e avance a operação</div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {selected.size > 0 ? (
            <button type="button" onClick={deleteSelected} disabled={deleting}
              className="flex h-12 items-center gap-2 rounded-xl border-2 border-red-200 bg-white px-5 text-[16px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></svg>
              {deleting ? "Excluindo…" : `Excluir (${selected.size})`}
            </button>
          ) : null}
          <button type="button" onClick={loadOrders} disabled={loading}
            className="flex h-12 items-center gap-2 rounded-xl border-2 border-cyan-600 bg-white px-5 text-[16px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-40">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={["h-5 w-5", loading ? "animate-spin" : ""].join(" ")}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
            Atualizar
          </button>
        </div>
      </div>

      {/* indicadores */}
      <div className="mt-6 grid grid-cols-3 gap-4">
        {[
          { label: "Pedidos na aba", value: String(summary.totalOrders), box: "bg-cyan-50 text-cyan-700",
            icon: <><path d="M3 4h2l2.4 11.2a1 1 0 001 .8h9.2a1 1 0 001-.8L20 8H6.2" /><circle cx="9" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></> },
          { label: "Valor dos pedidos", value: fmtBRL(summary.totalValue), box: "bg-cyan-50 text-cyan-700",
            icon: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></> },
          { label: "Aguardando pagamento", value: `${summary.unpaid} ${summary.unpaid === 1 ? "pedido" : "pedidos"}`, box: "bg-amber-50 text-amber-600",
            sub: summary.overdue > 0 ? `${summary.overdue} vencido${summary.overdue === 1 ? "" : "s"}` : "",
            icon: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18" /></> },
        ].map((k) => (
          <div key={k.label} className="flex items-center gap-4 rounded-2xl border border-slate-100 bg-white px-5 py-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
            <div className={["grid h-14 w-14 shrink-0 place-items-center rounded-2xl", k.box].join(" ")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">{k.icon}</svg>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-medium text-slate-700">{k.label}</div>
              <div className="truncate text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-slate-900">{loading ? "…" : k.value}</div>
              {k.sub ? <div className="truncate text-[13px] font-medium text-red-600">{k.sub}</div> : null}
            </div>
          </div>
        ))}
      </div>

      {/* abas */}
      <div className="mt-6 flex gap-8 border-b border-slate-200">
        {([
          ["RECEBIDO", "Recebidos"],
          ["EM_SEPARACAO", "Em separação"],
          ["SAIU_PARA_ENTREGA", "Em entrega"],
          ["ENTREGUE", "Concluídos"],
        ] as [TabKey, string][]).map(([key, label]) => {
          const active = tab === key;
          return (
            <button key={key} type="button" onClick={() => { setTab(key); setDPage(1); }}
              className={["-mb-px flex items-center gap-2 border-b-[3px] px-1 pb-3 pt-2 text-[17px] transition", active ? "border-cyan-600 font-semibold text-cyan-700" : "border-transparent text-slate-600 hover:text-slate-900"].join(" ")}>
              {label}
              <span className={["rounded-full px-2 py-0.5 text-[13px] font-semibold", active ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-600"].join(" ")}>{counts[key]}</span>
            </button>
          );
        })}
      </div>

      {/* filtros + tabela */}
      <div className="mt-6 rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)] gap-3">
          <label className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5 shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5l-4.5-4.5" /></svg>
            <input value={q} onChange={(e) => { setQ(e.target.value); setDPage(1); }} placeholder="Buscar pedido ou loja"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400" />
          </label>
          <select value={dStore} onChange={(e) => { setDStore(e.target.value); setDPage(1); }}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-[16px] text-slate-800 outline-none focus:border-cyan-500">
            <option value="">Todas as lojas</option>
            {dStoreOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={dPay} onChange={(e) => { setDPay(e.target.value as typeof dPay); setDPage(1); }}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-[16px] text-slate-800 outline-none focus:border-cyan-500">
            <option value="">Pagamento: todos</option>
            <option value="paid">Pagos</option>
            <option value="unpaid">Pendentes</option>
            <option value="overdue">Vencidos</option>
          </select>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="text-[19px] font-bold text-slate-900">
            {tab === "RECEBIDO" ? "Pedidos recebidos" : tab === "EM_SEPARACAO" ? "Pedidos em separação" : tab === "SAIU_PARA_ENTREGA" ? "Pedidos em entrega" : "Pedidos concluídos"}
          </div>
          <select value={dSort} onChange={(e) => setDSort(e.target.value as typeof dSort)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-800 outline-none focus:border-cyan-500">
            <option value="new">Mais recentes primeiro</option>
            <option value="old">Mais antigos primeiro</option>
          </select>
        </div>

        <div className="mt-3">
          {loading ? (
            <div className="py-12 text-center text-slate-500">Carregando…</div>
          ) : dList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-slate-500">Nenhum pedido encontrado nesta aba.</div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full min-w-[860px] border-collapse text-[15px]">
                  <thead>
                    <tr className="bg-slate-50 text-left text-[14px] font-semibold text-slate-700">
                      <th className="w-10 px-2 py-3">
                        <input type="checkbox" aria-label="Selecionar todos desta página"
                          checked={dPageRows.length > 0 && dPageRows.every((o) => selected.has(o.id))}
                          onChange={() => {
                            const all = dPageRows.every((o) => selected.has(o.id));
                            dPageRows.forEach((o) => { if (all ? selected.has(o.id) : !selected.has(o.id)) toggleSelect(o.id); });
                          }}
                          className="h-5 w-5 rounded border-slate-300 accent-cyan-600" />
                      </th>
                      <th className="px-2.5 py-3">Pedido / Loja</th>
                      <th className="px-2.5 py-3">Criado em</th>
                      <th className="px-2.5 py-3">Total</th>
                      <th className="px-2.5 py-3">Pagamento</th>
                      <th className="px-2.5 py-3">Logística</th>
                      <th className="px-2.5 py-3">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dPageRows.map((o) => {
                      const due = o.due_date ?? "";
                      const isOverdue = !!due && !o.is_paid && isPastDateYMD(due);
                      const isSplitChild = !!(o.is_split_child ?? false) || !!o.parent_order_id;
                      const ls = o.logistic_status ?? "RECEBIDO";
                      const method = o.payment_method === "PIX" ? "Pix" : o.payment_method === "CARTAO" ? "Cartão" : o.payment_method === "BOLETO" ? "Boleto" : "";
                      const pay = o.is_paid
                        ? { t: method ? `Pago · ${method}` : "Pago", c: "bg-emerald-50 text-emerald-700", i: <path d="M5 12l5 5L20 7" /> }
                        : isOverdue
                          ? { t: "Vencido", c: "bg-red-50 text-red-600", i: <><path d="M12 3l10 18H2z" /><path d="M12 10v5" /></> }
                          : { t: "Pendente", c: "bg-amber-50 text-amber-700", i: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> };
                      const log = ls === "ENTREGUE"
                        ? { c: "bg-emerald-50 text-emerald-700", i: <path d="M5 12l5 5L20 7" /> }
                        : ls === "SAIU_PARA_ENTREGA"
                          ? { c: "bg-sky-50 text-sky-700", i: <><path d="M2 6h11v10H2zM13 10h4l4 4v2h-8" /><circle cx="6" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></> }
                          : ls === "EM_SEPARACAO"
                            ? { c: "bg-amber-50 text-amber-700", i: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18" /></> }
                            : { c: "bg-slate-100 text-slate-700", i: <><path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1 2h6l1-2h5" /></> };
                      const btnSolid = "inline-flex h-9 w-[136px] items-center justify-center whitespace-nowrap rounded-xl bg-cyan-700 px-2 text-[14px] font-semibold text-white hover:bg-cyan-800 disabled:opacity-50";
                      const btnOutline = "inline-flex h-9 w-[136px] items-center justify-center whitespace-nowrap rounded-xl border-2 border-cyan-600 bg-white px-2 text-[14px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50";
                      const menuItem = "block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50";
                      return (
                        <tr key={o.id} className={["border-t border-slate-100 hover:bg-slate-50/70", selected.has(o.id) ? "bg-cyan-50/40" : ""].join(" ")}>
                          <td className="px-2.5 py-3">
                            <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggleSelect(o.id)} aria-label="Selecionar pedido"
                              className="h-5 w-5 rounded border-slate-300 accent-cyan-600" />
                          </td>
                          <td className="min-w-[155px] px-2.5 py-3">
                            <Link href={`/adm/pedidos/${o.id}`} className="group block">
                              <div className="flex items-center gap-2">
                                <span className="text-[17px] font-bold text-slate-900 group-hover:text-cyan-700">{orderCode(o.id)}</span>
                                {isSplitChild ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[12px] font-semibold text-sky-700">Parcial</span> : null}
                              </div>
                              <div className="text-[14px] text-slate-600">{o.store_name ?? "Loja não vinculada"}</div>
                            </Link>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-3 text-slate-700">
                            {o.created_at ? `${new Date(o.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · ${new Date(o.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "—"}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-3 text-slate-900">
                            {fmtBRL(o.total_with_freight)}
                            {due && !o.is_paid ? <div className={["text-[12px]", isOverdue ? "text-red-600" : "text-slate-500"].join(" ")}>vence {fmtDateOnly(due)}</div> : null}
                          </td>
                          <td className="px-2.5 py-3">
                            <span className={["inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold", pay.c].join(" ")}>
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">{pay.i}</svg>
                              {pay.t}
                            </span>
                          </td>
                          <td className="px-2.5 py-3">
                            <span className={["inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold", log.c].join(" ")}>
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">{log.i}</svg>
                              {ls === "SAIU_PARA_ENTREGA" ? "Em entrega" : getLogisticLabel(ls)}
                            </span>
                          </td>
                          <td className="px-2.5 py-3">
                            <div className="flex items-center gap-1">
                              {ls === "RECEBIDO" ? (
                                <button type="button" onClick={() => handleMarkSeparation(o)} disabled={saving} className={btnSolid}>Iniciar separação</button>
                              ) : ls === "EM_SEPARACAO" && o.delivery_mode !== "RETIRADA" ? (
                                <button type="button" onClick={() => openDispatchChooser(o)} className={btnSolid}>Saída p/ entrega</button>
                              ) : ls === "SAIU_PARA_ENTREGA" ? (
                                <Link href={`/adm/logistica/${o.id}`} className={btnOutline}>Acompanhar</Link>
                              ) : (
                                <Link href={`/adm/pedidos/${o.id}`} className={btnOutline}>Ver pedido</Link>
                              )}
                              <div className="relative">
                                <button type="button" onClick={(e) => { const rc = e.currentTarget.getBoundingClientRect(); const below = window.innerHeight - rc.bottom - 12; const above = rc.top - 12; setDMenuPos(below >= 320 || below >= above ? { top: rc.bottom + 4, right: window.innerWidth - rc.right, maxH: Math.max(160, below) } : { bottom: window.innerHeight - rc.top + 4, right: window.innerWidth - rc.right, maxH: Math.max(160, above) }); setDMenuId((v) => (v === o.id ? null : o.id)); }} title="Mais ações"
                                  className="grid h-9 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                                </button>
                                {dMenuId === o.id ? (
                                  <>
                                    <div className="fixed inset-0 z-40" onClick={() => setDMenuId(null)} onWheel={() => setDMenuId(null)} />
                                    <div className="fixed z-50 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl" style={{ top: dMenuPos.top, bottom: dMenuPos.bottom, right: dMenuPos.right, maxHeight: dMenuPos.maxH }}>
                                      <Link href={`/adm/pedidos/${o.id}`} className={menuItem}>Abrir pedido</Link>
                                      <Link href={`/adm/pedidos/${o.id}?edit=1`} className={menuItem}>Editar pedido</Link>
                                      {o.parent_order_id ? <Link href={`/adm/pedidos/${o.parent_order_id}`} className={menuItem}>Abrir pedido original</Link> : null}
                                      <button type="button" onClick={() => { setDMenuId(null); askTogglePaid(o); }} className={menuItem}>{o.is_paid ? "Desmarcar pago" : "Marcar como pago"}</button>
                                      {ls === "EM_SEPARACAO" ? (
                                        <button type="button" onClick={() => { setDMenuId(null); updateOrder(o.id, { logistic_status: "RECEBIDO" }); }} className={menuItem}>Voltar para Recebido</button>
                                      ) : null}
                                      {ls === "EM_SEPARACAO" && o.delivery_mode !== "RETIRADA" ? null : ls === "RECEBIDO" && o.delivery_mode !== "RETIRADA" ? (
                                        <button type="button" onClick={() => { setDMenuId(null); openDispatchChooser(o); }} className={menuItem}>Saída para entrega</button>
                                      ) : null}
                                      <div className="mt-1 space-y-3 border-t border-slate-100 px-4 py-3">
                                        <label className="block">
                                          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-500">Status do pedido</span>
                                          <select value={o.status} onChange={(e) => updateOrder(o.id, { status: e.target.value })}
                                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-[15px] outline-none focus:border-cyan-500">
                                            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                                          </select>
                                        </label>
                                        <label className="block">
                                          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-500">Vencimento</span>
                                          <input type="date" value={due} onChange={(e) => updateOrder(o.id, { due_date: e.target.value || null })}
                                            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-[15px] outline-none focus:border-cyan-500" />
                                        </label>
                                      </div>
                                    </div>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* paginação */}
              <div className="mt-4 flex items-center justify-between gap-3">
                <div className="text-[15px] text-slate-600">
                  Exibindo {Math.min((dPageSafe - 1) * D_PAGE_SIZE + 1, dList.length)}–{Math.min(dPageSafe * D_PAGE_SIZE, dList.length)} de {dList.length} {dList.length === 1 ? "pedido" : "pedidos"}
                </div>
                {dPages > 1 ? (
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setDPage(Math.max(1, dPageSafe - 1))} disabled={dPageSafe === 1}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">‹</button>
                    {Array.from({ length: dPages }, (_, i) => i + 1)
                      .filter((n) => n === 1 || n === dPages || Math.abs(n - dPageSafe) <= 1)
                      .map((n, i, arr) => (
                        <span key={n} className="flex items-center gap-2">
                          {i > 0 && n - arr[i - 1] > 1 ? <span className="text-slate-400">…</span> : null}
                          <button type="button" onClick={() => setDPage(n)}
                            className={["grid h-10 min-w-10 place-items-center rounded-xl border px-2 text-[15px] font-semibold", n === dPageSafe ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"].join(" ")}>{n}</button>
                        </span>
                      ))}
                    <button type="button" onClick={() => setDPage(Math.min(dPages, dPageSafe + 1))} disabled={dPageSafe >= dPages}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">›</button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 text-[13px] text-slate-500">Clique no pedido para consultar itens e detalhes.</div>
    </div>

      <ManualPaymentModal
        open={payTarget !== null}
        markingPaid={!!payTarget?.patch.is_paid}
        busy={payBusy}
        error={payError}
        onConfirm={confirmPayment}
        onCancel={() => setPayTarget(null)}
      />
      {/* Modal: dispatch chooser */}
      {dispatchOrder ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-3 sm:items-center">
          <div className="w-full max-w-2xl rounded-[30px] border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Saída para entrega</div>
                <h3 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-slate-900">Escolha como este pedido será despachado</h3>
                <div className="mt-2 text-sm text-slate-600"><b>Pedido:</b> {dispatchOrder.id}</div>
                <div className="text-sm text-slate-600"><b>Loja:</b> {dispatchOrder.store_name || "Loja não identificada"}</div>
              </div>
              <button type="button" onClick={closeDispatchChooser} disabled={dispatchSaving}
                className="rounded-[14px] border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                Fechar
              </button>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <ProviderChoiceCard accent="cyan" title="Motorista autônomo"
                subtitle="Abre a logística para preencher motorista, gerar link de rastreio e código de entrega."
                disabled={dispatchSaving} onClick={() => goToLogisticsWithProvider("autonomo")} />
              <ProviderChoiceCard accent="violet" title="Chamar Lalamove"
                subtitle="Abre a logística para cotação, chamada da corrida e acompanhamento da entrega."
                disabled={dispatchSaving} onClick={() => goToLogisticsWithProvider("lalamove")} />
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" disabled={dispatchSaving} onClick={closeDispatchChooser}
                className="inline-flex h-11 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}