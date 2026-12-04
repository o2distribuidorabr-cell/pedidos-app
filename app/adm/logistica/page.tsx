"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { PageHeader, Input, Select, Badge } from "@/app/components/ui";
import {
  DeskHeader, DeskRefreshButton, DeskNotice, DeskKpis, DeskTabs, DeskCard, DeskSearch, DeskTable, DeskEmpty, DeskPill,
  DeskPager, dIcons, deskPaginate, deskSelectCls, deskBtnOutline, deskTdCls, deskTrCls, type DeskPillTone,
} from "@/app/components/desk";
import {
  MPill,
  MSheet,
  MChip,
  MSectionLabel,
  MSummary,
  MSearchBar,
  MTabs,
  MQuickButton,
  MIconRefresh,
  MIconUser,
  MIconCalendar,
  MIconChevronRight,
  mCardClass,
  shortCode,
  type MTone,
} from "@/app/components/mobileUi";

type UnifiedLogisticStatus =
  | "RECEBIDO"
  | "EM_SEPARACAO"
  | "SAIU_PARA_ENTREGA"
  | "ENTREGUE";

type LegacyDeliveryStatus =
  | "PENDENTE"
  | "EM_SEPARACAO"
  | "SAIU_PARA_ENTREGA"
  | "ENTREGUE"
  | "OCORRENCIA";

type TrackingStatus = "PENDENTE" | "ATIVO" | "PAUSADO" | "ENCERRADO";
type ConfirmationStatus = "PENDENTE" | "CONFIRMADO" | "EXPIRADO" | "BLOQUEADO";

type DeliveryOverviewRow = {
  order_id: string;
  store_id: string | null;
  order_status: string | null;
  order_created_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;

  delivery_status: LegacyDeliveryStatus;
  delivery_driver_name: string | null;
  delivery_driver_phone: string | null;
  delivery_started_at: string | null;
  delivery_finished_at: string | null;
  delivery_notes: string | null;

  tracking_session_id: string | null;
  tracking_status: TrackingStatus | null;
  tracking_token: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_accuracy: number | null;
  last_seen_at: string | null;
  tracking_started_at: string | null;
  tracking_ended_at: string | null;

  confirmation_id: string | null;
  confirmation_status: ConfirmationStatus | null;
  attempts: number | null;
  max_attempts: number | null;
  code_sent_at: string | null;
  code_expires_at: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
};

type OrderStatusRow = {
  id: string;
  store_id: string | null;
  status: string | null;
  created_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  logistic_status: UnifiedLogisticStatus | null;
};

type StoreRow = {
  id: string;
  [key: string]: unknown;
};

type LogisticsListRow = DeliveryOverviewRow & {
  unified_logistic_status: UnifiedLogisticStatus;
};

type TabKey = "OPEN" | "DELIVERED";

const DELIVERY_STATUS_OPTIONS: Array<{
  value: "TODOS" | UnifiedLogisticStatus;
  label: string;
}> = [
  { value: "TODOS", label: "Todos os status" },
  { value: "RECEBIDO", label: "Recebido" },
  { value: "EM_SEPARACAO", label: "Em separação" },
  { value: "SAIU_PARA_ENTREGA", label: "Saiu para entrega" },
  { value: "ENTREGUE", label: "Entregue" },
];

const SORT_OPTIONS = [
  { value: "recentes", label: "Mais recentes" },
  { value: "saida_entrega", label: "Saída para entrega" },
  { value: "ultima_atualizacao", label: "Última atualização" },
] as const;

type SortOption = (typeof SORT_OPTIONS)[number]["value"];

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function formatPhone(value: string | null | undefined) {
  if (!value) return "—";
  return value;
}

function truncateText(value: string | null | undefined, max = 60) {
  if (!value) return "—";
  if (value.length <= max) return value;
  return `${value.slice(0, max)}...`;
}

function getStoreNameFromRow(store: StoreRow): string {
  const possibleKeys = [
    "name",
    "title",
    "store",
    "loja",
    "fantasy_name",
    "display_name",
    "label",
    "description",
    "codigo",
    "code",
  ];

  for (const key of possibleKeys) {
    const value = store[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return store.id;
}

function getStoreLabel(
  row: { store_id: string | null },
  storesMap: Record<string, string>
): string {
  if (!row.store_id) return "Sem loja";
  return storesMap[row.store_id] ?? row.store_id;
}

function mapLegacyToUnified(
  legacy: LegacyDeliveryStatus | null | undefined
): UnifiedLogisticStatus {
  if (legacy === "EM_SEPARACAO") return "EM_SEPARACAO";
  if (legacy === "SAIU_PARA_ENTREGA") return "SAIU_PARA_ENTREGA";
  if (legacy === "ENTREGUE") return "ENTREGUE";
  return "RECEBIDO";
}

function getUnifiedLabel(status: UnifiedLogisticStatus) {
  if (status === "RECEBIDO") return "Recebido";
  if (status === "EM_SEPARACAO") return "Em separação";
  if (status === "SAIU_PARA_ENTREGA") return "Saiu para entrega";
  return "Entregue";
}

function getTrackingStatusLabel(status: TrackingStatus | null) {
  switch (status) {
    case "PENDENTE":
      return "Pendente";
    case "ATIVO":
      return "Ativo";
    case "PAUSADO":
      return "Pausado";
    case "ENCERRADO":
      return "Encerrado";
    default:
      return "—";
  }
}

function getConfirmationStatusLabel(status: ConfirmationStatus | null) {
  switch (status) {
    case "PENDENTE":
      return "Pendente";
    case "CONFIRMADO":
      return "Confirmado";
    case "EXPIRADO":
      return "Expirado";
    case "BLOQUEADO":
      return "Bloqueado";
    default:
      return "—";
  }
}

function statusBadgeTone(status: UnifiedLogisticStatus) {
  switch (status) {
    case "RECEBIDO":
      return "neutral" as const;
    case "EM_SEPARACAO":
      return "yellow" as const;
    case "SAIU_PARA_ENTREGA":
      return "blue" as const;
    case "ENTREGUE":
      return "green" as const;
    default:
      return "neutral" as const;
  }
}

function trackingBadgeTone(status: TrackingStatus | null) {
  switch (status) {
    case "ATIVO":
      return "green" as const;
    case "PAUSADO":
      return "yellow" as const;
    case "ENCERRADO":
      return "neutral" as const;
    case "PENDENTE":
      return "blue" as const;
    default:
      return "neutral" as const;
  }
}

function confirmationBadgeTone(status: ConfirmationStatus | null) {
  switch (status) {
    case "CONFIRMADO":
      return "green" as const;
    case "PENDENTE":
      return "yellow" as const;
    case "EXPIRADO":
      return "red" as const;
    case "BLOQUEADO":
      return "red" as const;
    default:
      return "neutral" as const;
  }
}

/* cores das etiquetas no celular */
function mLogisticTone(status: UnifiedLogisticStatus): MTone {
  if (status === "EM_SEPARACAO") return "amber";
  if (status === "SAIU_PARA_ENTREGA") return "violet";
  if (status === "ENTREGUE") return "green";
  return "blue";
}

function mBadgeTone(tone: "neutral" | "green" | "yellow" | "red" | "blue"): MTone {
  return tone === "neutral" ? "slate" : tone;
}

function getSortTime(row: LogisticsListRow, sortBy: SortOption) {
  if (sortBy === "saida_entrega") {
    return row.delivery_started_at ? new Date(row.delivery_started_at).getTime() : 0;
  }

  if (sortBy === "ultima_atualizacao") {
    return row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
  }

  return row.order_created_at ? new Date(row.order_created_at).getTime() : 0;
}

function PrimaryActionButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-12 items-center justify-center rounded-[18px] bg-cyan-600 px-5 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(8,145,178,0.26)] transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function SecondaryActionButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-12 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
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
    <div className="rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-slate-900">
        {value}
      </div>
      {subtitle ? <div className="mt-1 text-xs text-slate-500">{subtitle}</div> : null}
    </div>
  );
}

export default function AdmLogisticaPage() {
  const [rows, setRows] = useState<LogisticsListRow[]>([]);
  const [storesMap, setStoresMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<"TODOS" | UnifiedLogisticStatus>("TODOS");
  const [sortBy, setSortBy] = useState<SortOption>("recentes");
  const [tab, setTab] = useState<TabKey>("OPEN");
  // só visual (celular): abre/fecha a folha de filtros
  const [mFilterOpen, setMFilterOpen] = useState(false);
  const [dPage, setDPage] = useState(1); // computador: página da tabela
  const [dWantStatus, setDWantStatus] = useState<"TODOS" | UnifiedLogisticStatus | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    try {
      setError(null);

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const [logisticsRes, ordersRes] = await Promise.all([
        supabase
          .from("vw_order_delivery_overview")
          .select("*")
          .order("order_created_at", { ascending: false }),
        supabase
          .from("orders")
          .select("id,store_id,status,created_at,submitted_at,approved_at,logistic_status")
          .neq("status", "awaiting_payment"),
      ]);

      if (logisticsRes.error) {
        throw new Error(logisticsRes.error.message);
      }

      if (ordersRes.error) {
        throw new Error(ordersRes.error.message);
      }

      const logisticsRows = (logisticsRes.data ?? []) as DeliveryOverviewRow[];
      const orderRows = (ordersRes.data ?? []) as OrderStatusRow[];

      const orderMap = new Map<string, OrderStatusRow>();
      for (const order of orderRows) {
        orderMap.set(order.id, order);
      }

      const mergedRows: LogisticsListRow[] = logisticsRows.map((row) => {
        const order = orderMap.get(row.order_id);

        const unifiedStatus =
          order?.logistic_status ?? mapLegacyToUnified(row.delivery_status);

        return {
          ...row,
          store_id: order?.store_id ?? row.store_id ?? null,
          order_status: order?.status ?? row.order_status ?? null,
          order_created_at: order?.created_at ?? row.order_created_at ?? null,
          submitted_at: order?.submitted_at ?? row.submitted_at ?? null,
          approved_at: order?.approved_at ?? row.approved_at ?? null,
          unified_logistic_status: unifiedStatus,
        };
      });

      const logisticsOrderIds = new Set(mergedRows.map((r) => r.order_id));

      const missingOrders: LogisticsListRow[] = orderRows
        .filter((order) => !logisticsOrderIds.has(order.id))
        .map((order) => ({
          order_id: order.id,
          store_id: order.store_id ?? null,
          order_status: order.status ?? null,
          order_created_at: order.created_at ?? null,
          submitted_at: order.submitted_at ?? null,
          approved_at: order.approved_at ?? null,

          delivery_status:
            order.logistic_status === "ENTREGUE"
              ? "ENTREGUE"
              : order.logistic_status === "SAIU_PARA_ENTREGA"
              ? "SAIU_PARA_ENTREGA"
              : order.logistic_status === "EM_SEPARACAO"
              ? "EM_SEPARACAO"
              : "PENDENTE",

          delivery_driver_name: null,
          delivery_driver_phone: null,
          delivery_started_at: null,
          delivery_finished_at: null,
          delivery_notes: null,

          tracking_session_id: null,
          tracking_status: null,
          tracking_token: null,
          last_lat: null,
          last_lng: null,
          last_accuracy: null,
          last_seen_at: null,
          tracking_started_at: null,
          tracking_ended_at: null,

          confirmation_id: null,
          confirmation_status: null,
          attempts: null,
          max_attempts: null,
          code_sent_at: null,
          code_expires_at: null,
          confirmed_at: null,
          confirmed_by: null,

          unified_logistic_status: order.logistic_status ?? "RECEBIDO",
        }));

      const finalRows = [...mergedRows, ...missingOrders];

      setRows(finalRows);

      const storeIds = Array.from(
        new Set(
          finalRows
            .map((item) => item.store_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      if (storeIds.length === 0) {
        setStoresMap({});
        return;
      }

      const { data: storesData, error: storesError } = await supabase
        .from("stores")
        .select("*")
        .in("id", storeIds);

      if (storesError) {
        throw new Error(storesError.message);
      }

      const map: Record<string, string> = {};
      for (const store of (storesData ?? []) as StoreRow[]) {
        map[store.id] = getStoreNameFromRow(store);
      }

      setStoresMap(map);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Erro ao carregar logística.";
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Polling automático a cada 30 segundos para atualizar status sem precisar entrar no pedido
  useEffect(() => {
    const interval = window.setInterval(() => loadData(true), 30000);
    return () => window.clearInterval(interval);
  }, [loadData]);

  useEffect(() => {
    setStatusFilter("TODOS");
  }, [tab]);

  // computador: clicar num indicador abre a aba certa já filtrada
  useEffect(() => {
    if (dWantStatus === null) return;
    setStatusFilter(dWantStatus);
    setDWantStatus(null);
  }, [tab, dWantStatus]);
  function dPickStatus(s: "TODOS" | UnifiedLogisticStatus) {
    if (tab === "OPEN") setStatusFilter(s);
    else { setTab("OPEN"); setDWantStatus(s); }
  }

  const rowsByTab = useMemo(() => {
    const delivered = rows.filter((r) => r.unified_logistic_status === "ENTREGUE");
    const open = rows.filter((r) => r.unified_logistic_status !== "ENTREGUE");
    return { open, delivered };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    let result = [...(tab === "DELIVERED" ? rowsByTab.delivered : rowsByTab.open)];

    if (statusFilter !== "TODOS") {
      result = result.filter((row) => row.unified_logistic_status === statusFilter);
    }

    if (normalizedSearch) {
      result = result.filter((row) => {
        const storeLabel = getStoreLabel(row, storesMap).toLowerCase();
        const driverName = row.delivery_driver_name?.toLowerCase() ?? "";
        const driverPhone = row.delivery_driver_phone?.toLowerCase() ?? "";
        const orderId = row.order_id.toLowerCase();
        const deliveryNotes = row.delivery_notes?.toLowerCase() ?? "";

        return (
          orderId.includes(normalizedSearch) ||
          storeLabel.includes(normalizedSearch) ||
          driverName.includes(normalizedSearch) ||
          driverPhone.includes(normalizedSearch) ||
          deliveryNotes.includes(normalizedSearch)
        );
      });
    }

    result.sort((a, b) => getSortTime(b, sortBy) - getSortTime(a, sortBy));

    return result;
  }, [rowsByTab, tab, search, statusFilter, sortBy, storesMap]);

  const metrics = useMemo(() => {
    const total = rows.length;
    const recebidos = rows.filter((r) => r.unified_logistic_status === "RECEBIDO").length;
    const separacao = rows.filter((r) => r.unified_logistic_status === "EM_SEPARACAO").length;
    const emRota = rows.filter(
      (r) => r.unified_logistic_status === "SAIU_PARA_ENTREGA"
    ).length;
    const entregues = rows.filter((r) => r.unified_logistic_status === "ENTREGUE").length;

    return { total, recebidos, separacao, emRota, entregues };
  }, [rows]);

  const mFiltersOn = statusFilter !== "TODOS" || sortBy !== "recentes";

  return (
    <>
    {/* ===== Celular (layout de app) ===== */}
    <div className="-mx-4 -my-4 md:hidden">
      <div className="px-4 pt-4">
        <MSummary
          items={[
            { label: "Acompanhando", value: rowsByTab.open.length },
            { label: "Em rota", value: metrics.emRota },
            { label: "Entregues", value: metrics.entregues },
          ]}
        />

        <div className="mt-5">
          <MSearchBar
            value={search}
            onChange={setSearch}
            placeholder="Pedido, loja ou motorista"
            onFilter={() => setMFilterOpen(true)}
            filtersOn={mFiltersOn}
          />
        </div>

        <div className="mt-5">
          <MTabs<TabKey>
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "OPEN", label: "Acompanhando", count: rowsByTab.open.length },
              { value: "DELIVERED", label: "Entregues", count: rowsByTab.delivered.length },
            ]}
          />
        </div>
      </div>

      <div className="min-h-[50vh] bg-slate-50 px-4 pb-6 pt-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="text-[17px] font-bold text-slate-900">
            {filteredRows.length} {filteredRows.length === 1 ? "pedido" : "pedidos"}
          </div>
          <MQuickButton onClick={() => loadData(true)} disabled={loading || refreshing}>
            <MIconRefresh />
            {refreshing ? "Atualizando..." : "Atualizar"}
          </MQuickButton>
        </div>

        {mFiltersOn ? (
          <div className="mb-4 flex flex-wrap gap-2">
            {statusFilter !== "TODOS" ? <MPill tone="blue">{getUnifiedLabel(statusFilter)}</MPill> : null}
            {sortBy !== "recentes" ? (
              <MPill tone="slate">{SORT_OPTIONS.find((o) => o.value === sortBy)?.label}</MPill>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="py-10 text-center text-slate-500">Carregando logística…</div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[15px] text-red-700">{error}</div>
        ) : filteredRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
            Nenhum pedido encontrado{mFiltersOn || search ? " com esses filtros" : ""}.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRows.map((row) => (
              <Link key={row.order_id} href={`/adm/logistica/${row.order_id}`} className={`block transition active:scale-[0.995] ${mCardClass}`}>
                <div className="flex items-start gap-3 px-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[19px] font-extrabold uppercase tracking-[-0.01em] text-slate-900">
                      {getStoreLabel(row, storesMap)}
                    </div>
                    <div className="mt-1 text-[15px] text-slate-500">
                      {shortCode(row.order_id)} <span className="mx-1">•</span> {formatDateTime(row.order_created_at)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 px-1">
                  <MPill tone={mLogisticTone(row.unified_logistic_status)}>{getUnifiedLabel(row.unified_logistic_status)}</MPill>
                  {row.tracking_status ? (
                    <MPill tone={mBadgeTone(trackingBadgeTone(row.tracking_status))}>
                      Rastreio: {getTrackingStatusLabel(row.tracking_status)}
                    </MPill>
                  ) : null}
                  {row.confirmation_status ? (
                    <MPill tone={mBadgeTone(confirmationBadgeTone(row.confirmation_status))}>
                      Código: {getConfirmationStatusLabel(row.confirmation_status)}
                    </MPill>
                  ) : null}
                </div>

                <div className="mt-3 space-y-2 px-1 text-[16px] text-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="text-slate-700"><MIconUser /></span>
                    {row.delivery_driver_name ? (
                      <span className="min-w-0 truncate">
                        {row.delivery_driver_name}
                        {row.delivery_driver_phone ? (
                          <span className="text-slate-500"> · {formatPhone(row.delivery_driver_phone)}</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-slate-500">Motorista não informado</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-700"><MIconCalendar /></span>
                    <span className="min-w-0 truncate">
                      {row.delivery_finished_at ? (
                        <>Entregue {formatDateTime(row.delivery_finished_at)}</>
                      ) : row.delivery_started_at ? (
                        <>Saída {formatDateTime(row.delivery_started_at)}</>
                      ) : (
                        <span className="text-slate-500">Ainda não saiu para entrega</span>
                      )}
                    </span>
                  </div>
                  {row.last_seen_at ? (
                    <div className="pl-[34px] text-[14px] text-slate-500">
                      Última posição {formatDateTime(row.last_seen_at)}
                    </div>
                  ) : null}
                  {row.delivery_notes ? (
                    <div className="rounded-xl bg-slate-50 px-3 py-2 text-[14px] text-slate-600">
                      {truncateText(row.delivery_notes, 90)}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3 border-t border-slate-200" />
                <span className="mt-3 flex h-[50px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-cyan-600 to-cyan-700 text-[17px] font-bold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)]">
                  Abrir logística
                  <MIconChevronRight />
                </span>
              </Link>
            ))}
          </div>
        )}

        {!loading && filteredRows.length > 0 ? (
          <div className="mt-5 text-center text-[14px] text-slate-500">Atualiza sozinho a cada 30 segundos</div>
        ) : null}
      </div>

      <MSheet open={mFilterOpen} onClose={() => setMFilterOpen(false)} title="Filtros">
        <MSectionLabel first>Status logístico</MSectionLabel>
        <div className="mt-2 flex flex-wrap gap-2">
          {DELIVERY_STATUS_OPTIONS.map((o) => (
            <MChip key={o.value} active={statusFilter === o.value} onClick={() => setStatusFilter(o.value)}>
              {o.value === "TODOS" ? "Todos" : o.label}
            </MChip>
          ))}
        </div>

        <MSectionLabel>Ordenar por</MSectionLabel>
        <div className="mt-2 flex flex-wrap gap-2">
          {SORT_OPTIONS.map((o) => (
            <MChip key={o.value} active={sortBy === o.value} onClick={() => setSortBy(o.value)}>
              {o.label}
            </MChip>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("TODOS");
              setSortBy("recentes");
            }}
            className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700"
          >
            Limpar
          </button>
          <button type="button" onClick={() => setMFilterOpen(false)} className="h-12 rounded-xl bg-cyan-600 font-semibold text-white">
            Ver {filteredRows.length} {filteredRows.length === 1 ? "pedido" : "pedidos"}
          </button>
        </div>
      </MSheet>
    </div>

    {/* ===== Computador (layout novo) ===== */}
    <div className="hidden space-y-6 md:block">
      <DeskHeader
        title="Logística"
        subtitle="Acompanhe separação, saída para entrega, rastreio e confirmação das entregas."
        actions={<>
          <DeskRefreshButton onClick={() => loadData(true)} loading={refreshing} disabled={loading || refreshing} />
          <Link href="/adm/pedidos" className={deskBtnOutline}>Ir para pedidos</Link>
        </>}
      />

      <DeskKpis items={[
        { label: "Recebidos", value: String(metrics.recebidos), icon: dIcons.box, tone: "blue", onClick: () => { dPickStatus(statusFilter === "RECEBIDO" ? "TODOS" : "RECEBIDO"); setDPage(1); }, active: tab === "OPEN" && statusFilter === "RECEBIDO" },
        { label: "Em separação", value: String(metrics.separacao), icon: dIcons.layers, tone: "amber", onClick: () => { dPickStatus(statusFilter === "EM_SEPARACAO" ? "TODOS" : "EM_SEPARACAO"); setDPage(1); }, active: tab === "OPEN" && statusFilter === "EM_SEPARACAO" },
        { label: "Em rota", value: String(metrics.emRota), icon: dIcons.truck, tone: "violet", onClick: () => { dPickStatus(statusFilter === "SAIU_PARA_ENTREGA" ? "TODOS" : "SAIU_PARA_ENTREGA"); setDPage(1); }, active: tab === "OPEN" && statusFilter === "SAIU_PARA_ENTREGA" },
        { label: "Entregues", value: String(metrics.entregues), icon: dIcons.check, tone: "green", onClick: () => { setTab("DELIVERED"); setDPage(1); }, active: tab === "DELIVERED" },
      ]} />

      <DeskTabs value={tab} onChange={(v) => { setTab(v); setDPage(1); }} tabs={[
        { id: "OPEN", label: "Em acompanhamento", count: rowsByTab.open.length },
        { id: "DELIVERED", label: "Entregues", count: rowsByTab.delivered.length },
      ]} />

      <DeskCard pad="p-5">
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <DeskSearch value={search} onChange={(v) => { setSearch(v); setDPage(1); }} placeholder="Pedido, loja, motorista, telefone ou observação" />
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as "TODOS" | UnifiedLogisticStatus); setDPage(1); }} className={deskSelectCls}>
            {DELIVERY_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortOption)} className={deskSelectCls}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>

        <div className="mt-4">
          {loading ? (
            <DeskEmpty>Carregando logística…</DeskEmpty>
          ) : error ? (
            <DeskNotice>{error}</DeskNotice>
          ) : filteredRows.length === 0 ? (
            <DeskEmpty>Nenhum pedido encontrado com os filtros informados.</DeskEmpty>
          ) : (() => {
            const paged = deskPaginate(filteredRows, dPage, 20);
            const pt = (t: MTone): DeskPillTone => (t === "yellow" ? "amber" : t);
            return (
              <>
                <DeskTable minWidth={860} headers={["Pedido / Loja", "Status", "Motorista", "Rastreio", "Código", "Atualização", "Ação"]}>
                  {paged.rows.map((row) => (
                    <tr key={row.order_id} className={deskTrCls}>
                      <td className={deskTdCls}>
                        <Link href={`/adm/logistica/${row.order_id}`} className="group block">
                          <span className="block font-bold text-slate-900 group-hover:text-cyan-700">{getStoreLabel(row, storesMap)}</span>
                          <span className="block text-[13px] text-slate-500">Pedido {row.order_id.slice(0, 8)} · {formatDateTime(row.order_created_at)}</span>
                        </Link>
                      </td>
                      <td className={deskTdCls}>
                        <DeskPill tone={pt(mLogisticTone(row.unified_logistic_status))}>{getUnifiedLabel(row.unified_logistic_status)}</DeskPill>
                        {row.delivery_started_at ? <div className="mt-1 whitespace-nowrap text-[13px] text-slate-500">Saída {formatDateTime(row.delivery_started_at)}</div> : null}
                      </td>
                      <td className={deskTdCls}>
                        <div className={row.delivery_driver_name ? "font-semibold text-slate-900" : "text-slate-500"}>{row.delivery_driver_name || "Não informado"}</div>
                        {row.delivery_driver_phone ? <div className="whitespace-nowrap text-[13px] text-slate-500">{formatPhone(row.delivery_driver_phone)}</div> : null}
                      </td>
                      <td className={deskTdCls}><DeskPill tone={pt(mBadgeTone(trackingBadgeTone(row.tracking_status)))}>{getTrackingStatusLabel(row.tracking_status)}</DeskPill></td>
                      <td className={deskTdCls}>
                        <DeskPill tone={pt(mBadgeTone(confirmationBadgeTone(row.confirmation_status)))}>{getConfirmationStatusLabel(row.confirmation_status)}</DeskPill>
                        {row.attempts ? <div className="mt-1 text-[13px] text-slate-500">Tentativas {row.attempts}{row.max_attempts ? `/${row.max_attempts}` : ""}</div> : null}
                      </td>
                      <td className={deskTdCls + " whitespace-nowrap text-slate-700"}>
                        {formatDateTime(row.last_seen_at)}
                        {row.confirmed_at ? <div className="text-[13px] text-emerald-700">Confirmado {formatDateTime(row.confirmed_at)}</div> : null}
                      </td>
                      <td className={deskTdCls}>
                        <Link href={`/adm/logistica/${row.order_id}`}
                          className="flex h-10 w-[84px] items-center justify-center rounded-xl border border-slate-300 bg-white text-[14px] font-semibold text-slate-800 hover:bg-slate-50">
                          Abrir
                        </Link>
                      </td>
                    </tr>
                  ))}
                </DeskTable>
                <DeskPager page={paged.page} pages={paged.pages} total={filteredRows.length} shown={paged.rows.length} label="pedidos" onPage={setDPage} />
              </>
            );
          })()}
        </div>
      </DeskCard>
      <div className="text-[14px] text-slate-500">A lista se atualiza sozinha a cada 30 segundos.</div>
    </div>
    </>
  );
}