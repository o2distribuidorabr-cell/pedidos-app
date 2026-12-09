"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

import { PageHeader, Card, Select, Badge, Input, StatCard } from "@/app/components/ui";
import { installmentDue, loadInstallments, summarizePlan, type Installment } from "@/lib/installments";
import { RelatorioFinanceiro } from "./RelatorioFinanceiro";
import { ConciliacaoAsaasModal, SaldoAsaasCard, SaldoSantanderCard, useAsaasSaldo, useSantanderSaldo } from "./ConciliacaoAsaas";
import { orderCode } from "@/app/adm/pedidos/MobileOrders";

type StoreRow = { id: string; name: string | null };

type OrderRow = {
  id: string;
  store_id: string;
  status: string;
  created_at: string | null;
  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: "PIX" | "CARTAO" | "BOLETO" | null;
  paid_amount: number | null;
  logistic_status: "RECEBIDO" | "EM_SEPARACAO" | "SAIU_PARA_ENTREGA" | "ENTREGUE" | null;
  delivery_mode: "RETIRADA" | "FRETE" | null;
  freight_fee: number | null;
  credit_applied: number | null;
  due_date: string | null;
  delivery_finished_at?: string | null;
};

type TotalsRow = { order_id: string; store_id: string; total_cost: number | null };
type CreditBalRow = { store_id: string; balance: number | null };
type PixProvider = "MP" | "ASAAS" | "SANTANDER";

type FinanceSettingsRow = {
  id: number;
  pix_key: string | null;
  apply_late_charges: boolean | null;
  late_fee_percent: number | null;
  daily_interest_percent: number | null;
  pix_provider?: PixProvider | null;
  updated_at?: string | null;
};

type CalcParams = { aplicar: boolean; multaPct: number; jurosDiaPct: number };

type RowUi = {
  id: string;
  store_id: string;
  store_name: string;
  status: string;
  logistic_status: OrderRow["logistic_status"];
  delivery_mode: OrderRow["delivery_mode"];
  due_date: string | null;
  delivery_finished_at: string | null;
  gateway: string | null;
  is_overdue: boolean;
  is_due_soon: boolean;
  is_paid: boolean;
  paid_at: string | null;
  payment_method: OrderRow["payment_method"];
  paid_amount: number | null;
  created_at: string | null;
  mercadoria: number;
  frete: number;
  total: number;
  credit_applied: number;
  a_pagar_base: number;
  days_late: number;
  multa: number;
  juros: number;
  encargos: number;
  a_pagar_exib: number;
  credit_balance: number;
  /** só em pedido parcelado ainda em aberto */
  parcelas?: Installment[];
};

// Pedido parcelado vira uma linha por parcela: cards e relatório contam cada
// parcela no seu vencimento, e o que já foi pago entra como pago.
function expandParcelas(rows: RowUi[], calc: CalcParams): RowUi[] {
  const today = ymdToday();
  const soonLimit = addDaysYMD(3);
  return rows.flatMap((r) => {
    if (!r.parcelas) return [r];
    return r.parcelas.map((p): RowUi => {
      const d = installmentDue(p, calc, today);
      return {
        ...r,
        id: `${r.id.slice(0, 5)}-${p.number}`,
        due_date: p.due_date,
        is_paid: p.is_paid,
        paid_at: p.paid_at,
        paid_amount: p.paid_amount,
        is_overdue: !p.is_paid && d.overdue,
        is_due_soon: !p.is_paid && p.due_date >= today && p.due_date <= soonLimit,
        days_late: p.is_paid ? 0 : d.days,
        multa: p.is_paid ? 0 : d.multa,
        juros: p.is_paid ? 0 : d.juros,
        encargos: p.is_paid ? 0 : d.multa + d.juros,
        a_pagar_base: p.amount,
        a_pagar_exib: p.is_paid ? (p.paid_amount ?? p.amount) : d.total,
        parcelas: undefined,
      };
    });
  });
}

const PAGE_SIZE = 50;

// Janela padrão de carregamento: sem filtro de período, só puxamos os últimos
// RECENT_PAID_DAYS dias de pedidos + TODOS os pedidos ainda em aberto (recebível
// não some da tela só porque é antigo). Histórico completo = preencher "Criado de".
const RECENT_PAID_DAYS = 90;
// Teto de segurança da consulta principal (o PostgREST corta em 1000 por padrão).
const MAX_ORDERS = 5000;
// Tamanho do lote para consultas .in(...): o PostgREST recusa URLs muito longas
// (HTTP 414) e corta respostas grandes quando a lista tem centenas de ids.
const IN_CHUNK = 150;

// Executa uma consulta .in(...) em lotes e junta os resultados, preservando a
// ordem dos lotes. Devolve o primeiro erro encontrado (se houver).
async function fetchInChunks<T>(
  values: string[],
  run: (chunk: string[]) => PromiseLike<{ data: any[] | null; error: any }>,
): Promise<{ data: T[]; error: any }> {
  const uniq = Array.from(new Set(values.filter(Boolean)));
  if (uniq.length === 0) return { data: [], error: null };
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += IN_CHUNK) chunks.push(uniq.slice(i, i + IN_CHUNK));
  const results = await Promise.all(chunks.map((c) => run(c)));
  const out: T[] = [];
  let error: any = null;
  for (const r of results) {
    if (r.error) error = r.error;
    if (Array.isArray(r.data)) out.push(...(r.data as T[]));
  }
  return { data: out, error };
}

function money(n: number) {
  return (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function fmtBR(iso: string | null | undefined) {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleString("pt-BR"); } catch { return String(iso); }
}
function fmtYMDToBR(ymd: string | null | undefined) {
  if (!ymd) return "—";
  try {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!y || !m || !d) return ymd;
    return new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString("pt-BR");
  } catch { return String(ymd); }
}
function ymdToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysYMD(days: number) {
  const base = new Date();
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
}
function daysBetweenYMD(a: string, b: string) {
  try {
    const [ya, ma, da] = a.split("-").map(Number);
    const [yb, mb, db] = b.split("-").map(Number);
    return Math.floor((new Date(yb, mb - 1, db, 12, 0, 0).getTime() - new Date(ya, ma - 1, da, 12, 0, 0).getTime()) / 86400000);
  } catch { return 0; }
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
function statusTone(s: string) {
  if (s === "approved") return "green";
  if (s === "submitted") return "blue";
  if (s === "rejected") return "red";
  return "neutral" as const;
}
function toISOStart(d: string) { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd, 0, 0, 0).toISOString(); }
function toISOEnd(d: string) { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd, 23, 59, 59).toISOString(); }

function clampPercent(n: number) { return Number.isFinite(n) ? Math.max(0, Math.min(n, 1000)) : 0; }
function parsePercentInput(v: string) { const s = String(v ?? "").trim().replace("%", "").replace(/\s/g, ""); const n = Number(s.replace(",", ".")); return Number.isFinite(n) ? n : 0; }
function normalizeProvider(v?: string | null): PixProvider { const p = String(v || "MP").toUpperCase(); if (p === "ASAAS") return "ASAAS"; if (p === "SANTANDER") return "SANTANDER"; return "MP"; }
function parseMoneyInput(v: string) { const n = Number(String(v || "").replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? n : 0; }
function dateToTs(v: string | null | undefined) { if (!v) return 0; const ts = new Date(v).getTime(); return Number.isFinite(ts) ? ts : 0; }

function gatewayLabel(g: string | null) {
  if (!g) return "—";
  const u = g.toUpperCase();
  if (u === "MP" || u.includes("MERCADO")) return "Mercado Pago";
  if (u === "ASAAS" || u.includes("ASAAS")) return "Asaas";
  if (u === "SANTANDER") return "Santander";
  return g;
}
function gatewayTone(g: string | null): "green" | "blue" | "yellow" | "neutral" {
  if (!g) return "neutral";
  const u = g.toUpperCase();
  if (u === "MP" || u.includes("MERCADO")) return "blue";
  if (u === "ASAAS") return "green";
  if (u === "SANTANDER") return "yellow";
  return "neutral";
}
function payMethodTone(m: OrderRow["payment_method"]): "green" | "blue" | "yellow" | "neutral" {
  if (m === "PIX") return "green";
  if (m === "CARTAO") return "blue";
  if (m === "BOLETO") return "yellow";
  return "neutral";
}

function activeFilterCount(p: {
  storeSelected: string[]; searchTerm: string; paidFilter: string; statusFilter: string;
  logisticFilter: string; deliveryFilter: string; dateFrom: string; dateTo: string;
  payMethodFilter: string; gatewayFilter: string; dueFilter: string; dueFrom: string; dueTo: string;
  paidFrom: string; paidTo: string;
  amountMin: string; amountMax: string; withCreditFilter: string; sortBy: string;
}) {
  let n = 0;
  if (p.storeSelected.length > 0) n++;
  if (p.searchTerm.trim()) n++;
  if (p.paidFilter !== "all") n++;
  if (p.statusFilter !== "all") n++;
  if (p.logisticFilter !== "all") n++;
  if (p.deliveryFilter !== "all") n++;
  if (p.dateFrom) n++;
  if (p.dateTo) n++;
  if (p.payMethodFilter !== "all") n++;
  if (p.gatewayFilter !== "all") n++;
  if (p.dueFilter !== "all") n++;
  if (p.dueFrom) n++;
  if (p.dueTo) n++;
  if (p.paidFrom) n++;
  if (p.paidTo) n++;
  if (p.amountMin) n++;
  if (p.amountMax) n++;
  if (p.withCreditFilter !== "all") n++;
  if (p.sortBy !== "created_desc") n++;
  return n;
}

// classifica o gateway bruto (order_payments.gateway) num dos 3 grupos
function gatewayGroup(g: string | null): "MP" | "ASAAS" | "SANTANDER" | "" {
  const u = String(g || "").toUpperCase();
  if (!u) return "";
  if (u === "MP" || u.includes("MERCADO")) return "MP";
  if (u.includes("ASAAS")) return "ASAAS";
  if (u === "SANTANDER") return "SANTANDER";
  return "";
}

function SectionBlock({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-[30px] border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-sm font-semibold text-slate-900">{title}</div>
          {subtitle ? <div className="mt-1 text-sm text-slate-600">{subtitle}</div> : null}
        </div>
        {right ? <div className="flex flex-wrap gap-2">{right}</div> : null}
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}

function PrimaryActionButton({ children, onClick, disabled, fullWidth }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; fullWidth?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold text-white transition bg-cyan-600 shadow-[0_14px_34px_rgba(8,145,178,0.22)] hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50", fullWidth ? "w-full" : ""].join(" ")}>
      {children}
    </button>
  );
}

function SecondaryActionButton({ children, onClick, disabled, fullWidth }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; fullWidth?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={["inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition border border-slate-200 bg-white text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50", fullWidth ? "w-full" : ""].join(" ")}>
      {children}
    </button>
  );
}

function FilterChip({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex h-10 items-center justify-center rounded-[16px] border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100">
      {children}
    </button>
  );
}

function AlertPanel({ tone, title, value, subtitle }: { tone: "red" | "yellow" | "green" | "blue"; title: string; value: React.ReactNode; subtitle?: string }) {
  const s = tone === "red" ? "border-red-200 bg-red-50" : tone === "yellow" ? "border-amber-200 bg-amber-50" : tone === "green" ? "border-emerald-200 bg-emerald-50" : "border-cyan-200 bg-cyan-50";
  return (
    <div className={`rounded-[24px] border p-4 ${s}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{value}</div>
      {subtitle ? <div className="mt-1 text-xs text-slate-600">{subtitle}</div> : null}
    </div>
  );
}

function MField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block truncate text-[12px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function MSheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-slate-950/40 md:items-stretch md:justify-end" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full flex-col rounded-t-3xl bg-white md:h-full md:max-h-none md:w-[500px] md:rounded-none md:rounded-l-3xl md:shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 px-5 pt-3 md:px-6 md:pt-6">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 md:hidden" />
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[18px] font-bold text-slate-900">{title}</div>
            <button type="button" onClick={onClose} className="text-[15px] font-medium text-slate-500">Fechar</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 md:px-6">{children}</div>
        {footer ? <div className="shrink-0 border-t border-slate-100 px-5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3 md:px-6 md:pb-6">{footer}</div> : null}
      </div>
    </div>
  );
}

function MPill({ tone, children }: { tone: "green" | "red" | "amber" | "blue" | "slate"; children: React.ReactNode }) {
  const t = { green: "bg-green-50 text-green-700", red: "bg-red-50 text-red-600", amber: "bg-amber-50 text-amber-700", blue: "bg-sky-50 text-cyan-700", slate: "bg-slate-100 text-slate-600" }[tone];
  return <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[13px] font-semibold ${t}`}>{children}</span>;
}

// Tabela com scroll horizontal no TOPO, scroll vertical fixo e paginação
function ParcelasInfo({ r }: { r: RowUi }) {
  if (!r.parcelas) return null;
  return (
    <div className="text-xs font-normal text-slate-500">
      {r.parcelas.filter((p) => p.is_paid).length}/{r.parcelas.length} parcelas pagas
    </div>
  );
}

function FinanceTable({ only, rows, onRowClick, viewMode, page, onPageChange, editingPaymentId, setEditingPaymentId, savingPaymentId, updatePaymentMethod, editingDueDateId, setEditingDueDateId, savingDueDateId, updateDueDate }: {
  only?: "mobile" | "desktop";
  rows: RowUi[];
  onRowClick: (id: string) => void;
  viewMode: "compact" | "full";
  page: number;
  onPageChange: (p: number) => void;
  editingPaymentId: string | null;
  setEditingPaymentId: (id: string | null) => void;
  savingPaymentId: string | null;
  updatePaymentMethod: (orderId: string, method: string) => Promise<void>;
  editingDueDateId: string | null;
  setEditingDueDateId: (id: string | null) => void;
  savingDueDateId: string | null;
  updateDueDate: (orderId: string, date: string) => Promise<void>;
}) {
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const fakeInnerRef = useRef<HTMLDivElement>(null);

  const totalPages = Math.ceil(rows.length / PAGE_SIZE);
  const paged = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Sincroniza scroll: barra do topo <-> tabela
  function onTopScroll() {
    if (tableWrapRef.current && topScrollRef.current) {
      tableWrapRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  }
  function onTableScroll() {
    if (tableWrapRef.current && topScrollRef.current) {
      topScrollRef.current.scrollLeft = tableWrapRef.current.scrollLeft;
    }
  }

  // Mantém o div fantasma com a mesma largura da tabela real
  useEffect(() => {
    function syncWidth() {
      if (!tableWrapRef.current || !fakeInnerRef.current) return;
      const table = tableWrapRef.current.querySelector("table");
      if (table) fakeInnerRef.current.style.width = `${table.scrollWidth}px`;
    }
    syncWidth();
    const observer = new ResizeObserver(syncWidth);
    if (tableWrapRef.current) observer.observe(tableWrapRef.current);
    return () => observer.disconnect();
  }, [paged, viewMode]);

  const compactHeaders = ["Pedido", "Loja", "Status", "Operação", "Forma pgto.", "Plataforma", "Entregue em", "Vencimento", "Total", "A pagar", "Situação"];
  const fullHeaders = ["Pedido", "Loja", "Status", "Operação", "Entrega", "Forma pgto.", "Plataforma", "Entregue em", "Vencimento", "Mercadoria", "Frete", "Total", "Crédito", "A pagar", "Situação", "Data pagamento", "Saldo crédito"];
  const headers = viewMode === "compact" ? compactHeaders : fullHeaders;

  return (
    <div className="space-y-0">
      {/* MOBILE: cards no estilo app */}
      {only !== "desktop" ? (
      <div className="block md:hidden space-y-4">
        {paged.map((r) => {
          const dueTone = !r.due_date ? "slate" : r.is_overdue ? "red" : r.is_due_soon ? "amber" : "green";
          const dueText = !r.due_date ? "Sem vencimento" : r.is_overdue ? "Vencido" : r.is_due_soon ? "A vencer" : "No prazo";
          return (
            <div key={r.id} onClick={() => onRowClick(r.id)}
              className="cursor-pointer rounded-[22px] border border-slate-100 bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.06)] transition active:scale-[0.995]">
              <div className="flex items-start gap-3 px-1">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[18px] font-extrabold uppercase tracking-[-0.01em] text-slate-900">{r.store_name}</div>
                  <div className="mt-1 text-[14px] text-slate-500">
                    {orderCode(r.id)} <span className="mx-1">•</span> {r.created_at ? new Date(r.created_at).toLocaleDateString("pt-BR") : "—"}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">A pagar</div>
                  <div className={["text-[19px] font-bold", r.is_paid ? "text-emerald-700" : "text-slate-900"].join(" ")}>{money(r.a_pagar_exib)}</div>
                  <ParcelasInfo r={r} />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
                <MPill tone={r.is_paid ? "green" : "red"}>{r.is_paid ? "Pago" : "Em aberto"}</MPill>
                {!r.is_paid ? <MPill tone={dueTone}>{dueText}</MPill> : null}
                <span onClick={(e) => e.stopPropagation()}>
                  {editingPaymentId === r.id ? (
                    <select autoFocus disabled={savingPaymentId === r.id}
                      defaultValue={r.payment_method ?? ""}
                      onBlur={() => setEditingPaymentId(null)}
                      onChange={(e) => updatePaymentMethod(r.id, e.target.value)}
                      className="h-9 rounded-lg border border-cyan-500 bg-white px-2 text-slate-900">
                      <option value="">—</option>
                      <option value="PIX">PIX</option>
                      <option value="CARTAO">CARTAO</option>
                      <option value="BOLETO">BOLETO</option>
                    </select>
                  ) : (
                    <button type="button" onClick={() => setEditingPaymentId(r.id)} title="Toque para editar">
                      <MPill tone="blue">{r.payment_method === "PIX" ? "Pix" : r.payment_method === "CARTAO" ? "Cartão" : r.payment_method === "BOLETO" ? "Boleto" : "Forma —"} ✎</MPill>
                    </button>
                  )}
                </span>
                {r.gateway ? <MPill tone="slate">{gatewayLabel(r.gateway)}</MPill> : null}
              </div>

              <div className="mt-3 space-y-2 rounded-xl bg-slate-50 px-3 py-3 text-[14px]">
                <div className="flex items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
                  <span className="text-slate-500">Vencimento</span>
                  {editingDueDateId === r.id ? (
                    <input
                      type="date"
                      autoFocus
                      disabled={savingDueDateId === r.id}
                      defaultValue={r.due_date ?? ""}
                      onBlur={(e) => { updateDueDate(r.id, e.target.value); }}
                      className="h-9 rounded-lg border border-cyan-500 bg-white px-2 text-slate-900"
                    />
                  ) : (
                    <button type="button" onClick={() => setEditingDueDateId(r.id)} title="Toque para editar" className="text-right font-semibold text-slate-900">
                      {fmtYMDToBR(r.due_date)} <span className="text-cyan-700">✎</span>
                      {!r.is_paid && r.encargos > 0 ? <span className="block text-[12px] font-normal text-red-600">+{money(r.encargos)} encargos ({r.days_late}d)</span> : null}
                    </button>
                  )}
                </div>
                <div className="flex justify-between gap-3"><span className="text-slate-500">Total</span><span className="font-semibold text-slate-900">{money(r.total)}</span></div>
                {r.credit_applied > 0 ? (
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Crédito abatido</span><span className="font-semibold text-slate-900">- {money(r.credit_applied)}</span></div>
                ) : null}
                <div className="flex justify-between gap-3"><span className="text-slate-500">Operação</span><span className="font-semibold text-slate-900">{logisticLabel(r.logistic_status)}{r.delivery_finished_at ? ` • ${new Date(r.delivery_finished_at).toLocaleDateString("pt-BR")}` : ""}</span></div>
                {r.is_paid ? (
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Pago em</span><span className="font-semibold text-slate-900">{fmtBR(r.paid_at)}</span></div>
                ) : null}
              </div>
            </div>
          );
        })}

        {/* Paginação mobile */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <button onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page === 1}
            className="h-12 flex-1 rounded-xl border border-slate-200 bg-white text-[15px] font-semibold text-slate-700 disabled:opacity-40">‹ Anterior</button>
          <div className="shrink-0 text-[14px] text-slate-500">{page} de {Math.max(1, Math.ceil(rows.length / PAGE_SIZE))}</div>
          <button onClick={() => onPageChange(Math.min(Math.ceil(rows.length / PAGE_SIZE), page + 1))} disabled={page >= Math.ceil(rows.length / PAGE_SIZE)}
            className="h-12 flex-1 rounded-xl border border-slate-200 bg-white text-[15px] font-semibold text-slate-700 disabled:opacity-40">Próxima ›</button>
        </div>
      </div>
      ) : null}

      {/* DESKTOP: tabela com scroll (escondida no mobile) */}
      {only !== "mobile" ? (
      <div className="hidden md:block space-y-0">
      {/* Barra de scroll horizontal no TOPO — sincronizada com a tabela */}
      <div ref={topScrollRef} onScroll={onTopScroll}
        className="overflow-x-auto rounded-t-[20px] border border-b-0 border-slate-200 bg-slate-100 py-2 px-1">
        <div ref={fakeInnerRef} style={{ height: 1, minWidth: "100%" }} />
      </div>

      {/* Tabela com scroll horizontal + vertical fixo */}
      <div ref={tableWrapRef} onScroll={onTableScroll}
        className="overflow-x-auto overflow-y-auto rounded-b-[20px] border border-slate-200"
        style={{ maxHeight: "520px" }}>
        <div>
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={h}
                    className={["whitespace-nowrap border-b border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sticky top-0 z-20",
                      i === 0 ? "sticky left-0 z-30 bg-slate-50 shadow-[2px_0_4px_rgba(0,0,0,0.06)]" : ""].join(" ")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paged.map((r) => {
                const dueBadge = !r.due_date
                  ? <Badge tone="neutral">Sem venc.</Badge>
                  : r.is_overdue ? <Badge tone="red">Vencido</Badge>
                  : r.is_due_soon ? <Badge tone="yellow">A vencer</Badge>
                  : <Badge tone="green">OK</Badge>;

                const compact = [
                  <span className="font-mono text-xs text-slate-700">{r.id.slice(0, 8)}</span>,
                  <span className="font-semibold text-slate-900">{r.store_name}</span>,
                  <Badge tone={statusTone(r.status) as any}>{r.status}</Badge>,
                  <Badge tone="neutral">{logisticLabel(r.logistic_status)}</Badge>,
                  <span onClick={(e) => e.stopPropagation()}>
                    {editingPaymentId === r.id ? (
                      <select autoFocus disabled={savingPaymentId === r.id}
                        defaultValue={r.payment_method ?? ""}
                        onBlur={() => setEditingPaymentId(null)}
                        onChange={(e) => updatePaymentMethod(r.id, e.target.value)}
                        className="text-xs border border-slate-300 rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500">
                        <option value="">—</option>
                        <option value="PIX">PIX</option>
                        <option value="CARTAO">CARTAO</option>
                        <option value="BOLETO">BOLETO</option>
                      </select>
                    ) : (
                      <button onClick={() => setEditingPaymentId(r.id)} title="Clique para editar" className="cursor-pointer">
                        <Badge tone={payMethodTone(r.payment_method)}>{r.payment_method || "—"}</Badge>
                      </button>
                    )}
                  </span>,
                  <Badge tone={gatewayTone(r.gateway)}>{gatewayLabel(r.gateway)}</Badge>,
                  <span className="text-slate-700">{r.delivery_finished_at ? fmtBR(r.delivery_finished_at) : "—"}</span>,
                  <span onClick={(e) => e.stopPropagation()}>
                    {editingDueDateId === r.id ? (
                      <input
                        type="date"
                        autoFocus
                        disabled={savingDueDateId === r.id}
                        defaultValue={r.due_date ?? ""}
                        onBlur={(e) => updateDueDate(r.id, e.target.value)}
                        className="text-xs border border-slate-300 rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    ) : (
                      <button onClick={() => setEditingDueDateId(r.id)} title="Clique para editar" className="cursor-pointer flex flex-col gap-1">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="text-slate-800">{fmtYMDToBR(r.due_date)}</span>{dueBadge}
                        </div>
                        {!r.is_paid && r.encargos > 0 ? <div className="text-xs text-slate-500 whitespace-nowrap">+{money(r.encargos)} encargos</div> : null}
                      </button>
                    )}
                  </span>,
                  <span className="font-semibold text-slate-900 whitespace-nowrap">{money(r.total)}</span>,
                  <span className="font-semibold text-slate-900 whitespace-nowrap">{money(r.a_pagar_exib)}<ParcelasInfo r={r} /></span>,
                  <Badge tone={r.is_paid ? "green" : "red"}>{r.is_paid ? "Pago" : "Em aberto"}</Badge>,
                ];

                const full = [
                  <span className="font-mono text-xs text-slate-700">{r.id.slice(0, 8)}</span>,
                  <span className="font-semibold text-slate-900">{r.store_name}</span>,
                  <Badge tone={statusTone(r.status) as any}>{r.status}</Badge>,
                  <Badge tone="neutral">{logisticLabel(r.logistic_status)}</Badge>,
                  <span className="text-slate-700">{deliveryLabel(r.delivery_mode)}</span>,
                  <span onClick={(e) => e.stopPropagation()}>
                    {editingPaymentId === r.id ? (
                      <select autoFocus disabled={savingPaymentId === r.id}
                        defaultValue={r.payment_method ?? ""}
                        onBlur={() => setEditingPaymentId(null)}
                        onChange={(e) => updatePaymentMethod(r.id, e.target.value)}
                        className="text-xs border border-slate-300 rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500">
                        <option value="">—</option>
                        <option value="PIX">PIX</option>
                        <option value="CARTAO">CARTAO</option>
                        <option value="BOLETO">BOLETO</option>
                      </select>
                    ) : (
                      <button onClick={() => setEditingPaymentId(r.id)} title="Clique para editar" className="cursor-pointer">
                        <Badge tone={payMethodTone(r.payment_method)}>{r.payment_method || "—"}</Badge>
                      </button>
                    )}
                  </span>,
                  <Badge tone={gatewayTone(r.gateway)}>{gatewayLabel(r.gateway)}</Badge>,
                  <span className="text-slate-700 whitespace-nowrap">{r.delivery_finished_at ? fmtBR(r.delivery_finished_at) : "—"}</span>,
                  <span onClick={(e) => e.stopPropagation()}>
                    {editingDueDateId === r.id ? (
                      <input
                        type="date"
                        autoFocus
                        disabled={savingDueDateId === r.id}
                        defaultValue={r.due_date ?? ""}
                        onBlur={(e) => updateDueDate(r.id, e.target.value)}
                        className="text-xs border border-slate-300 rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    ) : (
                      <button onClick={() => setEditingDueDateId(r.id)} title="Clique para editar" className="cursor-pointer flex flex-col gap-1">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="text-slate-800">{fmtYMDToBR(r.due_date)}</span>{dueBadge}
                        </div>
                        {!r.is_paid && r.encargos > 0 ? <div className="text-xs text-slate-500 whitespace-nowrap">+{money(r.encargos)} ({r.days_late}d)</div> : null}
                      </button>
                    )}
                  </span>,
                  <span className="whitespace-nowrap font-semibold text-slate-900">{money(r.mercadoria)}</span>,
                  <span className="whitespace-nowrap text-slate-700">{r.delivery_mode === "FRETE" ? money(r.frete) : "—"}</span>,
                  <span className="whitespace-nowrap font-semibold text-slate-900">{money(r.total)}</span>,
                  <span className="whitespace-nowrap text-slate-700">- {money(r.credit_applied)}</span>,
                  <span className="whitespace-nowrap font-semibold text-slate-900">{money(r.a_pagar_exib)}<ParcelasInfo r={r} /></span>,
                  <Badge tone={r.is_paid ? "green" : "red"}>{r.is_paid ? "Pago" : "Em aberto"}</Badge>,
                  <span className="whitespace-nowrap text-slate-700">{fmtBR(r.paid_at)}</span>,
                  <span className="whitespace-nowrap font-semibold text-slate-900">{money(r.credit_balance)}</span>,
                ];

                const cells = viewMode === "compact" ? compact : full;

                return (
                  <tr key={r.id} onClick={() => onRowClick(r.id)} className="cursor-pointer hover:bg-slate-50 transition-colors">
                    {cells.map((cell, i) => (
                      <td key={i}
                        className={["border-b border-slate-100 px-4 py-3 align-middle",
                          i === 0 ? "sticky left-0 z-10 bg-white shadow-[2px_0_4px_rgba(0,0,0,0.06)]" : ""].join(" ")}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paginação desktop */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="text-sm text-slate-600">
          <b>{rows.length}</b> registro(s) • Página <b>{page}</b> de <b>{totalPages}</b> • {PAGE_SIZE} por página
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onPageChange(1)} disabled={page === 1}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40">«</button>
          <button type="button" onClick={() => onPageChange(page - 1)} disabled={page === 1}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40">‹</button>

          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
            const start = Math.max(1, Math.min(page - 2, totalPages - 4));
            const p = start + i;
            return (
              <button key={p} type="button" onClick={() => onPageChange(p)}
                className={["inline-flex h-9 w-9 items-center justify-center rounded-[12px] border text-sm font-semibold transition",
                  p === page ? "border-cyan-500 bg-cyan-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"].join(" ")}>
                {p}
              </button>
            );
          })}

          <button type="button" onClick={() => onPageChange(page + 1)} disabled={page === totalPages}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40">›</button>
          <button type="button" onClick={() => onPageChange(totalPages)} disabled={page === totalPages}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40">»</button>
        </div>
      </div>
      </div>
      ) : null}{/* end hidden md:block desktop wrapper */}
    </div>
  );
}

export default function AdmFinanceiroPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [rows, setRows] = useState<RowUi[]>([]);
  // Chave de persistência dos filtros no sessionStorage
  const STORAGE_KEY = "financeiro_filtros_v1";

  function loadSaved() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  function savedOr<T>(key: string, fallback: T): T {
    const s = loadSaved();
    return s && s[key] !== undefined ? s[key] : fallback;
  }

  const [page, setPage] = useState(() => savedOr("page", 1));
  const [windowActive, setWindowActive] = useState(true);

  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [pixKey, setPixKey] = useState<string>("");
  const [applyLateCharges, setApplyLateCharges] = useState<boolean>(true);
  const [lateFeePercent, setLateFeePercent] = useState<string>("2");
  const [dailyInterestPercent, setDailyInterestPercent] = useState<string>("0,033");
  const [pixProvider, setPixProvider] = useState<PixProvider>("MP");
  const [showRelatorio, setShowRelatorio] = useState(false);
  const [showConciliacao, setShowConciliacao] = useState(false);
  const asaasSaldo = useAsaasSaldo();
  const santanderSaldo = useSantanderSaldo();

  const [storeSelected, setStoreSelected] = useState<string[]>(() => savedOr("storeSelected", []));
  const [storePopoverOpen, setStorePopoverOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");
  const popRef = useRef<HTMLDivElement | null>(null);

  const [searchTerm, setSearchTerm] = useState(() => savedOr("searchTerm", ""));
  const [paidFilter, setPaidFilter] = useState<string>(() => savedOr("paidFilter", "all"));
  const [statusFilter, setStatusFilter] = useState<string>(() => savedOr("statusFilter", "all"));
  const [logisticFilter, setLogisticFilter] = useState<string>(() => savedOr("logisticFilter", "all"));
  const [deliveryFilter, setDeliveryFilter] = useState<string>(() => savedOr("deliveryFilter", "all"));
  const [dateFrom, setDateFrom] = useState<string>(() => savedOr("dateFrom", ""));
  const [dateTo, setDateTo] = useState<string>(() => savedOr("dateTo", ""));
  const [payMethodFilter, setPayMethodFilter] = useState<string>(() => savedOr("payMethodFilter", "all"));
  const [gatewayFilter, setGatewayFilter] = useState<string>(() => savedOr("gatewayFilter", "all"));
  const [dueFilter, setDueFilter] = useState<string>(() => savedOr("dueFilter", "all"));
  const [dueFrom, setDueFrom] = useState<string>(() => savedOr("dueFrom", ""));
  const [dueTo, setDueTo] = useState<string>(() => savedOr("dueTo", ""));
  const [paidFrom, setPaidFrom] = useState<string>(() => savedOr("paidFrom", ""));
  const [paidTo, setPaidTo] = useState<string>(() => savedOr("paidTo", ""));
  const [amountMin, setAmountMin] = useState<string>(() => savedOr("amountMin", ""));
  const [amountMax, setAmountMax] = useState<string>(() => savedOr("amountMax", ""));
  const [withCreditFilter, setWithCreditFilter] = useState<string>(() => savedOr("withCreditFilter", "all"));
  const [sortBy, setSortBy] = useState<string>(() => savedOr("sortBy", "created_desc"));
  const [viewMode, setViewMode] = useState<"compact" | "full">(() => savedOr("viewMode", "compact") as "compact" | "full");
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [savingPaymentId, setSavingPaymentId] = useState<string | null>(null);
  const [editingDueDateId, setEditingDueDateId] = useState<string | null>(null);
  const [savingDueDateId, setSavingDueDateId] = useState<string | null>(null);
  // só do layout de celular (abrir/fechar painéis)
  const [mFilterOpen, setMFilterOpen] = useState(false);
  const [mSettingsOpen, setMSettingsOpen] = useState(false);
  const [mStoresOpen, setMStoresOpen] = useState(false);
  const [mResumoOpen, setMResumoOpen] = useState(false);
  // só visual (computador): tabela detalhada antiga, menu "⋯" da linha e aplicar após trocar de aba
  const [dDetailed, setDDetailed] = useState(false);
  const [dMenuId, setDMenuId] = useState<string | null>(null);
  const [dMenuPos, setDMenuPos] = useState<{ top?: number; bottom?: number; right: number; maxH: number }>({ top: 0, right: 0, maxH: 400 });
  const [dApplyTick, setDApplyTick] = useState(0);

  async function updateDueDate(orderId: string, date: string) {
    if (rows.some((r) => r.id === orderId && r.parcelas)) {
      setMsg("Este pedido está parcelado. Altere o vencimento das parcelas na tela do pedido.");
      setEditingDueDateId(null);
      return;
    }
    setSavingDueDateId(orderId);
    const value = date || null;
    const { error } = await supabase.from("orders").update({ due_date: value }).eq("id", orderId);
    if (!error) {
      setRows((prev) => prev.map((r) => r.id === orderId ? { ...r, due_date: value } : r));
    }
    setEditingDueDateId(null);
    setSavingDueDateId(null);
  }

  async function updatePaymentMethod(orderId: string, method: string) {
    setSavingPaymentId(orderId);
    const value = method === "" ? null : method;
    const { error } = await supabase.from("orders").update({ payment_method: value }).eq("id", orderId);
    if (!error) {
      setRows((prev) => prev.map((r) => r.id === orderId ? { ...r, payment_method: value as OrderRow["payment_method"] } : r));
    }
    setEditingPaymentId(null);
    setSavingPaymentId(null);
  }

  // Persiste todos os filtros no sessionStorage sempre que mudarem
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        page, searchTerm, paidFilter, statusFilter, logisticFilter,
        deliveryFilter, dateFrom, dateTo, payMethodFilter, gatewayFilter, dueFilter,
        dueFrom, dueTo, paidFrom, paidTo, amountMin, amountMax, withCreditFilter,
        sortBy, viewMode, storeSelected,
      }));
    } catch { /* ignora */ }
  }, [page, searchTerm, paidFilter, statusFilter, logisticFilter,
      deliveryFilter, dateFrom, dateTo, payMethodFilter, gatewayFilter, dueFilter,
      dueFrom, dueTo, paidFrom, paidTo, amountMin, amountMax, withCreditFilter,
      sortBy, viewMode, storeSelected]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!storePopoverOpen) return;
      if (!popRef.current?.contains(e.target as Node)) setStorePopoverOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [storePopoverOpen]);

  function calcParamsFromCurrentState(): CalcParams {
    return {
      aplicar: !!applyLateCharges,
      multaPct: clampPercent(parsePercentInput(lateFeePercent)) / 100,
      jurosDiaPct: clampPercent(parsePercentInput(dailyInterestPercent)) / 100,
    };
  }

  function calcParamsFromSettingsRow(row: FinanceSettingsRow | null): CalcParams {
    return {
      aplicar: !!(row?.apply_late_charges ?? true),
      multaPct: clampPercent(Number(row?.late_fee_percent ?? 0)) / 100,
      jurosDiaPct: clampPercent(Number(row?.daily_interest_percent ?? 0)) / 100,
    };
  }

  async function loadFinanceSettings(): Promise<FinanceSettingsRow | null> {
    setSettingsLoading(true);
    try {
      const { data, error } = await supabase.from("finance_settings")
        .select("id,pix_key,apply_late_charges,late_fee_percent,daily_interest_percent,pix_provider")
        .eq("id", 1).maybeSingle();
      if (error) { console.warn("loadFinanceSettings:", error.message); return null; }
      const row = (data ?? null) as FinanceSettingsRow | null;
      if (row) {
        setPixKey(row.pix_key ?? "");
        setApplyLateCharges(!!(row.apply_late_charges ?? true));
        setLateFeePercent(String(row.late_fee_percent ?? 2).replace(".", ","));
        setDailyInterestPercent(String(row.daily_interest_percent ?? 0.033).replace(".", ","));
        setPixProvider(normalizeProvider((row as any).pix_provider));
      }
      return row;
    } finally { setSettingsLoading(false); }
  }

  async function saveFinanceSettings() {
    setMsg(""); setSettingsSaving(true);
    const payload: FinanceSettingsRow = {
      id: 1,
      pix_key: pixKey.trim() || null,
      apply_late_charges: !!applyLateCharges,
      late_fee_percent: clampPercent(parsePercentInput(lateFeePercent)),
      daily_interest_percent: clampPercent(parsePercentInput(dailyInterestPercent)),
      pix_provider: pixProvider,
    };
    const { error } = await supabase.from("finance_settings").upsert(payload, { onConflict: "id" });
    if (error) { setMsg(`Erro ao salvar configurações: ${error.message}`); setSettingsSaving(false); return; }
    setSettingsSaving(false);
    const storeList = await loadStores();
    await loadFinance(storeList, calcParamsFromCurrentState());
  }

  async function loadStores(): Promise<StoreRow[]> {
    const { data, error } = await supabase.from("stores").select("id,name").order("name", { ascending: true });
    if (error) { console.warn("loadStores:", error.message); setStores([]); return []; }
    const list = (data ?? []) as StoreRow[];
    setStores(list);
    return list;
  }

  function storeButtonLabel() {
    if (storeSelected.length === 0) return "Todas as lojas";
    if (storeSelected.length === 1) return stores.find((x) => x.id === storeSelected[0])?.name ?? storeSelected[0];
    return `${storeSelected.length} lojas selecionadas`;
  }

  function toggleStore(id: string) { setStoreSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]); }
  function clearStores() { setStoreSelected([]); setStoreSearch(""); }
  function selectOnlyVisible(list: StoreRow[]) { setStoreSelected(list.map((s) => s.id)); }

  function resetAllFilters() {
    setSearchTerm(""); setPaidFilter("all"); setStatusFilter("all"); setLogisticFilter("all");
    setDeliveryFilter("all"); setDateFrom(""); setDateTo(""); setPayMethodFilter("all"); setGatewayFilter("all");
    setDueFilter("all"); setDueFrom(""); setDueTo(""); setPaidFrom(""); setPaidTo(""); setAmountMin(""); setAmountMax("");
    setWithCreditFilter("all"); setSortBy("created_desc"); clearStores(); setPage(1);
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignora */ }
  }

  async function loadFinance(storeList: StoreRow[], calc?: CalcParams) {
    setMsg("");
    let q = supabase.from("orders")
      .select("id,store_id,status,created_at,is_paid,paid_at,payment_method,paid_amount,logistic_status,delivery_mode,freight_fee,credit_applied,due_date,delivery_finished_at")
      .neq("status", "awaiting_payment")
      .order("created_at", { ascending: false })
      .limit(MAX_ORDERS);

    // Sem filtro de período explícito, não puxamos o histórico inteiro: apenas os
    // últimos RECENT_PAID_DAYS dias OU qualquer pedido ainda não pago.
    const useDefaultWindow = !dateFrom && !dateTo && !dueFrom && !dueTo && !paidFrom && !paidTo;
    setWindowActive(useDefaultWindow);
    if (useDefaultWindow) {
      q = q.or(`created_at.gte.${addDaysYMD(-RECENT_PAID_DAYS)},is_paid.is.null,is_paid.eq.false`);
    }

    if (storeSelected.length > 0) q = q.in("store_id", storeSelected);
    if (statusFilter !== "all") q = q.eq("status", statusFilter);
    if (logisticFilter !== "all") q = q.eq("logistic_status", logisticFilter);
    if (deliveryFilter !== "all") q = q.eq("delivery_mode", deliveryFilter);
    if (paidFilter === "paid") q = q.eq("is_paid", true);
    if (paidFilter === "unpaid") q = q.or("is_paid.is.null,is_paid.eq.false");
    if (payMethodFilter !== "all") q = q.eq("payment_method", payMethodFilter);
    if (dateFrom) q = q.gte("created_at", toISOStart(dateFrom));
    if (dateTo) q = q.lte("created_at", toISOEnd(dateTo));
    if (dueFrom) q = q.gte("due_date", dueFrom);
    if (dueTo) q = q.lte("due_date", dueTo);
    if (dueFilter === "no_due") q = q.is("due_date", null);
    // data de pagamento (paid_at): filtrar já exclui os não pagos (paid_at null)
    if (paidFrom) q = q.gte("paid_at", toISOStart(paidFrom));
    if (paidTo) q = q.lte("paid_at", toISOEnd(paidTo));

    const { data: ords, error: oErr } = await q;
    if (oErr) { setMsg(oErr.message); setRows([]); return; }

    if ((ords ?? []).length >= MAX_ORDERS) {
      setMsg(`Foram carregados ${MAX_ORDERS} pedidos (limite). Estreite o filtro de datas para garantir que todos entrem nos totais.`);
    }

    let orders = (ords ?? []) as OrderRow[];
    const today = ymdToday();
    const soonLimit = addDaysYMD(3);

    if (dueFilter === "overdue") orders = orders.filter((o) => !o.is_paid && !!o.due_date && o.due_date < today);
    else if (dueFilter === "due_soon") orders = orders.filter((o) => !o.is_paid && !!o.due_date && o.due_date >= today && o.due_date <= soonLimit);
    else if (dueFilter === "today") orders = orders.filter((o) => !!o.due_date && o.due_date === today);
    else if (dueFilter === "future") orders = orders.filter((o) => !!o.due_date && o.due_date > today);
    else if (dueFilter === "with_due") orders = orders.filter((o) => !!o.due_date);

    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      const storeMapText = new Map<string, string>();
      for (const s of storeList) storeMapText.set(s.id, `${s.name ?? ""} ${s.id}`.toLowerCase());
      orders = orders.filter((o) => o.id.toLowerCase().includes(term) || (storeMapText.get(o.store_id) ?? "").includes(term));
    }

    if (orders.length === 0) { setRows([]); return; }

    const orderIds = orders.map((o) => o.id);
    const storeIdsUnique = Array.from(new Set(orders.map((o) => o.store_id)));

    const [totsRes, balsRes, paymentsRes] = await Promise.all([
      fetchInChunks<TotalsRow>(orderIds, (c) =>
        supabase.from("v_order_totals").select("order_id,total_cost").in("order_id", c)),
      fetchInChunks<CreditBalRow>(storeIdsUnique, (c) =>
        supabase.from("v_store_credit_balance").select("store_id,balance").in("store_id", c)),
      fetchInChunks<{ order_id: string; gateway: string | null }>(orderIds, (c) =>
        supabase.from("order_payments").select("order_id,gateway").in("order_id", c).order("created_at", { ascending: false })),
    ]);

    if (totsRes.error || balsRes.error || paymentsRes.error) {
      console.warn("loadFinance lookups:", totsRes.error ?? balsRes.error ?? paymentsRes.error);
      setMsg("Alguns valores podem não ter carregado corretamente. Recarregue a página ou aplique um filtro de período.");
    }

    const totalsMap = new Map<string, number>();
    for (const r of totsRes.data as TotalsRow[]) totalsMap.set(r.order_id, Number(r.total_cost) || 0);

    const balMap = new Map<string, number>();
    for (const r of balsRes.data as CreditBalRow[]) balMap.set(r.store_id, Number(r.balance) || 0);

    // gateway: pega o mais recente por pedido (já vem ordenado por created_at desc)
    const gatewayMap = new Map<string, string | null>();
    for (const p of paymentsRes.data as Array<{ order_id: string; gateway: string | null }>) {
      if (p.order_id && !gatewayMap.has(p.order_id)) {
        gatewayMap.set(p.order_id, p.gateway ?? null);
      }
    }

    let plans = new Map<string, Installment[]>();
    try {
      plans = await loadInstallments(supabase, orders.filter((o) => !o.is_paid).map((o) => o.id));
    } catch (e) {
      console.warn("loadFinance parcelas:", e);
      setMsg("As parcelas não carregaram. Recarregue a página antes de confiar nos valores em aberto.");
    }

    const storeMap = new Map<string, string>();
    for (const s of storeList) storeMap.set(s.id, s.name ?? s.id);

    const calcUse = calc ?? calcParamsFromCurrentState();
    setCalcAplicado(calcUse);
    const { aplicar, multaPct, jurosDiaPct } = calcUse;

    let ui: RowUi[] = orders.map((o) => {
      const frete = o.delivery_mode === "FRETE" ? Number(o.freight_fee ?? 0) : 0;
      const mercadoria = totalsMap.get(o.id) ?? 0;
      const total = mercadoria + frete;
      const credit = Number(o.credit_applied ?? 0);
      const plan = plans.get(o.id);
      const ps = plan ? summarizePlan(plan, calcUse, today) : null;
      const a_pagar_base = ps ? ps.base : Math.max(total - credit, 0);
      const is_overdue = !!o.due_date && !o.is_paid && o.due_date < today;
      const is_due_soon = !!o.due_date && !o.is_paid && o.due_date >= today && o.due_date <= soonLimit;
      const days_late = is_overdue && o.due_date ? Math.max(daysBetweenYMD(o.due_date, today), 1) : 0;
      const multa = ps ? ps.multa : aplicar && is_overdue ? a_pagar_base * multaPct : 0;
      const juros = ps ? ps.juros : aplicar && is_overdue ? a_pagar_base * jurosDiaPct * days_late : 0;
      const encargos = multa + juros;
      const paid_amount_num = Number(o.paid_amount ?? 0) || 0;
      const a_pagar_exib = o.is_paid && paid_amount_num > 0 ? paid_amount_num : Math.max(a_pagar_base + encargos, 0);

      return {
        id: o.id, store_id: o.store_id, store_name: storeMap.get(o.store_id) ?? o.store_id,
        status: o.status, logistic_status: o.logistic_status, delivery_mode: o.delivery_mode,
        due_date: o.due_date ?? null,
        delivery_finished_at: (o as any).delivery_finished_at ?? null,
        gateway: gatewayMap.get(o.id) ?? null,
        is_overdue, is_due_soon,
        is_paid: !!o.is_paid, paid_at: o.paid_at, payment_method: o.payment_method,
        paid_amount: o.paid_amount ?? null, created_at: o.created_at,
        mercadoria, frete, total, credit_applied: credit, a_pagar_base,
        days_late, multa, juros, encargos, a_pagar_exib,
        credit_balance: balMap.get(o.store_id) ?? 0,
        parcelas: plan,
      };
    });

    if (withCreditFilter === "yes") ui = ui.filter((r) => r.credit_applied > 0);
    else if (withCreditFilter === "no") ui = ui.filter((r) => r.credit_applied <= 0);

    // Plataforma de pagamento (gateway) — vem de order_payments, filtro no cliente
    if (gatewayFilter !== "all") {
      ui = ui.filter((r) =>
        gatewayFilter === "none"
          ? gatewayGroup(r.gateway) === ""
          : gatewayGroup(r.gateway) === gatewayFilter,
      );
    }

    const min = amountMin ? parseMoneyInput(amountMin) : null;
    const max = amountMax ? parseMoneyInput(amountMax) : null;
    if (min !== null) ui = ui.filter((r) => r.a_pagar_exib >= min);
    if (max !== null) ui = ui.filter((r) => r.a_pagar_exib <= max);

    ui.sort((a, b) => {
      if (sortBy === "created_asc") return dateToTs(a.created_at) - dateToTs(b.created_at);
      if (sortBy === "created_desc") return dateToTs(b.created_at) - dateToTs(a.created_at);
      if (sortBy === "due_asc") return dateToTs(a.due_date) - dateToTs(b.due_date);
      if (sortBy === "due_desc") return dateToTs(b.due_date) - dateToTs(a.due_date);
      if (sortBy === "paid_asc") return dateToTs(a.paid_at) - dateToTs(b.paid_at);
      if (sortBy === "paid_desc") return dateToTs(b.paid_at) - dateToTs(a.paid_at);
      if (sortBy === "amount_asc") return a.a_pagar_exib - b.a_pagar_exib;
      if (sortBy === "amount_desc") return b.a_pagar_exib - a.a_pagar_exib;
      if (sortBy === "store_asc") return a.store_name.localeCompare(b.store_name, "pt-BR");
      if (sortBy === "store_desc") return b.store_name.localeCompare(a.store_name, "pt-BR");
      return dateToTs(b.created_at) - dateToTs(a.created_at);
    });

    setRows(ui);
    setPage(1);
  }

  useEffect(() => {
    (async () => {
      setLoading(true); setMsg("");
      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) { router.push("/login"); return; }
      const settingsRow = await loadFinanceSettings();
      const storeList = await loadStores();
      await loadFinance(storeList, calcParamsFromSettingsRow(settingsRow));
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onApply() {
    setLoading(true);
    const storeList = await loadStores();
    await loadFinance(storeList, calcParamsFromCurrentState());
    setLoading(false);
  }

  useEffect(() => {
    if (dApplyTick > 0) onApply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dApplyTick]);

  const [calcAplicado, setCalcAplicado] = useState<CalcParams>({ aplicar: false, multaPct: 0, jurosDiaPct: 0 });
  const rowsParcelas = useMemo(() => expandParcelas(rows, calcAplicado), [rows, calcAplicado]);

  const resumo = useMemo(() => {
    const totalMercadoria = rows.reduce((a, r) => a + r.mercadoria, 0);
    const totalFrete = rows.reduce((a, r) => a + r.frete, 0);
    const totalTotal = rows.reduce((a, r) => a + r.total, 0);
    const totalCredito = rows.reduce((a, r) => a + r.credit_applied, 0);
    const totalApagar = rowsParcelas.reduce((a, r) => a + (!r.is_paid ? r.a_pagar_exib : 0), 0);
    const totalPago = rowsParcelas.reduce((a, r) => a + (r.is_paid ? r.a_pagar_exib : 0), 0);
    const qtdVencidos = rowsParcelas.filter((r) => r.is_overdue).length;
    const qtdAVencer = rowsParcelas.filter((r) => r.is_due_soon).length;
    const valorVencido = rowsParcelas.filter((r) => r.is_overdue).reduce((a, r) => a + (!r.is_paid ? r.a_pagar_exib : 0), 0);
    const valorAVencer = rowsParcelas.filter((r) => r.is_due_soon).reduce((a, r) => a + (!r.is_paid ? r.a_pagar_exib : 0), 0);
    return { totalMercadoria, totalFrete, totalTotal, totalCredito, totalApagar, totalPago, totalAberto: totalApagar, qtdVencidos, qtdAVencer, valorVencido, valorAVencer };
  }, [rows, rowsParcelas]);

  const storeFilteredList = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter((s) => `${s.name ?? ""} ${s.id}`.toLowerCase().includes(q));
  }, [stores, storeSearch]);

  const filtrosAtivos = activeFilterCount({ storeSelected, searchTerm, paidFilter, statusFilter, logisticFilter, deliveryFilter, dateFrom, dateTo, payMethodFilter, gatewayFilter, dueFilter, dueFrom, dueTo, paidFrom, paidTo, amountMin, amountMax, withCreditFilter, sortBy });

  const mInput = "h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900 outline-none focus:border-cyan-500";
  const mSelect = (label: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[]) => (
    <MField label={label}>
      <select className={mInput} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </MField>
  );
  const mDate = (label: string, value: string, onChange: (v: string) => void) => (
    <MField label={label}><input type="date" className={mInput} value={value} onChange={(e) => onChange(e.target.value)} /></MField>
  );
  const mChip = (label: string, run: () => void) => (
    <button type="button" onClick={run} className="shrink-0 rounded-full border border-slate-200 bg-white px-4 py-2 text-[14px] font-semibold text-slate-700 active:bg-slate-100">{label}</button>
  );

  return (
    <>
    {/* ===================== CELULAR ===================== */}
    <div className="-mx-4 -my-4 md:hidden">
      <div className="px-4 pt-4">
        {msg ? <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-700">{msg}</div> : null}

        {/* resumo */}
        <div className="rounded-2xl bg-slate-100/70 p-4">
          <div className="text-[14px] text-slate-600">Em aberto</div>
          <div className="mt-1 text-[30px] font-bold leading-none tracking-[-0.02em] text-slate-900">{money(resumo.totalAberto)}</div>
          <div className="mt-4 grid grid-cols-2 border-t border-slate-200 pt-3">
            <div className="pr-3">
              <div className="text-[14px] text-slate-600">Vencidos</div>
              <div className={["mt-0.5 text-[24px] font-bold leading-tight", resumo.qtdVencidos ? "text-red-600" : "text-slate-900"].join(" ")}>{resumo.qtdVencidos}</div>
              <div className="text-[13px] text-slate-500">{money(resumo.valorVencido)}</div>
            </div>
            <div className="border-l border-slate-200 pl-4">
              <div className="text-[14px] text-slate-600">A vencer (3 dias)</div>
              <div className={["mt-0.5 text-[24px] font-bold leading-tight", resumo.qtdAVencer ? "text-amber-600" : "text-slate-900"].join(" ")}>{resumo.qtdAVencer}</div>
              <div className="text-[13px] text-slate-500">{money(resumo.valorAVencer)}</div>
            </div>
          </div>
        </div>

        {/* saldo Asaas + conferência */}
        <div className="mt-4 space-y-3">
          <SaldoAsaasCard s={asaasSaldo} onConciliar={() => setShowConciliacao(true)} compact />
          <SaldoSantanderCard s={santanderSaldo} compact />
        </div>

        {/* busca + filtros */}
        <form className="mt-5 flex gap-3" onSubmit={(e) => { e.preventDefault(); onApply(); }}>
          <label className="flex h-[52px] flex-1 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="h-6 w-6 shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5l-4.5-4.5" /></svg>
            <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Buscar pedido ou loja" enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400" />
          </label>
          <button type="button" onClick={() => setMFilterOpen(true)} title="Filtros"
            className={["relative grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl border shadow-sm", filtrosAtivos ? "border-cyan-600 bg-cyan-50 text-cyan-700" : "border-slate-200 bg-white text-cyan-700"].join(" ")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="h-6 w-6"><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="white" /><circle cx="15" cy="12" r="2" fill="white" /><circle cx="9" cy="18" r="2" fill="white" /></svg>
            {filtrosAtivos ? <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-cyan-600 px-1 text-[11px] font-bold text-white">{filtrosAtivos}</span> : null}
          </button>
        </form>

        {/* ações */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button type="button" onClick={() => setShowRelatorio(true)} disabled={loading || rows.length === 0}
            className="h-11 rounded-xl bg-slate-900 text-[14px] font-semibold text-white disabled:opacity-40">Relatório</button>
          <button type="button" onClick={() => setMSettingsOpen(true)}
            className="h-11 rounded-xl border border-slate-200 bg-white text-[14px] font-semibold text-slate-700">Cobrança</button>
          <button type="button" onClick={onApply} disabled={loading}
            className="h-11 rounded-xl border border-slate-200 bg-white text-[14px] font-semibold text-slate-700 disabled:opacity-40">{loading ? "..." : "Recarregar"}</button>
        </div>

        {windowActive ? (
          <div className="mt-3 text-[13px] leading-5 text-slate-500">
            Mostrando os últimos {RECENT_PAID_DAYS} dias + todos em aberto. Para o histórico completo, use “Criado de” nos filtros.
          </div>
        ) : null}

        {/* resumo financeiro completo */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
          <button type="button" onClick={() => setMResumoOpen((v) => !v)} className="flex w-full items-center justify-between px-4 py-4 text-left">
            <span>
              <span className="block text-[17px] font-bold text-slate-900">Resumo financeiro</span>
              <span className="block text-[14px] text-slate-500">Total {money(resumo.totalTotal)} • Pago {money(resumo.totalPago)}</span>
            </span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className={["h-6 w-6 text-slate-600 transition-transform", mResumoOpen ? "rotate-180" : ""].join(" ")}><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {mResumoOpen ? (
            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 p-3">
              {[
                ["Mercadoria", money(resumo.totalMercadoria)],
                ["Frete", money(resumo.totalFrete)],
                ["Total", money(resumo.totalTotal)],
                ["Crédito abatido", `- ${money(resumo.totalCredito)}`],
                ["A pagar (exibido)", money(resumo.totalApagar)],
                ["Pago", money(resumo.totalPago)],
                ["Em aberto", money(resumo.totalAberto)],
                ["Qtd. vencidos", String(resumo.qtdVencidos)],
                ["Qtd. a vencer", String(resumo.qtdAVencer)],
                ["Valor vencido", money(resumo.valorVencido)],
              ].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="text-[12px] text-slate-500">{l}</div>
                  <div className="mt-0.5 text-[16px] font-bold text-slate-900">{v}</div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* lista */}
      <div className="mt-4 min-h-[40vh] bg-slate-50 px-4 pb-6 pt-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[17px] font-bold text-slate-900">{rows.length} {rows.length === 1 ? "pedido" : "pedidos"}</div>
          {filtrosAtivos ? (
            <button type="button" onClick={() => setMFilterOpen(true)} className="text-[15px] font-medium text-cyan-700">{filtrosAtivos} filtro(s) ativo(s)</button>
          ) : null}
        </div>
        {loading ? (
          <div className="py-10 text-center text-slate-500">Carregando…</div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">Nenhum dado encontrado com os filtros atuais.</div>
        ) : (
          <FinanceTable only="mobile" rows={rows} onRowClick={(id) => router.push(`/adm/pedidos/${id}`)} viewMode={viewMode} page={page} onPageChange={setPage} editingPaymentId={editingPaymentId} setEditingPaymentId={setEditingPaymentId} savingPaymentId={savingPaymentId} updatePaymentMethod={updatePaymentMethod} editingDueDateId={editingDueDateId} setEditingDueDateId={setEditingDueDateId} savingDueDateId={savingDueDateId} updateDueDate={updateDueDate} />
        )}
      </div>

    </div>

    {/* ===================== COMPUTADOR (layout novo) ===================== */}
    <div className="hidden md:block">
      {/* título + ações */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-slate-900">Financeiro</h1>
          <div className="text-[16px] text-slate-500">Acompanhe recebimentos e cobranças das lojas</div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button type="button" onClick={onApply} disabled={loading} title="Recarregar"
            className="grid h-12 w-12 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={["h-5 w-5", loading ? "animate-spin" : ""].join(" ")}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
          </button>
          <button type="button" onClick={() => setMSettingsOpen(true)}
            className="flex h-12 items-center gap-2 rounded-xl border-2 border-cyan-600 bg-white px-5 text-[16px] font-semibold text-cyan-700 hover:bg-cyan-50">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
            Cobrança
          </button>
          <button type="button" onClick={() => setShowRelatorio(true)} disabled={loading || rows.length === 0}
            className="flex h-12 items-center gap-2 rounded-xl bg-cyan-600 px-5 text-[16px] font-semibold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] hover:bg-cyan-700 disabled:opacity-40">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M4 20h16" /></svg>
            Relatório
          </button>
        </div>
      </div>

      {msg ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-700">{msg}</div> : null}

      {/* saldo Asaas + conferência */}
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <SaldoAsaasCard s={asaasSaldo} onConciliar={() => setShowConciliacao(true)} />
        <SaldoSantanderCard s={santanderSaldo} />
      </div>

      {/* indicadores */}
      <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[
          { label: "Total a receber", value: money(resumo.totalAberto), sub: "Em aberto + vencidos", color: "text-slate-900", box: "bg-cyan-50 text-cyan-700",
            icon: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M16 13h2" /><path d="M3 10h18" /></> },
          { label: "Recebido no filtro", value: money(resumo.totalPago), sub: "Pedidos já pagos", color: "text-emerald-700", box: "bg-emerald-50 text-emerald-600",
            icon: <path d="M5 12l5 5L20 7" /> },
          { label: "Em aberto", value: money(Math.max(resumo.totalAberto - resumo.valorVencido, 0)), sub: `${resumo.qtdAVencer} vencem em até 3 dias`, color: "text-cyan-700", box: "bg-sky-50 text-cyan-700",
            icon: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><path d="M10 13h6M10 17h6" /></> },
          { label: "Vencido", value: money(resumo.valorVencido), sub: `${resumo.qtdVencidos} ${resumo.qtdVencidos === 1 ? "cobrança" : "cobranças"}`, color: "text-red-600", box: "bg-red-50 text-red-600",
            icon: <><path d="M12 3l10 18H2z" /><path d="M12 10v5" /><path d="M12 18h.01" /></> },
        ].map((k) => (
          <div key={k.label} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
            <div className={["grid h-12 w-12 shrink-0 place-items-center rounded-2xl 2xl:h-14 2xl:w-14", k.box].join(" ")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">{k.icon}</svg>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium text-slate-700">{k.label}</div>
              <div className={["truncate font-extrabold leading-tight tracking-[-0.02em]", k.value.length > 13 ? "text-[17px] 2xl:text-[22px]" : k.value.length > 10 ? "text-[19px] 2xl:text-[26px]" : "text-[22px] 2xl:text-[26px]", k.color].join(" ")}>{k.value}</div>
              <div className="truncate text-[13px] text-slate-500">{k.sub}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 text-right">
        <button type="button" onClick={() => setMResumoOpen((v) => !v)} className="text-[14px] font-medium text-cyan-700 hover:underline">
          {mResumoOpen ? "Esconder resumo completo" : "Ver resumo completo"}
        </button>
      </div>
      {mResumoOpen ? (
        <div className="mt-2 grid grid-cols-5 gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
          {[
            ["Mercadoria", money(resumo.totalMercadoria)],
            ["Frete", money(resumo.totalFrete)],
            ["Total", money(resumo.totalTotal)],
            ["Crédito abatido", `- ${money(resumo.totalCredito)}`],
            ["A pagar (exibido)", money(resumo.totalApagar)],
            ["Pago", money(resumo.totalPago)],
            ["Em aberto", money(resumo.totalAberto)],
            ["Qtd. vencidos", String(resumo.qtdVencidos)],
            ["Qtd. a vencer", String(resumo.qtdAVencer)],
            ["Valor vencido", money(resumo.valorVencido)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-slate-50 px-3 py-2.5">
              <div className="text-[12px] text-slate-500">{l}</div>
              <div className="mt-0.5 text-[16px] font-bold text-slate-900">{v}</div>
            </div>
          ))}
        </div>
      ) : null}

      {/* abas (atalhos de filtro) */}
      <div className="mt-4 flex gap-8 border-b border-slate-200">
        {([
          ["all", "Todas", () => { setPaidFilter("all"); setDueFilter("all"); }],
          ["unpaid", "Em aberto", () => { setPaidFilter("unpaid"); setDueFilter("all"); }],
          ["overdue", "Vencidas", () => { setPaidFilter("unpaid"); setDueFilter("overdue"); }],
          ["due_soon", "A vencer", () => { setPaidFilter("unpaid"); setDueFilter("due_soon"); }],
          ["paid", "Pagas", () => { setPaidFilter("paid"); setDueFilter("all"); }],
        ] as const).map(([key, label, run]) => {
          const current = paidFilter === "paid" ? "paid" : paidFilter === "unpaid" ? (dueFilter === "overdue" ? "overdue" : dueFilter === "due_soon" ? "due_soon" : dueFilter === "all" ? "unpaid" : "") : (dueFilter === "all" ? "all" : "");
          const active = current === key;
          return (
            <button key={key} type="button" disabled={loading} onClick={() => { run(); setPage(1); setDApplyTick((t) => t + 1); }}
              className={["-mb-px border-b-[3px] px-1 pb-3 pt-2 text-[17px] transition disabled:opacity-50", active ? "border-cyan-600 font-semibold text-cyan-700" : "border-transparent text-slate-600 hover:text-slate-900"].join(" ")}>
              {label}
            </button>
          );
        })}
      </div>

      {/* filtros + tabela */}
      <div className="mt-6 rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
        <form className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.3fr)_auto_auto] gap-3" onSubmit={(e) => { e.preventDefault(); setPage(1); onApply(); }}>
          <label className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5 shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5l-4.5-4.5" /></svg>
            <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Buscar loja ou pedido"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400" />
          </label>

          <div className="relative" ref={popRef}>
            <button type="button" onClick={() => setStorePopoverOpen((v) => !v)} disabled={loading}
              className="flex h-12 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 text-left text-[16px] text-slate-800 hover:bg-slate-50 disabled:opacity-50">
              <span className="truncate">{storeButtonLabel()}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5 shrink-0 text-slate-500"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {storePopoverOpen ? (
              <div className="absolute left-0 z-50 mt-2 w-[360px] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                <input value={storeSearch} onChange={(e) => setStoreSearch(e.target.value)} placeholder="Buscar loja..."
                  className="h-11 w-full rounded-xl border border-slate-200 px-3 text-[15px] outline-none focus:border-cyan-500" />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" onClick={clearStores} className="h-9 rounded-lg border border-slate-200 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">Todas</button>
                  <button type="button" onClick={() => selectOnlyVisible(storeFilteredList)} disabled={storeFilteredList.length === 0}
                    className="h-9 rounded-lg border border-slate-200 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Selecionar filtradas</button>
                </div>
                <div className="mt-2 max-h-64 divide-y divide-slate-100 overflow-auto">
                  {storeFilteredList.length === 0 ? <div className="p-3 text-[14px] text-slate-500">Nenhuma loja encontrada.</div> : storeFilteredList.map((st) => (
                    <label key={st.id} className="flex cursor-pointer items-center gap-3 px-1 py-2 hover:bg-slate-50">
                      <input type="checkbox" className="h-4 w-4" checked={storeSelected.includes(st.id)} onChange={() => toggleStore(st.id)} />
                      <span className="truncate text-[15px] text-slate-900">{st.name ?? st.id}</span>
                    </label>
                  ))}
                </div>
                <button type="button" onClick={() => { setStorePopoverOpen(false); setPage(1); onApply(); }}
                  className="mt-3 h-10 w-full rounded-xl bg-cyan-600 text-[15px] font-semibold text-white hover:bg-cyan-700">Aplicar</button>
              </div>
            ) : null}
          </div>

          <div className="flex h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5 shrink-0"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Criado de"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-slate-900 outline-none" />
            <span className="text-slate-300">–</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Criado até"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-slate-900 outline-none" />
          </div>

          <button type="button" onClick={() => setMFilterOpen(true)}
            className={["relative flex h-12 items-center gap-2 rounded-xl border px-4 text-[15px] font-semibold", filtrosAtivos ? "border-cyan-600 bg-cyan-50 text-cyan-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"].join(" ")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Mais filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""}
          </button>
          <button type="submit" disabled={loading}
            className="h-12 rounded-xl bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
            {loading ? "Filtrando..." : "Filtrar"}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between gap-3">
          <div className="text-[19px] font-bold text-slate-900">Cobranças</div>
          <div className="flex items-center gap-3">
            {dDetailed ? (
              <button type="button" onClick={() => setViewMode((v) => (v === "compact" ? "full" : "compact"))} className="text-[14px] font-medium text-cyan-700 hover:underline">
                {viewMode === "compact" ? "Mostrar todas as colunas" : "Menos colunas"}
              </button>
            ) : null}
            <button type="button" onClick={() => setDDetailed((v) => !v)}
              className="h-9 rounded-lg border border-slate-200 px-3 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">
              {dDetailed ? "Tabela simples" : "Tabela detalhada"}
            </button>
          </div>
        </div>

        <div className="mt-3">
          {loading ? (
            <div className="py-12 text-center text-slate-500">Carregando…</div>
          ) : rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-slate-500">Nenhuma cobrança encontrada com os filtros atuais.</div>
          ) : dDetailed ? (
            <FinanceTable only="desktop" rows={rows} onRowClick={(id) => router.push(`/adm/pedidos/${id}`)} viewMode={viewMode} page={page} onPageChange={setPage} editingPaymentId={editingPaymentId} setEditingPaymentId={setEditingPaymentId} savingPaymentId={savingPaymentId} updatePaymentMethod={updatePaymentMethod} editingDueDateId={editingDueDateId} setEditingDueDateId={setEditingDueDateId} savingDueDateId={savingDueDateId} updateDueDate={updateDueDate} />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] border-collapse text-[15px]">
                  <thead>
                    <tr className="bg-slate-50 text-left text-[14px] font-semibold text-slate-700">
                      <th className="rounded-l-xl px-3 py-3">Loja / Descrição</th>
                      <th className="px-3 py-3">Referência</th>
                      <th className="px-3 py-3">Vencimento</th>
                      <th className="px-3 py-3">Valor</th>
                      <th className="px-3 py-3">Pagamento</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="rounded-r-xl px-3 py-3">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => {
                      const st = r.is_paid ? { t: "Pago", c: "bg-green-100 text-green-700" }
                        : r.is_overdue ? { t: "Vencido", c: "bg-red-100 text-red-600" }
                        : r.is_due_soon ? { t: "A vencer", c: "bg-amber-100 text-amber-700" }
                        : { t: "Em aberto", c: "bg-sky-100 text-cyan-700" };
                      return (
                        <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="min-w-[210px] px-3 py-3">
                            <div className="font-bold text-slate-900">{r.store_name}</div>
                            <div className="text-[14px] text-slate-500">
                              Pedido de produtos · {r.created_at ? new Date(r.created_at).toLocaleDateString("pt-BR") : "—"} · {logisticLabel(r.logistic_status)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-700">{orderCode(r.id)}</td>
                          <td className="px-3 py-3">
                            {editingDueDateId === r.id ? (
                              <input type="date" autoFocus disabled={savingDueDateId === r.id} defaultValue={r.due_date ?? ""}
                                onBlur={(e) => { updateDueDate(r.id, e.target.value); }}
                                className="h-9 rounded-lg border border-cyan-500 bg-white px-2 text-slate-900" />
                            ) : (
                              <>
                                <div className="text-slate-800">{fmtYMDToBR(r.due_date)}</div>
                                {!r.is_paid && r.encargos > 0 ? <div className="text-[12px] text-red-600">+{money(r.encargos)} encargos ({r.days_late}d)</div> : null}
                              </>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">{money(r.a_pagar_exib)}</div>
                            <ParcelasInfo r={r} />
                          </td>
                          <td className="px-3 py-3">
                            {editingPaymentId === r.id ? (
                              <select autoFocus disabled={savingPaymentId === r.id} defaultValue={r.payment_method ?? ""}
                                onBlur={() => setEditingPaymentId(null)} onChange={(e) => updatePaymentMethod(r.id, e.target.value)}
                                className="h-9 rounded-lg border border-cyan-500 bg-white px-2 text-slate-900">
                                <option value="">—</option>
                                <option value="PIX">PIX</option>
                                <option value="CARTAO">CARTAO</option>
                                <option value="BOLETO">BOLETO</option>
                              </select>
                            ) : (
                              <>
                                <div className="text-slate-800">{r.payment_method === "PIX" ? "Pix" : r.payment_method === "CARTAO" ? "Cartão" : r.payment_method === "BOLETO" ? "Boleto" : "—"}</div>
                                <div className="text-[13px] text-slate-500">{r.is_paid && r.paid_at ? `Pago em ${new Date(r.paid_at).toLocaleDateString("pt-BR")}` : r.gateway ? gatewayLabel(r.gateway) : ""}</div>
                              </>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className={["inline-flex whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold", st.c].join(" ")}>{st.t}</span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-3">
                              <button type="button" onClick={() => router.push(`/adm/pedidos/${r.id}`)} className="whitespace-nowrap font-semibold text-cyan-700 hover:underline">Ver detalhes</button>
                              <div className="relative">
                                <button type="button" onClick={(e) => { const rc = e.currentTarget.getBoundingClientRect(); const below = window.innerHeight - rc.bottom - 12; const above = rc.top - 12; setDMenuPos(below >= 320 || below >= above ? { top: rc.bottom + 4, right: window.innerWidth - rc.right, maxH: Math.max(160, below) } : { bottom: window.innerHeight - rc.top + 4, right: window.innerWidth - rc.right, maxH: Math.max(160, above) }); setDMenuId((v) => (v === r.id ? null : r.id)); }} title="Mais ações"
                                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                                </button>
                                {dMenuId === r.id ? (
                                  <>
                                    <div className="fixed inset-0 z-40" onClick={() => setDMenuId(null)} onWheel={() => setDMenuId(null)} />
                                    <div className="fixed z-50 w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl" style={{ top: dMenuPos.top, bottom: dMenuPos.bottom, right: dMenuPos.right, maxHeight: dMenuPos.maxH }}>
                                      <button type="button" onClick={() => { setDMenuId(null); setEditingDueDateId(r.id); }} className="block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50">Alterar vencimento</button>
                                      <button type="button" onClick={() => { setDMenuId(null); setEditingPaymentId(r.id); }} className="block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50">Alterar forma de pagamento</button>
                                      <button type="button" onClick={() => { setDMenuId(null); router.push(`/adm/pedidos/${r.id}`); }} className="block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50">Abrir pedido</button>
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
                  Exibindo {Math.min((page - 1) * PAGE_SIZE + 1, rows.length)}–{Math.min(page * PAGE_SIZE, rows.length)} de {rows.length} {rows.length === 1 ? "cobrança" : "cobranças"}
                </div>
                {Math.ceil(rows.length / PAGE_SIZE) > 1 ? (
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">‹</button>
                    {Array.from({ length: Math.ceil(rows.length / PAGE_SIZE) }, (_, i) => i + 1)
                      .filter((n) => n === 1 || n === Math.ceil(rows.length / PAGE_SIZE) || Math.abs(n - page) <= 1)
                      .map((n, i, arr) => (
                        <span key={n} className="flex items-center gap-2">
                          {i > 0 && n - arr[i - 1] > 1 ? <span className="text-slate-400">…</span> : null}
                          <button type="button" onClick={() => setPage(n)}
                            className={["grid h-10 min-w-10 place-items-center rounded-xl border px-2 text-[15px] font-semibold", n === page ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"].join(" ")}>{n}</button>
                        </span>
                      ))}
                    <button type="button" onClick={() => setPage(Math.min(Math.ceil(rows.length / PAGE_SIZE), page + 1))} disabled={page >= Math.ceil(rows.length / PAGE_SIZE)}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">›</button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>

      {windowActive ? (
        <div className="mt-3 text-[13px] text-slate-500">
          Mostrando os últimos {RECENT_PAID_DAYS} dias + todas as cobranças em aberto. Para o histórico completo, preencha a data inicial.
        </div>
      ) : null}
    </div>

    {/* painéis (celular: de baixo; computador: na lateral) */}
      {/* painel: filtros */}
      <MSheet open={mFilterOpen} onClose={() => setMFilterOpen(false)} title="Filtros"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={resetAllFilters} disabled={loading} className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700">Limpar</button>
            <button type="button" onClick={() => { setMFilterOpen(false); onApply(); }} disabled={loading} className="h-12 rounded-xl bg-cyan-600 font-semibold text-white">{loading ? "Aplicando..." : "Aplicar filtros"}</button>
          </div>
        }>
        <div className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          {mChip("Criados hoje", () => { const h = ymdToday(); setDateFrom(h); setDateTo(h); })}
          {mChip("Últimos 7 dias", () => { setDateFrom(addDaysYMD(-7)); setDateTo(ymdToday()); })}
          {mChip("Últimos 30 dias", () => { setDateFrom(addDaysYMD(-30)); setDateTo(ymdToday()); })}
          {mChip("Pagos hoje", () => { const h = ymdToday(); setPaidFrom(h); setPaidTo(h); setPaidFilter("paid"); })}
          {mChip("Pagos 7 dias", () => { setPaidFrom(addDaysYMD(-7)); setPaidTo(ymdToday()); setPaidFilter("paid"); })}
          {mChip("Em aberto vencidos", () => { setDueFilter("overdue"); setPaidFilter("unpaid"); })}
          {mChip("A vencer", () => { setDueFilter("due_soon"); setPaidFilter("unpaid"); })}
          {mChip("Somente pagos", () => setPaidFilter("paid"))}
          {mChip("Somente em aberto", () => setPaidFilter("unpaid"))}
        </div>

        <div className="space-y-4">
          <MField label="Lojas">
            <button type="button" onClick={() => setMStoresOpen((v) => !v)} className={mInput + " flex items-center justify-between text-left"}>
              <span className="truncate">{storeButtonLabel()}</span><span className="text-slate-400">{mStoresOpen ? "▲" : "▼"}</span>
            </button>
          </MField>
          {mStoresOpen ? (
            <div className="rounded-xl border border-slate-200 p-3">
              <input value={storeSearch} onChange={(e) => setStoreSearch(e.target.value)} placeholder="Buscar loja..." className={mInput} />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={clearStores} className="h-10 rounded-lg border border-slate-200 text-[14px] font-semibold text-slate-700">Todas</button>
                <button type="button" onClick={() => selectOnlyVisible(storeFilteredList)} disabled={storeFilteredList.length === 0} className="h-10 rounded-lg border border-slate-200 text-[14px] font-semibold text-slate-700 disabled:opacity-40">Selecionar filtradas</button>
              </div>
              <div className="mt-2 max-h-60 divide-y divide-slate-100 overflow-auto">
                {storeFilteredList.length === 0 ? <div className="p-3 text-slate-500">Nenhuma loja encontrada.</div> : storeFilteredList.map((st) => (
                  <label key={st.id} className="flex items-center gap-3 px-1 py-2.5">
                    <input type="checkbox" className="h-5 w-5" checked={storeSelected.includes(st.id)} onChange={() => toggleStore(st.id)} />
                    <span className="truncate text-[15px] text-slate-900">{st.name ?? st.id}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            {mSelect("Situação", paidFilter, setPaidFilter, [{ value: "all", label: "Todos" }, { value: "paid", label: "Somente pagos" }, { value: "unpaid", label: "Somente em aberto" }])}
            {mSelect("Vencimento", dueFilter, setDueFilter, [{ value: "all", label: "Todos" }, { value: "overdue", label: "Vencidos" }, { value: "due_soon", label: "A vencer (3 dias)" }, { value: "today", label: "Vence hoje" }, { value: "future", label: "Vence depois" }, { value: "with_due", label: "Com vencimento" }, { value: "no_due", label: "Sem vencimento" }])}
            {mSelect("Forma de pagamento", payMethodFilter, setPayMethodFilter, [{ value: "all", label: "Todas" }, { value: "PIX", label: "PIX" }, { value: "CARTAO", label: "Cartão" }, { value: "BOLETO", label: "Boleto" }])}
            {mSelect("Plataforma", gatewayFilter, setGatewayFilter, [{ value: "all", label: "Todas" }, { value: "SANTANDER", label: "Santander" }, { value: "ASAAS", label: "Asaas" }, { value: "MP", label: "Mercado Pago" }, { value: "none", label: "Sem registro" }])}
            {mSelect("Status do pedido", statusFilter, setStatusFilter, [{ value: "all", label: "Todos" }, { value: "submitted", label: "Submitted" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }])}
            {mSelect("Status logístico", logisticFilter, setLogisticFilter, [{ value: "all", label: "Todos" }, { value: "RECEBIDO", label: "Recebido" }, { value: "EM_SEPARACAO", label: "Em separação" }, { value: "SAIU_PARA_ENTREGA", label: "Saiu para entrega" }, { value: "ENTREGUE", label: "Entregue" }])}
            {mSelect("Entrega", deliveryFilter, setDeliveryFilter, [{ value: "all", label: "Todas" }, { value: "FRETE", label: "Frete" }, { value: "RETIRADA", label: "Retirada" }])}
            {mSelect("Usou crédito?", withCreditFilter, setWithCreditFilter, [{ value: "all", label: "Todos" }, { value: "yes", label: "Com crédito" }, { value: "no", label: "Sem crédito" }])}
          </div>
          {mSelect("Ordenar por", sortBy, setSortBy, [{ value: "created_desc", label: "Criação (mais recente)" }, { value: "created_asc", label: "Criação (mais antiga)" }, { value: "due_asc", label: "Vencimento (mais próximo)" }, { value: "due_desc", label: "Vencimento (mais distante)" }, { value: "paid_desc", label: "Pagamento (mais recente)" }, { value: "paid_asc", label: "Pagamento (mais antigo)" }, { value: "amount_desc", label: "A pagar (maior)" }, { value: "amount_asc", label: "A pagar (menor)" }, { value: "store_asc", label: "Loja (A-Z)" }, { value: "store_desc", label: "Loja (Z-A)" }])}
          <div className="grid grid-cols-2 gap-3">
            {mDate("Criado de", dateFrom, setDateFrom)}
            {mDate("Criado até", dateTo, setDateTo)}
            {mDate("Vencimento de", dueFrom, setDueFrom)}
            {mDate("Vencimento até", dueTo, setDueTo)}
            {mDate("Pago de", paidFrom, setPaidFrom)}
            {mDate("Pago até", paidTo, setPaidTo)}
            <MField label="A pagar mín."><input inputMode="decimal" className={mInput} value={amountMin} onChange={(e) => setAmountMin(e.target.value)} placeholder="Ex.: 100" /></MField>
            <MField label="A pagar máx."><input inputMode="decimal" className={mInput} value={amountMax} onChange={(e) => setAmountMax(e.target.value)} placeholder="Ex.: 5000" /></MField>
          </div>
        </div>
      </MSheet>

      {/* painel: configurações de cobrança */}
      <MSheet open={mSettingsOpen} onClose={() => setMSettingsOpen(false)} title="Configurações de cobrança"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={loadFinanceSettings} disabled={settingsLoading || settingsSaving} className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700 disabled:opacity-40">{settingsLoading ? "Carregando..." : "Recarregar"}</button>
            <button type="button" onClick={saveFinanceSettings} disabled={settingsLoading || settingsSaving} className="h-12 rounded-xl bg-cyan-600 font-semibold text-white disabled:opacity-40">{settingsSaving ? "Salvando..." : "Salvar"}</button>
          </div>
        }>
        <div className="space-y-4">
          {mSelect("Provedor PIX ativo", pixProvider, (v) => setPixProvider(normalizeProvider(String(v))), [{ value: "MP", label: "Mercado Pago (MP)" }, { value: "ASAAS", label: "Asaas" }, { value: "SANTANDER", label: "Santander" }])}
          {mSelect("Aplicar multa/juros?", applyLateCharges ? "true" : "false", (v) => setApplyLateCharges(v === "true"), [{ value: "true", label: "Sim" }, { value: "false", label: "Não" }])}
          <div className="grid grid-cols-2 gap-3">
            <MField label="Multa (% uma vez)"><input inputMode="decimal" className={mInput} value={lateFeePercent} onChange={(e) => setLateFeePercent(e.target.value)} placeholder="Ex.: 2" /></MField>
            <MField label="Juros (% ao dia)"><input inputMode="decimal" className={mInput} value={dailyInterestPercent} onChange={(e) => setDailyInterestPercent(e.target.value)} placeholder="Ex.: 0,033" /></MField>
          </div>
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-[13px] leading-5 text-slate-600">
            <div><b>Provedor PIX ativo:</b> define qual integração será usada nos próximos QR Codes do portal do cliente.</div>
            <div><b>Cálculo:</b> multa = A pagar × % uma vez • juros = A pagar × % × dias em atraso.</div>
            <div><b>Pago:</b> quando existir valor pago registrado, mostra o valor efetivamente pago.</div>
          </div>
        </div>
      </MSheet>

      <ConciliacaoAsaasModal open={showConciliacao} onClose={() => setShowConciliacao(false)} onChanged={() => { onApply(); asaasSaldo.reload(); }} />
      {showRelatorio && (
        <RelatorioFinanceiro
          rows={rowsParcelas}
          onClose={() => setShowRelatorio(false)}
          filtroLabel={`Filtro ativo — ${rows.length} pedido(s)`}
        />
      )}
    </>
  );
}