"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { requireAdminOrRedirect } from "@/lib/requireAdmin";
import { PageHeader, Card, Input, Badge, Select } from "@/app/components/ui";
import {
  MPill,
  MSheet,
  MSheetButton,
  MChip,
  MSectionLabel,
  MSummary,
  MSearchBar,
  MQuickButton,
  MActionButton,
  MIconRefresh,
  MIconTruck,
  MIconBag,
  MIconBox,
  MIconCalendar,
  MIconChevronRight,
  MIconDots,
  mCardClass,
  shortCode,
  type MTone,
} from "@/app/components/mobileUi";
import {
  DeskHeader, DeskRefreshButton, DeskNotice, DeskKpis, DeskTabs, DeskCard, DeskSearch, DeskTable, DeskEmpty, DeskPill,
  DeskRowMenu, DeskPager, DIcon, dIcons, deskPaginate, deskSelectCls, deskBtnPrimary, deskBtnOutline, deskBtnSecondary,
  deskTdCls, deskTrCls, type DeskPillTone,
} from "@/app/components/desk";

type UnifiedLogisticStatus =
  | "RECEBIDO"
  | "EM_SEPARACAO"
  | "SAIU_PARA_ENTGA"
  | "ENTREGUE";

type DeliveryProvider = "autonomo" | "lalamove";

type OrderRow = {
  id: string;
  store_id: string | null;
  status: string;
  logistic_status: "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE" | null;
  delivery_forecast: string | null;
  created_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  notes: string | null;
  delivery_mode: "RETIRADA" | "FRETE" | null;
  freight_fee: number | null;
  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: "PIX" | "CARTAO" | "BOLETO" | null;
  credit_applied: number | null;
  stores?: {
    id: string;
    name: string | null;
  } | null;
};

type OrderItemAgg = {
  order_id: string;
  lines: number;
  qty_total: number;
  value_total: number;
};

type PrintStoreInfo = {
  id: string;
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
};

type PrintProductEmbed = {
  sku: string | null;
  name: string | null;
  unit: string | null;
  pack_qty: number | null;
  pack_unit: string | null;
};

type PrintItemRow = {
  id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  product_id: string;
  products: PrintProductEmbed | null;
};

type PrintPayload = {
  order: OrderRow;
  storeInfo: PrintStoreInfo | null;
  items: PrintItemRow[];
  totalItens: number;
  frete: number;
  creditApplied: number;
  totalLiquido: number;
};

type PackInfo = {
  perPack?: number;
  perPackKg?: number;
  packLabel: string;
  unitLabel: string;
};

const LOGISTIC_OPTIONS: Array<{
  value: "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA";
  label: string;
}> = [
  { value: "RECEBIDO", label: "Recebido" },
  { value: "EM_SEPARACAO", label: "Em separação" },
  { value: "SAIU_PARA_ENTREGA", label: "Saiu para entrega" },
];

const PACK_RULES: Array<{ match: string; info: PackInfo }> = [
  { match: "bife picanha 120g", info: { perPack: 120, packLabel: "cx", unitLabel: "u" } },
  { match: "bife picanha120g", info: { perPack: 120, packLabel: "cx", unitLabel: "u" } },
  { match: "bife picanha 56g", info: { perPack: 216, packLabel: "cx", unitLabel: "u" } },
  { match: "bife vegetariano", info: { perPack: 20, packLabel: "pct", unitLabel: "u" } },
  { match: "copo milkshake", info: { perPack: 50, packLabel: "pct", unitLabel: "u" } },
  { match: "embalagem batata m", info: { perPack: 800, packLabel: "cx", unitLabel: "u" } },
  { match: "emba batata m", info: { perPack: 800, packLabel: "cx", unitLabel: "u" } },
  { match: "embalagem batata p", info: { perPack: 2250, packLabel: "cx", unitLabel: "u" } },
  { match: "emba batata p", info: { perPack: 2250, packLabel: "cx", unitLabel: "u" } },
  { match: "emba kraft", info: { perPack: 50, packLabel: "pct", unitLabel: "u" } },
  { match: "embalagem kraft", info: { perPack: 50, packLabel: "pct", unitLabel: "u" } },
  { match: "etiqueta de identificacao", info: { perPack: 1000, packLabel: "rolo", unitLabel: "u" } },
  { match: "etiqueta identificacao", info: { perPack: 1000, packLabel: "rolo", unitLabel: "u" } },
  { match: "etiqueta identific", info: { perPack: 1000, packLabel: "rolo", unitLabel: "u" } },
  { match: "molho american burger", info: { perPackKg: 3.5, packLabel: "balde", unitLabel: "kg" } },
  { match: "molho american", info: { perPackKg: 3.5, packLabel: "balde", unitLabel: "kg" } },
  { match: "molho barbecue", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "molho barbacue", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "barbecue whisky", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "barbacue whisky", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "barbecue wisky", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "barbacue wisky", info: { perPackKg: 0.397, packLabel: "frasco", unitLabel: "kg" } },
  { match: "pao hb", info: { perPack: 48, packLabel: "cx", unitLabel: "u" } },
  { match: "papel acoplado", info: { perPack: 1000, packLabel: "fardo", unitLabel: "u" } },
  { match: "sache baconese", info: { perPack: 60, packLabel: "cx", unitLabel: "u" } },
  { match: "sache maionese temperada", info: { perPack: 60, packLabel: "cx", unitLabel: "u" } },
];

function fmtDT(v: string | null | undefined) {
  if (!v) return "-";
  try { return new Date(v).toLocaleString("pt-BR"); } catch { return String(v); }
}

function fmtDate(v: string | null | undefined) {
  if (!v) return "-";
  try { return new Date(`${v}T12:00:00`).toLocaleDateString("pt-BR"); } catch { return String(v); }
}

function todayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtBRL(v: number | null | undefined) {
  return Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function onlyDigits(v: string | null | undefined) { return (v ?? "").replace(/\D/g, ""); }

function fmtCNPJ(v: string | null | undefined) {
  const d = onlyDigits(v);
  if (d.length !== 14) return v ?? "-";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function fmtNumBR(v: number) {
  const rounded = Math.round((v + Number.EPSILON) * 100) / 100;
  const isInt = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  return isInt ? String(Math.round(rounded)) : rounded.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function normTxt(s: string) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

function getPackInfo(productName: string | null | undefined): PackInfo | null {
  const n = normTxt(productName || "");
  if (!n) return null;
  return PACK_RULES.find((r) => n.includes(r.match))?.info ?? null;
}

function ceilPacks(qty: number, pack: PackInfo) {
  const q = Number(qty) || 0;
  if (pack.perPackKg && pack.perPackKg > 0) return Math.ceil(q / pack.perPackKg);
  if (pack.perPack && pack.perPack > 0) return Math.ceil(q / pack.perPack);
  return 0;
}

function packBaseText(pack: PackInfo) {
  if (pack.perPackKg && pack.perPackKg > 0) return `${fmtNumBR(pack.perPackKg)}${pack.unitLabel}/${pack.packLabel}`;
  if (pack.perPack && pack.perPack > 0) return `${fmtNumBR(pack.perPack)}${pack.unitLabel}/${pack.packLabel}`;
  return `-${pack.unitLabel}/${pack.packLabel}`;
}

function logisticTone(status: OrderRow["logistic_status"]) {
  if (status === "ENTREGUE") return "green" as const;
  if (status === "SAIU_PARA_ENTREGA") return "blue" as const;
  if (status === "EM_SEPARACAO") return "yellow" as const;
  return "neutral" as const;
}

function logisticLabel(status: OrderRow["logistic_status"]) {
  if (status === "RECEBIDO") return "Recebido";
  if (status === "EM_SEPARACAO") return "Em separação";
  if (status === "SAIU_PARA_ENTREGA") return "Saiu para entrega";
  if (status === "ENTREGUE") return "Entregue";
  return "—";
}

function deliveryModeLabel(mode: OrderRow["delivery_mode"]) {
  if (mode === "FRETE") return "Frete";
  if (mode === "RETIRADA") return "Retirada";
  return "-";
}

function paymentLabel(method: OrderRow["payment_method"]) {
  if (method === "PIX") return "PIX";
  if (method === "CARTAO") return "Cartão";
  if (method === "BOLETO") return "Boleto";
  return "-";
}

function sortOrdersForExpedition(a: OrderRow, b: OrderRow) {
  const today = todayYMD();
  const aLate = !!a.delivery_forecast && a.delivery_forecast < today;
  const bLate = !!b.delivery_forecast && b.delivery_forecast < today;
  if (aLate !== bLate) return aLate ? -1 : 1;
  const aToday = a.delivery_forecast === today;
  const bToday = b.delivery_forecast === today;
  if (aToday !== bToday) return aToday ? -1 : 1;
  const statusWeight = (s: OrderRow["logistic_status"]) => {
    if (s === "EM_SEPARACAO") return 0;
    if (s === "RECEBIDO") return 1;
    if (s === "SAIU_PARA_ENTREGA") return 2;
    return 3;
  };
  const swA = statusWeight(a.logistic_status ?? "RECEBIDO");
  const swB = statusWeight(b.logistic_status ?? "RECEBIDO");
  if (swA !== swB) return swA - swB;
  const fa = a.delivery_forecast || "9999-12-31";
  const fb = b.delivery_forecast || "9999-12-31";
  if (fa !== fb) return fa.localeCompare(fb);
  return (b.created_at || "").localeCompare(a.created_at || "");
}

/* data curta no celular: 04/12 09:08 */
function mShortDT(v: string | null | undefined) {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* cor da etiqueta de status no celular */
function mLogisticTone(status: OrderRow["logistic_status"]): MTone {
  if (status === "EM_SEPARACAO") return "amber";
  if (status === "SAIU_PARA_ENTREGA") return "violet";
  if (status === "ENTREGUE") return "green";
  return "blue";
}

function PrimaryActionButton({ children, onClick, disabled, fullWidth, tone = "cyan" }: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean; fullWidth?: boolean; tone?: "cyan" | "amber" | "green" | "violet";
}) {
  const toneClass = tone === "amber" ? "bg-amber-500 hover:bg-amber-600"
    : tone === "green" ? "bg-emerald-600 hover:bg-emerald-700"
    : tone === "violet" ? "bg-violet-600 hover:bg-violet-700"
    : "bg-cyan-600 hover:bg-cyan-700";
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold text-white transition", toneClass, "disabled:cursor-not-allowed disabled:opacity-50", fullWidth ? "w-full" : ""].join(" ")}>
      {children}
    </button>
  );
}

function SecondaryActionButton({ children, onClick, disabled, fullWidth }: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean; fullWidth?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition", "border border-slate-200 bg-white text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] hover:bg-slate-50", "disabled:cursor-not-allowed disabled:opacity-50", fullWidth ? "w-full" : ""].join(" ")}>
      {children}
    </button>
  );
}

function SummaryBox({ title, value, subtitle }: { title: string; value: string; subtitle?: string; }) {
  return (
    <div className="rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-slate-900">{value}</div>
      {subtitle ? <div className="mt-1 text-xs text-slate-500">{subtitle}</div> : null}
    </div>
  );
}

function ProviderChoiceCard({ title, subtitle, accent, onClick, disabled, active }: {
  title: string; subtitle: string; accent: "cyan" | "violet"; onClick?: () => void; disabled?: boolean; active?: boolean;
}) {
  const toneClass = active
    ? accent === "violet"
      ? "border-violet-500 bg-violet-100 ring-2 ring-violet-400"
      : "border-cyan-500 bg-cyan-100 ring-2 ring-cyan-400"
    : accent === "violet"
      ? "border-violet-200 bg-violet-50 hover:bg-violet-100"
      : "border-cyan-200 bg-cyan-50 hover:bg-cyan-100";
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["w-full rounded-[24px] border p-4 text-left transition", toneClass, "disabled:cursor-not-allowed disabled:opacity-50"].join(" ")}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold text-slate-900">{title}</div>
        {active ? <span className="text-xs font-semibold text-slate-700 bg-white rounded-full px-2 py-0.5 border">✓ Selecionado</span> : null}
      </div>
      <div className="mt-1 text-sm text-slate-600">{subtitle}</div>
    </button>
  );
}

export default function AdmExpedicaoPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [itemAggMap, setItemAggMap] = useState<Record<string, OrderItemAgg>>({});

  const [search, setSearch] = useState("");
  const [filterLogistic, setFilterLogistic] = useState("all");
  const [filterDeliveryMode, setFilterDeliveryMode] = useState("all");
  const [filterForecast, setFilterForecast] = useState("all");

  const [printMode, setPrintMode] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintPayload | null>(null);

  const [dispatchChooserOpen, setDispatchChooserOpen] = useState(false);
  const [dispatchOrder, setDispatchOrder] = useState<OrderRow | null>(null);
  const [dispatchSaving, setDispatchSaving] = useState(false);

  // Geração de código de retirada
  const [generatingPickupId, setGeneratingPickupId] = useState<string | null>(null);

  // Seleção múltipla para rota
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [routeProvider, setRouteProvider] = useState<"autonomo" | "lalamove">("autonomo");
  const [routeDriverName, setRouteDriverName] = useState("");
  const [routeDriverPhone, setRouteDriverPhone] = useState("");
  const [routeNotes, setRouteNotes] = useState("");
  const [creatingRoute, setCreatingRoute] = useState(false);
  const [createdRouteToken, setCreatedRouteToken] = useState<string | null>(null);

  // só visual (celular): folhas de filtros e de ações do pedido
  const [mFilterOpen, setMFilterOpen] = useState(false);
  const [mActionOrder, setMActionOrder] = useState<OrderRow | null>(null);
  const [dPage, setDPage] = useState(1); // computador: página da tabela

  useEffect(() => {
    (async () => {
      const ok = await requireAdminOrRedirect(router);
      if (!ok) return;
      await loadOrders();
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    const onAfterPrint = () => setPrintMode(false);
    window.addEventListener("afterprint", onAfterPrint);
    return () => window.removeEventListener("afterprint", onAfterPrint);
  }, []);

  useEffect(() => {
    if (!dispatchChooserOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !dispatchSaving) {
        setDispatchChooserOpen(false);
        setDispatchOrder(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatchChooserOpen, dispatchSaving]);

  async function loadOrders() {
    setMsg("");
    const { data, error } = await supabase
      .from("orders")
      .select(`id, store_id, status, logistic_status, delivery_forecast, created_at, submitted_at, approved_at, notes, delivery_mode, freight_fee, is_paid, paid_at, payment_method, credit_applied, stores:stores (id, name)`)
      .in("status", ["submitted", "approved"])
      .neq("logistic_status", "ENTREGUE")
      .order("created_at", { ascending: false });

    if (error) { setMsg(error.message); setOrders([]); setItemAggMap({}); return; }

    const normalized: OrderRow[] = (data ?? []).map((row: any) => ({
      id: row.id, store_id: row.store_id, status: row.status,
      logistic_status: (row.logistic_status ?? "RECEBIDO") as OrderRow["logistic_status"],
      delivery_forecast: row.delivery_forecast ?? null, created_at: row.created_at ?? null,
      submitted_at: row.submitted_at ?? null, approved_at: row.approved_at ?? null,
      notes: row.notes ?? null, delivery_mode: row.delivery_mode ?? null,
      freight_fee: row.freight_fee ?? null, is_paid: row.is_paid ?? null,
      paid_at: row.paid_at ?? null, payment_method: row.payment_method ?? null,
      credit_applied: row.credit_applied ?? null,
      stores: Array.isArray(row.stores) ? row.stores[0] ?? null : row.stores ?? null,
    }));

    setOrders(normalized);

    const orderIds = normalized.map((o) => o.id);
    if (orderIds.length === 0) { setItemAggMap({}); return; }

    const { data: itemsData, error: itemsError } = await supabase
      .from("order_items").select("order_id,qty,unit_cost").in("order_id", orderIds);

    if (itemsError) { setItemAggMap({}); return; }

    const map: Record<string, OrderItemAgg> = {};
    for (const row of itemsData ?? []) {
      const orderId = String((row as any).order_id || "");
      if (!orderId) continue;
      if (!map[orderId]) map[orderId] = { order_id: orderId, lines: 0, qty_total: 0, value_total: 0 };
      map[orderId].lines += 1;
      map[orderId].qty_total += Number((row as any).qty ?? 0);
      map[orderId].value_total += Number((row as any).qty ?? 0) * Number((row as any).unit_cost ?? 0);
    }
    setItemAggMap(map);
  }

  async function updateOrder(orderId: string, patch: Partial<OrderRow>, successMessage?: string) {
    setSavingId(orderId);
    setMsg("");

    // Se está alterando logistic_status, passa pela API que tem as validações de bloqueio
    if (patch.logistic_status !== undefined) {
      // ENTREGUE não pode ser marcado manualmente aqui
      if (patch.logistic_status === "ENTREGUE") {
        setMsg("O status 'Entregue' só pode ser marcado automaticamente via código de confirmação ou pela Lalamove.");
        setSavingId(null);
        return;
      }
      const response = await fetch(`/api/logistica/admin/order/${orderId}/set-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryStatus: patch.logistic_status }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        setMsg(data.message || "Erro ao atualizar status.");
        setSavingId(null);
        return;
      }
      setOrders((prev) => prev.map((order) => order.id === orderId ? { ...order, ...patch } : order));
      setSavingId(null);
      if (successMessage) setMsg(successMessage);
      return;
    }

    // Para outros campos (não logistic_status), atualiza diretamente
    const { error } = await supabase.from("orders").update(patch).eq("id", orderId);
    if (error) { setMsg(error.message); setSavingId(null); return; }
    setOrders((prev) => prev.map((order) => order.id === orderId ? { ...order, ...patch } : order));
    setSavingId(null);
    if (successMessage) setMsg(successMessage);
  }

  function closeDispatchChooser() {
    if (dispatchSaving) return;
    setDispatchChooserOpen(false);
    setDispatchOrder(null);
  }

  async function handleGeneratePickupCode(order: OrderRow) {
    setGeneratingPickupId(order.id);
    setMsg("");
    try {
      // Marca em separação — a API já gera o código de retirada automaticamente
      const response = await fetch(`/api/logistica/admin/order/${order.id}/mark-separation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      console.log("[mark-separation] response:", response.status, data);
      if (!response.ok || !data.ok) {
        const errMsg = data.message || "Erro ao gerar código de retirada.";
        console.error("[mark-separation] erro:", errMsg);
        setMsg(errMsg);
        return;
      }
      // Atualiza o status localmente
      setOrders((prev) => prev.map((o) =>
        o.id === order.id ? { ...o, logistic_status: "EM_SEPARACAO" } : o
      ));
      setMsg(data.message || "Código de retirada gerado! O cliente já pode confirmar no portal.");
    } catch (err) {
      console.error("[mark-separation] exception:", err);
      setMsg("Erro ao gerar código de retirada.");
    } finally {
      setGeneratingPickupId(null);
    }
  }

  function openDispatchChooser(order: OrderRow) {
    if (order.delivery_mode === "RETIRADA") return;
    setDispatchOrder(order);
    setDispatchChooserOpen(true);
  }

  async function goToLogisticsWithProvider(provider: DeliveryProvider) {
    if (!dispatchOrder) return;
    setDispatchSaving(true);
    setSavingId(dispatchOrder.id);
    setMsg("");
    try {
      const currentStatus = dispatchOrder.logistic_status ?? "RECEBIDO";
      if (currentStatus === "RECEBIDO") {
        const { error } = await supabase.from("orders").update({ logistic_status: "EM_SEPARACAO" }).eq("id", dispatchOrder.id);
        if (error) { setMsg(error.message); return; }
        setOrders((prev) => prev.map((o) => o.id === dispatchOrder.id ? { ...o, logistic_status: "EM_SEPARACAO" } : o));
      }
      setDispatchChooserOpen(false);
      setDispatchOrder(null);
      router.push(`/adm/logistica/${dispatchOrder.id}?mode=dispatch&provider=${provider}`);
    } finally {
      setDispatchSaving(false);
      setSavingId(null);
    }
  }

  function toggleSelection(orderId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  async function handleCreateRoute() {
    if (selectedIds.size < 2) {
      setMsg("Selecione pelo menos 2 pedidos para criar uma rota.");
      return;
    }

    setCreatingRoute(true);
    setMsg("");

    try {
      const response = await fetch("/api/logistica/rotas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderIds: Array.from(selectedIds),
          provider: routeProvider,
          driverName: routeDriverName.trim() || null,
          driverPhone: routeDriverPhone.trim() || null,
          notes: routeNotes.trim() || null,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setMsg(data.message || "Erro ao criar rota.");
        return;
      }

      setRouteModalOpen(false);

      if (routeProvider === "lalamove" && data.route?.id) {
        // Rota Lalamove — vai para logística do primeiro pedido com routeId na URL
        const firstOrderId = Array.from(selectedIds)[0];
        router.push(`/adm/logistica/${firstOrderId}?mode=dispatch&provider=lalamove&routeId=${data.route.id}`);
        return;
      }

      // Motorista autônomo — mostra o link na expedição
      setCreatedRouteToken(data.trackingToken);
      await loadOrders();
      exitSelectionMode();
    } catch {
      setMsg("Erro ao criar rota.");
    } finally {
      setCreatingRoute(false);
    }
  }

  async function handlePrintOrder(order: OrderRow) {
    setPrintingId(order.id);
    setMsg("");
    try {
      let storeInfo: PrintStoreInfo | null = null;
      if (order.store_id) {
        const { data: storeData } = await supabase.from("stores")
          .select("id,name,legal_name,cnpj,ie,ind_ie_dest,email_nf,phone_nf,address_zip,address_street,address_number,address_complement,address_neighborhood,city,state")
          .eq("id", order.store_id).maybeSingle();
        storeInfo = (storeData ?? null) as PrintStoreInfo | null;
      }

      const { data: itemsData, error: itemsError } = await supabase.from("order_items")
        .select("id,qty,unit,unit_cost,product_id, products:products (sku,name,unit,pack_qty,pack_unit)").eq("order_id", order.id);
      if (itemsError) throw new Error(itemsError.message);

      const items: PrintItemRow[] = (itemsData ?? []).map((row: any) => {
        const raw = row?.products;
        const prod = Array.isArray(raw) ? raw[0] ?? null : raw ?? null;
        console.log("[DEBUG print] produto:", prod?.name, "| pack_qty:", prod?.pack_qty);
        return { id: row.id, qty: Number(row.qty ?? 0), unit: row.unit ?? null, unit_cost: row.unit_cost ?? null, product_id: row.product_id, products: prod };
      });

      const totalItens = items.reduce((acc, item) => acc + Number(item.qty ?? 0) * Number(item.unit_cost ?? 0), 0);
      const frete = order.delivery_mode === "FRETE" ? Number(order.freight_fee ?? 0) : 0;
      const creditApplied = Number(order.credit_applied ?? 0);
      const totalLiquido = Math.max(totalItens + frete - creditApplied, 0);

      setPrintPayload({ order, storeInfo, items, totalItens, frete, creditApplied, totalLiquido });
      setPrintMode(true);
      setTimeout(() => window.print(), 300);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Erro ao preparar impressão.");
      setPrintMode(false);
    } finally {
      setPrintingId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = todayYMD();
    return orders.filter((order) => {
      const storeName = (order.stores?.name || "").toLowerCase();
      const matchText = !q || order.id.toLowerCase().includes(q) || storeName.includes(q);
      const matchLogistic = filterLogistic === "all" ? true : (order.logistic_status ?? "RECEBIDO") === filterLogistic;
      const matchDeliveryMode = filterDeliveryMode === "all" ? true : (order.delivery_mode ?? "") === filterDeliveryMode;
      const forecast = order.delivery_forecast ?? "";
      const matchForecast = filterForecast === "all" ? true
        : filterForecast === "today" ? forecast === today
        : filterForecast === "late" ? !!forecast && forecast < today
        : filterForecast === "empty" ? !forecast : true;
      return matchText && matchLogistic && matchDeliveryMode && matchForecast;
    }).sort(sortOrdersForExpedition);
  }, [orders, search, filterLogistic, filterDeliveryMode, filterForecast]);

  const counts = useMemo(() => {
    const today = todayYMD();
    return {
      total: filtered.length,
      recebido: filtered.filter((o) => (o.logistic_status ?? "RECEBIDO") === "RECEBIDO").length,
      separacao: filtered.filter((o) => o.logistic_status === "EM_SEPARACAO").length,
      rota: filtered.filter((o) => o.logistic_status === "SAIU_PARA_ENTREGA").length,
      hoje: filtered.filter((o) => o.delivery_forecast === today).length,
      atrasados: filtered.filter((o) => !!o.delivery_forecast && o.delivery_forecast < today).length,
    };
  }, [filtered]);

  const selectedOrders = useMemo(
    () => filtered.filter((o) => selectedIds.has(o.id)),
    [filtered, selectedIds]
  );

  const routeLink = createdRouteToken
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/entrega/rota/${createdRouteToken}`
    : null;

  return (
    <>
    <div className="md:space-y-5 no-print" id="page-content">
      <style jsx global>{`
        @page { size: A4 portrait; margin: 10mm; }
        .print-only { display: none; }
        @media print {
          html, body {
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print, .no-print * { display: none !important; }
          #print-area { display: block !important; }
          .print-only { display: block !important; }
          .print-section { break-inside: avoid; page-break-inside: avoid; border: 1px solid #000 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; margin-bottom: 10px !important; padding: 10px !important; }
          .print-grid-2 { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 8px !important; }
          .print-grid-3 { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 8px !important; }
          .print-grid-4 { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 8px !important; }
          .print-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; }
          .print-table th, .print-table td { border: 1px solid #000; padding: 6px 7px; vertical-align: top; text-align: left; word-break: break-word; }
          .print-table th { background: #f1f5f9 !important; font-weight: 700; }
          .print-label { font-size: 10px; line-height: 1.2; font-weight: 700; color: #475569 !important; text-transform: uppercase; }
          .print-value { margin-top: 2px; font-size: 12px; line-height: 1.35; color: #0f172a !important; font-weight: 600; word-break: break-word; }
          .print-title { font-size: 18px; font-weight: 800; color: #000 !important; letter-spacing: 0.02em; }
          .print-subtitle { font-size: 11px; color: #334155 !important; }
          .print-box { border: 1px solid #000; padding: 8px; min-height: 54px; }
          .print-total-box { border: 1.5px solid #000; padding: 8px; background: #fff !important; }
          .print-total-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #334155 !important; }
          .print-total-value { margin-top: 4px; font-size: 16px; font-weight: 800; color: #000 !important; }
          .print-note-box { min-height: 58px; border: 1px solid #000; padding: 8px; white-space: pre-wrap; font-size: 11px; }
        }
      `}</style>

      {/* ===== Celular (layout de app) ===== */}
      <div className="-mx-4 -my-4 md:hidden">
        <div className="px-4 pt-4">
          <MSummary
            items={[
              { label: "Na fila", value: counts.total },
              { label: "Para hoje", value: counts.hoje },
              { label: "Atrasados", value: counts.atrasados, danger: counts.atrasados > 0 },
            ]}
          />

          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <MQuickButton onClick={() => router.push("/adm/expedicao/mapa-separacao")}>
              <MIconBox />
              Mapa de separação
            </MQuickButton>
            <MQuickButton onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}>
              <MIconTruck />
              {selectionMode ? "Cancelar rota" : "Montar rota"}
            </MQuickButton>
            <MQuickButton onClick={loadOrders}>
              <MIconRefresh />
              Atualizar
            </MQuickButton>
          </div>

          <div className="mt-4">
            <MSearchBar
              value={search}
              onChange={setSearch}
              placeholder="Buscar pedido ou loja"
              onFilter={() => setMFilterOpen(true)}
              filtersOn={filterDeliveryMode !== "all" || filterForecast !== "all"}
            />
          </div>

          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { value: "all", label: "Todos" },
              { value: "RECEBIDO", label: "Recebidos" },
              { value: "EM_SEPARACAO", label: "Em separação" },
              { value: "SAIU_PARA_ENTREGA", label: "Em rota" },
            ].map((o) => (
              <span key={o.value} className="shrink-0">
                <MChip active={filterLogistic === o.value} onClick={() => setFilterLogistic(o.value)}>
                  {o.label}
                </MChip>
              </span>
            ))}
          </div>
        </div>

        <div className={["min-h-[50vh] bg-slate-50 px-4 pt-5", selectionMode ? "pb-28" : "pb-6"].join(" ")}>
          {msg ? (
            <div className="mb-4 whitespace-pre-wrap rounded-2xl border border-slate-200 bg-white p-4 text-[15px] text-slate-700">{msg}</div>
          ) : null}

          {createdRouteToken && routeLink ? (
            <div className="mb-4 rounded-[22px] border border-green-200 bg-green-50 p-4">
              <div className="text-[16px] font-bold text-green-900">✅ Rota criada com sucesso!</div>
              <div className="mt-1 text-[15px] text-green-700">Envie o link abaixo para o motorista:</div>
              <div className="mt-2 break-all rounded-xl border border-green-200 bg-white p-3 text-[14px] font-semibold text-slate-900">{routeLink}</div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(routeLink)}
                  className="h-11 rounded-xl bg-green-600 text-[15px] font-semibold text-white"
                >
                  Copiar link
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Sua rota de entregas: ${routeLink}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="grid h-11 place-items-center rounded-xl border border-green-200 bg-white text-[15px] font-semibold text-green-700"
                >
                  WhatsApp
                </a>
              </div>
              <button
                type="button"
                onClick={() => setCreatedRouteToken(null)}
                className="mt-2 h-10 w-full rounded-xl text-[15px] font-semibold text-slate-600"
              >
                Fechar
              </button>
            </div>
          ) : null}

          {selectionMode ? (
            <div className="mb-4 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-[15px] text-violet-800">
              Toque nos pedidos para montar a rota. Escolha pelo menos 2.
            </div>
          ) : null}

          <div className="mb-4 flex items-center justify-between">
            <div className="text-[17px] font-bold text-slate-900">
              {filtered.length} {filtered.length === 1 ? "pedido na fila" : "pedidos na fila"}
            </div>
            {filtered.length > 0 ? (
              <button
                type="button"
                onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
                className="text-[16px] font-medium text-cyan-700"
              >
                {selectionMode ? "Cancelar" : "Selecionar"}
              </button>
            ) : null}
          </div>

          {loading ? (
            <div className="py-10 text-center text-slate-500">Carregando…</div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
              Nenhum pedido pendente na fila de expedição.
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((order) => {
                const currentStatus = order.logistic_status ?? "RECEBIDO";
                const saving = savingId === order.id;
                const agg = itemAggMap[order.id];
                const today = todayYMD();
                const forecastLate = !!order.delivery_forecast && order.delivery_forecast < today && currentStatus !== "ENTREGUE";
                const forecastToday = order.delivery_forecast === today;
                const isSelected = selectedIds.has(order.id);
                const isPickup = order.delivery_mode === "RETIRADA";
                const generating = generatingPickupId === order.id;

                // mesmo botão que o computador usa, escolhido pela etapa do pedido
                let primary: { label: string; run: () => void; solid: boolean; disabled: boolean };
                if (currentStatus === "RECEBIDO") {
                  primary = isPickup
                    ? { label: generating ? "Gerando..." : "Iniciar separação", run: () => handleGeneratePickupCode(order), solid: true, disabled: saving || generating }
                    : { label: "Iniciar separação", run: () => updateOrder(order.id, { logistic_status: "EM_SEPARACAO" }, "Em separação."), solid: true, disabled: saving };
                } else if (currentStatus === "EM_SEPARACAO" && !isPickup) {
                  primary = { label: "Sair para entrega", run: () => openDispatchChooser(order), solid: true, disabled: saving };
                } else {
                  primary = { label: "Ver pedido", run: () => router.push(`/adm/expedicao/pedido/${order.id}`), solid: false, disabled: saving };
                }

                return (
                  <div
                    key={order.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => (selectionMode ? toggleSelection(order.id) : router.push(`/adm/expedicao/pedido/${order.id}`))}
                    className={[
                      mCardClass,
                      "transition active:scale-[0.995]",
                      isSelected ? "!border-violet-400 ring-2 ring-violet-200" : forecastLate ? "!border-red-200" : "",
                    ].join(" ")}
                  >
                    <div className="flex items-start gap-3 px-1">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[19px] font-extrabold uppercase tracking-[-0.01em] text-slate-900">
                          {order.stores?.name || "Loja não identificada"}
                        </div>
                        <div className="mt-1 text-[15px] text-slate-500">
                          {shortCode(order.id)} <span className="mx-1">•</span> {mShortDT(order.created_at)}
                        </div>
                      </div>
                      <div className="shrink-0 pt-0.5 text-[19px] font-bold text-slate-900">{fmtBRL(agg?.value_total ?? 0)}</div>
                      {selectionMode ? (
                        <span
                          className={[
                            "mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-white",
                            isSelected ? "border-violet-600 bg-violet-600" : "border-slate-300",
                          ].join(" ")}
                        >
                          {isSelected ? "✓" : ""}
                        </span>
                      ) : (
                        <button
                          type="button"
                          title="Mais opções"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMActionOrder(order);
                          }}
                          className="-mr-1 -mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-700 active:bg-slate-100"
                        >
                          <MIconDots />
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2 px-1">
                      <MPill tone={mLogisticTone(currentStatus)}>{logisticLabel(currentStatus)}</MPill>
                      {forecastLate ? <MPill tone="red">Atrasado</MPill> : forecastToday ? <MPill tone="blue">Hoje</MPill> : null}
                    </div>

                    <div className="mt-3 space-y-2 px-1 text-[16px] text-slate-800">
                      <div className="flex items-center gap-3">
                        <span className="text-slate-700">{isPickup ? <MIconBag /> : <MIconTruck />}</span>
                        {order.delivery_mode === "FRETE" ? (
                          <span>
                            Entrega
                            {Number(order.freight_fee) > 0 ? <span className="text-slate-500"> · frete {fmtBRL(order.freight_fee)}</span> : null}
                          </span>
                        ) : isPickup ? (
                          "Retirada"
                        ) : (
                          <span className="text-slate-500">Entrega não definida</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-700"><MIconBox /></span>
                        <span>
                          {agg?.lines ?? 0} {(agg?.lines ?? 0) === 1 ? "item" : "itens"}
                          <span className="text-slate-500"> · aprovado {mShortDT(order.approved_at)}</span>
                        </span>
                      </div>
                    </div>

                    {!selectionMode ? (
                      <>
                        <div
                          className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-slate-700"><MIconCalendar /></span>
                          <span className="text-[15px] text-slate-600">Previsão</span>
                          <input
                            type="date"
                            value={order.delivery_forecast ?? ""}
                            onChange={(e) => updateOrder(order.id, { delivery_forecast: e.target.value || null }, "Previsão atualizada.")}
                            disabled={saving}
                            className="ml-auto h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-slate-900 outline-none focus:border-cyan-500 disabled:opacity-50"
                          />
                        </div>

                        {isPickup && order.logistic_status === "EM_SEPARACAO" ? (
                          <div className="mt-3 rounded-xl border border-cyan-100 bg-cyan-50 p-3 text-[14px] text-cyan-800">
                            🔐 Código de retirada gerado — o cliente já pode confirmar em <b>Pedidos → Acompanhar entrega</b> no portal. Quando confirmar, o pedido sai desta lista sozinho.
                          </div>
                        ) : null}

                        {order.notes ? (
                          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[14px] text-slate-600">
                            <span className="font-semibold text-slate-700">Obs.: </span>
                            <span className="whitespace-pre-wrap">{order.notes}</span>
                          </div>
                        ) : null}

                        <div className="mt-3 border-t border-slate-200" />
                        <MActionButton
                          className="mt-3"
                          solid={primary.solid}
                          disabled={primary.disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            primary.run();
                          }}
                        >
                          {primary.label}
                          <MIconChevronRight />
                        </MActionButton>
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && filtered.length > 0 && !selectionMode ? (
            <div className="mt-5 text-center text-[14px] text-slate-500">Toque no pedido para ver os detalhes</div>
          ) : null}
        </div>

        {/* barra de rota (modo seleção) */}
        {selectionMode ? (
          <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 px-4 pb-3">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="flex-1 pl-1 text-[15px] font-semibold text-slate-700">
                {selectedIds.size} {selectedIds.size === 1 ? "selecionado" : "selecionados"}
              </div>
              <button
                type="button"
                disabled={selectedIds.size < 2}
                onClick={() => setRouteModalOpen(true)}
                className="h-11 rounded-xl bg-violet-600 px-4 text-[15px] font-semibold text-white disabled:opacity-40"
              >
                Criar rota
              </button>
            </div>
          </div>
        ) : null}

        {/* filtros */}
        <MSheet open={mFilterOpen} onClose={() => setMFilterOpen(false)} title="Filtros">
          <MSectionLabel first>Status logístico</MSectionLabel>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { value: "all", label: "Todos" },
              { value: "RECEBIDO", label: "Recebido" },
              { value: "EM_SEPARACAO", label: "Em separação" },
              { value: "SAIU_PARA_ENTREGA", label: "Saiu para entrega" },
            ].map((o) => (
              <MChip key={o.value} active={filterLogistic === o.value} onClick={() => setFilterLogistic(o.value)}>
                {o.label}
              </MChip>
            ))}
          </div>

          <MSectionLabel>Entrega</MSectionLabel>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { value: "all", label: "Todas" },
              { value: "FRETE", label: "Frete" },
              { value: "RETIRADA", label: "Retirada" },
            ].map((o) => (
              <MChip key={o.value} active={filterDeliveryMode === o.value} onClick={() => setFilterDeliveryMode(o.value)}>
                {o.label}
              </MChip>
            ))}
          </div>

          <MSectionLabel>Previsão</MSectionLabel>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { value: "all", label: "Todas" },
              { value: "today", label: "Hoje" },
              { value: "late", label: "Atrasadas" },
              { value: "empty", label: "Sem previsão" },
            ].map((o) => (
              <MChip key={o.value} active={filterForecast === o.value} onClick={() => setFilterForecast(o.value)}>
                {o.label}
              </MChip>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setFilterLogistic("all");
                setFilterDeliveryMode("all");
                setFilterForecast("all");
              }}
              className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700"
            >
              Limpar
            </button>
            <button type="button" onClick={() => setMFilterOpen(false)} className="h-12 rounded-xl bg-cyan-600 font-semibold text-white">
              Ver {filtered.length} {filtered.length === 1 ? "pedido" : "pedidos"}
            </button>
          </div>
        </MSheet>

        {/* ações do pedido (⋯) */}
        <MSheet
          open={!!mActionOrder}
          onClose={() => setMActionOrder(null)}
          title={mActionOrder ? `Pedido ${shortCode(mActionOrder.id)} · ${mActionOrder.stores?.name || "Loja"}` : ""}
        >
          {mActionOrder ? (() => {
            const o = mActionOrder;
            const busy = savingId === o.id;
            const close = () => setMActionOrder(null);
            return (
              <div className="-mx-2">
                <MSheetButton onClick={() => { close(); router.push(`/adm/expedicao/pedido/${o.id}`); }}>Ver pedido</MSheetButton>
                <MSheetButton disabled={busy || printingId === o.id} onClick={() => { close(); handlePrintOrder(o); }}>
                  {printingId === o.id ? "Preparando..." : "Imprimir pedido"}
                </MSheetButton>
                <MSheetButton disabled={busy} onClick={() => { close(); updateOrder(o.id, { logistic_status: "RECEBIDO" }, "Marcado como recebido."); }}>
                  Marcar como recebido
                </MSheetButton>
                {o.delivery_mode === "RETIRADA" ? (
                  <MSheetButton
                    disabled={busy || generatingPickupId === o.id || o.logistic_status === "EM_SEPARACAO"}
                    onClick={() => { close(); handleGeneratePickupCode(o); }}
                  >
                    {o.logistic_status === "EM_SEPARACAO" ? "✓ Em separação (código gerado)" : "Em separação + código de retirada"}
                  </MSheetButton>
                ) : (
                  <MSheetButton disabled={busy} onClick={() => { close(); updateOrder(o.id, { logistic_status: "EM_SEPARACAO" }, "Em separação."); }}>
                    Marcar em separação
                  </MSheetButton>
                )}
                {o.delivery_mode !== "RETIRADA" ? (
                  <MSheetButton disabled={busy} onClick={() => { close(); openDispatchChooser(o); }}>
                    Sair para entrega
                  </MSheetButton>
                ) : null}
              </div>
            );
          })() : null}
        </MSheet>
      </div>

      {/* ===== Computador (layout novo) ===== */}
      <div className="hidden space-y-6 md:block">
        <DeskHeader
          title="Expedição"
          subtitle="Fila de pedidos para separar e despachar."
          actions={selectionMode ? (
            <>
              <button type="button" onClick={exitSelectionMode} className={deskBtnSecondary}>Cancelar seleção</button>
              <button type="button" disabled={selectedIds.size < 2} onClick={() => setRouteModalOpen(true)}
                className="flex h-12 items-center gap-2 rounded-xl bg-violet-600 px-5 text-[16px] font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40">
                <DIcon>{dIcons.map}</DIcon>
                Criar rota ({selectedIds.size})
              </button>
            </>
          ) : (
            <>
              <DeskRefreshButton onClick={loadOrders} loading={loading} />
              <button type="button" onClick={() => router.push("/adm/expedicao/mapa-separacao")} className={deskBtnOutline}>
                <DIcon>{dIcons.layers}</DIcon>
                Mapa de separação
              </button>
              <button type="button" onClick={() => setSelectionMode(true)} className={deskBtnPrimary}>
                <DIcon>{dIcons.map}</DIcon>
                Montar rota
              </button>
            </>
          )}
        />

        {msg ? <DeskNotice tone="blue">{msg}</DeskNotice> : null}

        {createdRouteToken && routeLink ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="text-[18px] font-bold text-emerald-900">Rota criada com sucesso!</div>
            <div className="mt-1 text-[15px] text-emerald-800">Envie o link abaixo para o motorista:</div>
            <div className="mt-3 break-all rounded-xl border border-emerald-200 bg-white px-4 py-3 text-[15px] font-semibold text-slate-900">{routeLink}</div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => navigator.clipboard.writeText(routeLink)}
                className="flex h-11 items-center rounded-xl bg-emerald-600 px-5 text-[15px] font-semibold text-white hover:bg-emerald-700">Copiar link</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Sua rota de entregas: ${routeLink}`)}`} target="_blank" rel="noreferrer"
                className="flex h-11 items-center rounded-xl border border-emerald-300 bg-white px-5 text-[15px] font-semibold text-emerald-700 hover:bg-emerald-50">Enviar pelo WhatsApp</a>
              <button type="button" onClick={() => setCreatedRouteToken(null)}
                className="flex h-11 items-center rounded-xl border border-slate-200 bg-white px-5 text-[15px] font-semibold text-slate-600 hover:bg-slate-50">Fechar</button>
            </div>
          </div>
        ) : null}

        {selectionMode ? (
          <DeskNotice tone="blue">
            <b>Montando rota:</b> marque os pedidos na tabela ({selectedIds.size} selecionado{selectedIds.size === 1 ? "" : "s"}). Escolha pelo menos 2 e clique em “Criar rota”.
          </DeskNotice>
        ) : null}

        {(() => {
          const today = todayYMD();
          const base = orders.filter((o) => {
            const q = search.trim().toLowerCase();
            const matchText = !q || o.id.toLowerCase().includes(q) || (o.stores?.name || "").toLowerCase().includes(q);
            const matchMode = filterDeliveryMode === "all" ? true : (o.delivery_mode ?? "") === filterDeliveryMode;
            const f = o.delivery_forecast ?? "";
            const matchF = filterForecast === "all" ? true : filterForecast === "today" ? f === today : filterForecast === "late" ? !!f && f < today : filterForecast === "empty" ? !f : true;
            return matchText && matchMode && matchF;
          });
          const byStatus = (s: string) => base.filter((o) => (o.logistic_status ?? "RECEBIDO") === s).length;
          const paged = deskPaginate(filtered, dPage, 20);
          const pillTone = (t: MTone): DeskPillTone => (t === "yellow" ? "amber" : t);

          return (
            <>
              <DeskKpis items={[
                { label: "Pedidos na fila", value: String(counts.total), icon: dIcons.box, tone: "cyan" },
                { label: "Previsão para hoje", value: String(counts.hoje), icon: dIcons.clock, tone: "blue", onClick: () => { setFilterForecast(filterForecast === "today" ? "all" : "today"); setDPage(1); }, active: filterForecast === "today" },
                { label: "Atrasados", value: String(counts.atrasados), icon: dIcons.alert, tone: counts.atrasados > 0 ? "red" : "slate", onClick: () => { setFilterForecast(filterForecast === "late" ? "all" : "late"); setDPage(1); }, active: filterForecast === "late" },
              ]} />

              <DeskTabs value={filterLogistic} onChange={(v) => { setFilterLogistic(v); setDPage(1); }} tabs={[
                { id: "all", label: "Todos", count: base.length },
                { id: "RECEBIDO", label: "Recebidos", count: byStatus("RECEBIDO") },
                { id: "EM_SEPARACAO", label: "Em separação", count: byStatus("EM_SEPARACAO") },
                { id: "SAIU_PARA_ENTREGA", label: "Em rota", count: byStatus("SAIU_PARA_ENTREGA") },
              ]} />

              <DeskCard pad="p-5">
                <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3">
                  <DeskSearch value={search} onChange={(v) => { setSearch(v); setDPage(1); }} placeholder="Buscar pedido ou loja" />
                  <select value={filterDeliveryMode} onChange={(e) => { setFilterDeliveryMode(e.target.value); setDPage(1); }} className={deskSelectCls}>
                    <option value="all">Todas as entregas</option>
                    <option value="FRETE">Frete</option>
                    <option value="RETIRADA">Retirada</option>
                  </select>
                  <select value={filterForecast} onChange={(e) => { setFilterForecast(e.target.value); setDPage(1); }} className={deskSelectCls}>
                    <option value="all">Todas as previsões</option>
                    <option value="today">Hoje</option>
                    <option value="late">Atrasadas</option>
                    <option value="empty">Sem previsão</option>
                  </select>
                </div>

                <div className="mt-4">
                  {loading ? (
                    <DeskEmpty>Carregando pedidos…</DeskEmpty>
                  ) : filtered.length === 0 ? (
                    <DeskEmpty>Nenhum pedido pendente na fila de expedição.</DeskEmpty>
                  ) : (
                    <>
                      <DeskTable minWidth={860} headers={[...(selectionMode ? [""] : []), "Pedido / Loja", "Entrega", "Itens", "Previsão", "Status", "Ação"]}>
                        {paged.rows.map((order) => {
                          const currentStatus = order.logistic_status ?? "RECEBIDO";
                          const saving = savingId === order.id;
                          const printing = printingId === order.id;
                          const agg = itemAggMap[order.id];
                          const forecastLate = !!order.delivery_forecast && order.delivery_forecast < today && currentStatus !== "ENTREGUE";
                          const forecastToday = order.delivery_forecast === today;
                          const isSelected = selectedIds.has(order.id);
                          const isPickup = order.delivery_mode === "RETIRADA";
                          const generating = generatingPickupId === order.id;

                          let primary: { label: string; run: () => void; solid: boolean; disabled: boolean };
                          if (currentStatus === "RECEBIDO") {
                            primary = isPickup
                              ? { label: generating ? "Gerando…" : "Iniciar separação", run: () => handleGeneratePickupCode(order), solid: true, disabled: saving || generating }
                              : { label: "Iniciar separação", run: () => updateOrder(order.id, { logistic_status: "EM_SEPARACAO" }, "Em separação."), solid: true, disabled: saving };
                          } else if (currentStatus === "EM_SEPARACAO" && !isPickup) {
                            primary = { label: "Sair para entrega", run: () => openDispatchChooser(order), solid: true, disabled: saving };
                          } else {
                            primary = { label: "Ver pedido", run: () => router.push(`/adm/expedicao/pedido/${order.id}`), solid: false, disabled: saving };
                          }

                          return (
                            <tr key={order.id} onClick={selectionMode ? () => toggleSelection(order.id) : undefined}
                              className={[deskTrCls, selectionMode ? "cursor-pointer" : "", isSelected ? "bg-violet-50/70" : forecastLate ? "bg-red-50/40" : ""].join(" ")}>
                              {selectionMode ? (
                                <td className={deskTdCls + " w-10"}>
                                  <span className={["grid h-6 w-6 place-items-center rounded-md border-2 text-[13px] text-white", isSelected ? "border-violet-600 bg-violet-600" : "border-slate-300 bg-white"].join(" ")}>{isSelected ? "✓" : ""}</span>
                                </td>
                              ) : null}
                              <td className={deskTdCls}>
                                <button type="button" onClick={() => { if (!selectionMode) router.push(`/adm/expedicao/pedido/${order.id}`); }} className="group block text-left">
                                  <span className="block font-bold text-slate-900 group-hover:text-cyan-700">{order.stores?.name || "Loja não identificada"}</span>
                                  <span className="block text-[13px] text-slate-500">Pedido {shortCode(order.id)} · criado {mShortDT(order.created_at)}</span>
                                </button>
                                {order.notes ? <div className="mt-1 max-w-[300px] truncate text-[13px] text-slate-500" title={order.notes}><b className="font-semibold text-slate-600">Obs.:</b> {order.notes}</div> : null}
                              </td>
                              <td className={deskTdCls + " text-slate-700"}>
                                <div className="whitespace-nowrap">{deliveryModeLabel(order.delivery_mode)}</div>
                                {order.delivery_mode === "FRETE" && Number(order.freight_fee) > 0 ? <div className="text-[13px] text-slate-500">Frete {fmtBRL(order.freight_fee)}</div> : null}
                              </td>
                              <td className={deskTdCls}>
                                <div className="whitespace-nowrap font-semibold text-slate-900">{fmtBRL(agg?.value_total ?? 0)}</div>
                                <div className="text-[13px] text-slate-500">{agg?.lines ?? 0} {(agg?.lines ?? 0) === 1 ? "item" : "itens"}</div>
                              </td>
                              <td className={deskTdCls} onClick={(e) => e.stopPropagation()}>
                                <input type="date" value={order.delivery_forecast ?? ""} disabled={saving || selectionMode}
                                  onChange={(e) => updateOrder(order.id, { delivery_forecast: e.target.value || null }, "Previsão atualizada.")}
                                  className={["h-10 w-[150px] rounded-lg border bg-white px-2 text-[14px] text-slate-900 outline-none focus:border-cyan-500 disabled:opacity-50", forecastLate ? "border-red-300" : "border-slate-200"].join(" ")} />
                              </td>
                              <td className={deskTdCls}>
                                <div className="flex flex-col items-start gap-1.5">
                                  <DeskPill tone={pillTone(mLogisticTone(currentStatus))}>{logisticLabel(currentStatus)}</DeskPill>
                                  {forecastLate ? <DeskPill tone="red">Atrasado</DeskPill> : forecastToday ? <DeskPill tone="blue">Hoje</DeskPill> : null}
                                  {isPickup && currentStatus === "EM_SEPARACAO" ? <span className="text-[13px] text-cyan-700" title="O cliente confirma a retirada pelo portal; o pedido sai da lista sozinho.">Código de retirada gerado</span> : null}
                                </div>
                              </td>
                              <td className={deskTdCls} onClick={(e) => e.stopPropagation()}>
                                {selectionMode ? null : (
                                  <div className="flex items-center gap-1">
                                    <button type="button" disabled={primary.disabled} onClick={primary.run}
                                      className={["flex h-10 w-[150px] items-center justify-center rounded-xl px-3 text-[14px] font-semibold disabled:opacity-40",
                                        primary.solid ? "bg-cyan-600 text-white hover:bg-cyan-700" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"].join(" ")}>
                                      {primary.label}
                                    </button>
                                    <DeskRowMenu items={[
                                      { label: "Ver pedido", onClick: () => router.push(`/adm/expedicao/pedido/${order.id}`) },
                                      { label: printing ? "Preparando…" : "Imprimir pedido", onClick: () => handlePrintOrder(order), disabled: saving || printing },
                                      { label: "Marcar como recebido", onClick: () => updateOrder(order.id, { logistic_status: "RECEBIDO" }, "Marcado como recebido."), disabled: saving },
                                      isPickup
                                        ? { label: currentStatus === "EM_SEPARACAO" ? "Em separação (código gerado)" : "Em separação + código de retirada", onClick: () => handleGeneratePickupCode(order), disabled: saving || generating || currentStatus === "EM_SEPARACAO" }
                                        : { label: "Marcar em separação", onClick: () => updateOrder(order.id, { logistic_status: "EM_SEPARACAO" }, "Em separação."), disabled: saving },
                                      ...(!isPickup ? [{ label: "Sair para entrega", onClick: () => openDispatchChooser(order), disabled: saving }] : []),
                                    ]} />
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </DeskTable>
                      <DeskPager page={paged.page} pages={paged.pages} total={filtered.length} shown={paged.rows.length} label="pedidos" onPage={setDPage} />
                    </>
                  )}
                </div>
              </DeskCard>
            </>
          );
        })()}
      </div>

      {/* Modal: criar rota */}
      {routeModalOpen ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-3 sm:items-center">
          <div className="w-full max-w-2xl rounded-[30px] border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Nova rota</div>
                <h3 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-slate-900">
                  Criar rota com {selectedIds.size} paradas
                </h3>
                <div className="mt-1 text-sm text-slate-600">
                  O sistema vai calcular automaticamente a melhor ordem pelas distâncias.
                </div>
              </div>
              <button type="button" onClick={() => setRouteModalOpen(false)} disabled={creatingRoute}
                className="rounded-[14px] border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                Fechar
              </button>
            </div>

            {/* Pedidos selecionados */}
            <div className="mt-4 rounded-[20px] border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Pedidos na rota</div>
              <div className="space-y-1">
                {selectedOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">{o.stores?.name || "Loja"}</span>
                    <span className="font-mono text-xs text-slate-500">{o.id.slice(0, 8)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <ProviderChoiceCard
                accent="cyan"
                title="Motorista autônomo"
                subtitle="Gera um link de rota com paradas sequenciais para o motorista."
                onClick={() => setRouteProvider("autonomo")}
                disabled={creatingRoute}
                active={routeProvider === "autonomo"}
              />
              <ProviderChoiceCard
                accent="violet"
                title="Lalamove"
                subtitle="Cria uma corrida Lalamove com múltiplas paradas."
                onClick={() => setRouteProvider("lalamove")}
                disabled={creatingRoute}
                active={routeProvider === "lalamove"}
              />
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Nome do motorista</label>
                <input type="text" value={routeDriverName} onChange={(e) => setRouteDriverName(e.target.value)} placeholder="Ex.: Carlos Henrique"
                  className="h-11 w-full rounded-[18px] border border-slate-200 bg-white px-3 text-sm outline-none focus:border-slate-300" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Telefone do motorista</label>
                <input type="text" value={routeDriverPhone} onChange={(e) => setRouteDriverPhone(e.target.value)} placeholder="Ex.: 31999999999"
                  className="h-11 w-full rounded-[18px] border border-slate-200 bg-white px-3 text-sm outline-none focus:border-slate-300" />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Observações (opcional)</label>
                <input type="text" value={routeNotes} onChange={(e) => setRouteNotes(e.target.value)} placeholder="Ex.: entregar pela manhã"
                  className="h-11 w-full rounded-[18px] border border-slate-200 bg-white px-3 text-sm outline-none focus:border-slate-300" />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <SecondaryActionButton onClick={() => setRouteModalOpen(false)} disabled={creatingRoute}>Cancelar</SecondaryActionButton>
              <PrimaryActionButton tone="violet" onClick={handleCreateRoute} disabled={creatingRoute}>
                {creatingRoute ? "Criando rota..." : "Criar rota"}
              </PrimaryActionButton>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: dispatch single order */}
      {dispatchChooserOpen && dispatchOrder ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-3 sm:items-center">
          <div className="w-full max-w-2xl rounded-[30px] border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Saída para entrega</div>
                <h3 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-slate-900">Escolha como este pedido será despachado</h3>
                <div className="mt-2 text-sm text-slate-600"><b>Pedido:</b> {dispatchOrder.id}</div>
                <div className="text-sm text-slate-600"><b>Loja:</b> {dispatchOrder.stores?.name || "Loja não identificada"}</div>
              </div>
              <button type="button" onClick={closeDispatchChooser} disabled={dispatchSaving}
                className="rounded-[14px] border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                Fechar
              </button>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <ProviderChoiceCard accent="cyan" title="Motorista autônomo"
                subtitle="Abre a logística no fluxo atual para preencher motorista, gerar link de rastreio e código de entrega."
                disabled={dispatchSaving} onClick={() => goToLogisticsWithProvider("autonomo")} />
              <ProviderChoiceCard accent="violet" title="Chamar Lalamove"
                subtitle="Abre a logística já preparada para cotação, chamada da corrida e acompanhamento da entrega."
                disabled={dispatchSaving} onClick={() => goToLogisticsWithProvider("lalamove")} />
            </div>

            <div className="mt-5 flex justify-end">
              <SecondaryActionButton disabled={dispatchSaving} onClick={closeDispatchChooser}>Cancelar</SecondaryActionButton>
            </div>
          </div>
        </div>
      ) : null}

      <div id="print-area-placeholder" />
    </div>
    <div id="print-area" className={printMode ? "print-mode" : ""}>
        {printPayload ? (
          <div className="print-only">
            <div className="print-section">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="print-title">PEDIDO</div>
                  <div className="print-value">{printPayload.storeInfo?.name || printPayload.order.stores?.name || "-"}</div>
                </div>
                <div className="text-right">
                  <div className="print-label">Nº do pedido</div>
                  <div style={{ fontSize: 10 }}>{printPayload.order.id}</div>
                  {printPayload.order.delivery_forecast ? (
                    <>
                      <div className="mt-2 print-label">Previsão de entrega</div>
                      <div className="print-value">{fmtDate(printPayload.order.delivery_forecast)}</div>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="print-section">
              <table className="print-table">
                <thead>
                  <tr>
                    <th style={{ width: "12%" }}>SKU</th><th style={{ width: "36%" }}>Produto</th>
                    <th style={{ width: "8%" }}>Unid.</th><th style={{ width: "11%" }}>Preço</th>
                    <th style={{ width: "8%" }}>Qtd</th><th style={{ width: "13%" }}>Qtd/Emb.</th>
                    <th style={{ width: "12%" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {printPayload.items.map((item) => {
                    const name = item.products?.name ?? "-";
                    const unitCost = Number(item.unit_cost ?? 0);
                    const qtyNum = Number(item.qty ?? 0);
                    const dbPackQty = Number(item.products?.pack_qty ?? 0);
                    let packCell: string;
                    if (dbPackQty > 0) {
                      const numPacks = Math.ceil(qtyNum / dbPackQty);
                      const unitLbl = (item.products?.unit ?? item.unit ?? "").toLowerCase().includes("kg") ? "kg" : "u";
                      const packUnit = item.products?.pack_unit || "cx";
                      packCell = `${fmtNumBR(dbPackQty)}${unitLbl}/${packUnit} • ${packUnit.toUpperCase()}: ${fmtNumBR(numPacks)}`;
                    } else {
                      const pack = getPackInfo(name);
                      const packsQty = pack ? ceilPacks(qtyNum, pack) : null;
                      packCell = !pack ? "-" : `${packBaseText(pack)} • ${pack.packLabel.toUpperCase()}: ${fmtNumBR(packsQty ?? 0)}`;
                    }
                    return (
                      <tr key={item.id}>
                        <td>{item.products?.sku ?? "-"}</td><td>{name}</td>
                        <td>{item.products?.unit ?? item.unit ?? "-"}</td><td>{fmtBRL(unitCost)}</td>
                        <td>{fmtNumBR(qtyNum)}</td>
                        <td>{packCell}</td>
                        <td>{fmtBRL(qtyNum * unitCost)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="print-section">
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                {printPayload.frete > 0 && (
                  <div className="print-total-box" style={{ minWidth: 120 }}>
                    <div className="print-total-label">Frete</div>
                    <div className="print-total-value">{fmtBRL(printPayload.frete)}</div>
                  </div>
                )}
                {printPayload.creditApplied > 0 && (
                  <div className="print-total-box" style={{ minWidth: 120 }}>
                    <div className="print-total-label">Crédito abatido</div>
                    <div className="print-total-value">- {fmtBRL(printPayload.creditApplied)}</div>
                  </div>
                )}
                <div className="print-total-box" style={{ minWidth: 140 }}>
                  <div className="print-total-label">Total</div>
                  <div className="print-total-value">{fmtBRL(printPayload.totalLiquido)}</div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}