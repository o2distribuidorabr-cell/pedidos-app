"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { requireAdminOrRedirect } from "@/lib/requireAdmin";
import { PageHeader, Card, Badge } from "@/app/components/ui";
import { DeskHeader, DeskNotice, DeskKpis, DeskCard, DeskTable, DeskEmpty, DeskPill, dIcons, deskTdCls, deskTrCls } from "@/app/components/desk";
import { MPill, MSummary, MIconTruck, MIconBag, MIconCalendar, mCardClass, shortCode } from "@/app/components/mobileUi";

type OrderRow = {
  id: string;
  store_id: string | null;
  status: string;
  logistic_status: "RECEBIDO" | "EM_SEPARACAO" | "ENTREGUE" | null;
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
    legal_name: string | null;
  } | null;
};

type OrderItemRow = {
  id: string;
  qty: number;
  unit: string | null;
  unit_cost: number | null;
  products?: {
    id?: string | null;
    sku?: string | null;
    name?: string | null;
    unit?: string | null;
  } | null;
};

function fmtDT(v: string | null | undefined) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString("pt-BR");
  } catch {
    return v;
  }
}

function fmtDate(v: string | null | undefined) {
  if (!v) return "-";
  try {
    const d = new Date(`${v}T12:00:00`);
    return d.toLocaleDateString("pt-BR");
  } catch {
    return v;
  }
}

function fmtBRL(v: number | null | undefined) {
  return Number(v ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtNumBR(v: number) {
  const rounded = Math.round((v + Number.EPSILON) * 100) / 100;
  const isInt = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  return isInt
    ? String(Math.round(rounded))
    : rounded.toLocaleString("pt-BR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
}

function statusTone(status: OrderRow["logistic_status"]) {
  if (status === "ENTREGUE") return "green";
  if (status === "EM_SEPARACAO") return "yellow";
  if (status === "RECEBIDO") return "blue";
  return "neutral";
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

export default function AdmExpedicaoPedidoPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const orderId = params?.id;

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [items, setItems] = useState<OrderItemRow[]>([]);

  useEffect(() => {
    (async () => {
      const ok = await requireAdminOrRedirect(router);
      if (!ok) return;
      await loadData();
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function loadData() {
    if (!orderId) {
      setMsg("Pedido inválido.");
      return;
    }

    setMsg("");

    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select(`
        id,
        store_id,
        status,
        logistic_status,
        delivery_forecast,
        created_at,
        submitted_at,
        approved_at,
        notes,
        delivery_mode,
        freight_fee,
        is_paid,
        paid_at,
        payment_method,
        credit_applied,
        stores:stores (
          id,
          name,
          legal_name
        )
      `)
      .eq("id", orderId)
      .maybeSingle();

    if (orderError || !orderData) {
      setMsg(orderError?.message || "Pedido não encontrado.");
      setOrder(null);
      setItems([]);
      return;
    }

    const normalizedOrder: OrderRow = {
      id: orderData.id,
      store_id: orderData.store_id,
      status: orderData.status,
      logistic_status: orderData.logistic_status ?? "RECEBIDO",
      delivery_forecast: orderData.delivery_forecast ?? null,
      created_at: orderData.created_at ?? null,
      submitted_at: orderData.submitted_at ?? null,
      approved_at: orderData.approved_at ?? null,
      notes: orderData.notes ?? null,
      delivery_mode: orderData.delivery_mode ?? null,
      freight_fee: orderData.freight_fee ?? null,
      is_paid: orderData.is_paid ?? null,
      paid_at: orderData.paid_at ?? null,
      payment_method: orderData.payment_method ?? null,
      credit_applied: orderData.credit_applied ?? null,
      stores: Array.isArray(orderData.stores)
        ? orderData.stores[0] ?? null
        : orderData.stores ?? null,
    };

    setOrder(normalizedOrder);

    const { data: itemsData, error: itemsError } = await supabase
      .from("order_items")
      .select(`
        id,
        qty,
        unit,
        unit_cost,
        products:products (
          id,
          sku,
          name,
          unit
        )
      `)
      .eq("order_id", orderId);

    if (itemsError) {
      setMsg(itemsError.message);
      setItems([]);
      return;
    }

    const normalizedItems: OrderItemRow[] = (itemsData ?? []).map((row: any) => ({
      id: row.id,
      qty: Number(row.qty ?? 0),
      unit: row.unit ?? null,
      unit_cost: row.unit_cost ?? null,
      products: Array.isArray(row.products) ? row.products[0] ?? null : row.products ?? null,
    }));

    setItems(normalizedItems);
  }

  const totals = useMemo(() => {
    const lines = items.length;
    const qtyTotal = items.reduce((acc, item) => acc + Number(item.qty ?? 0), 0);
    const valueTotal = items.reduce(
      (acc, item) => acc + Number(item.qty ?? 0) * Number(item.unit_cost ?? 0),
      0
    );
    return { lines, qtyTotal, valueTotal };
  }, [items]);

  if (loading) {
    return <Card>Carregando...</Card>;
  }

  if (!order) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Pedido da expedição"
          subtitle="Somente leitura"
          right={
            <button
              type="button"
              onClick={() => router.push("/adm/expedicao")}
              className="inline-flex h-11 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              Voltar
            </button>
          }
        />
        <Card>
          <div className="text-sm text-red-600">{msg || "Pedido não encontrado."}</div>
        </Card>
      </div>
    );
  }

  const mStatus = order.logistic_status ?? "RECEBIDO";

  return (
    <>
    {/* ===== Celular (layout de app) ===== */}
    <div className="-mx-4 -my-4 md:hidden">
      <div className="bg-white px-4 pb-4 pt-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => router.push("/adm/expedicao")} aria-label="Voltar"
            className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-700 active:bg-slate-100">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">Pedido para separação</div>
            <div className="truncate text-[20px] font-extrabold tracking-[-0.01em] text-slate-900">Pedido {shortCode(order.id)}</div>
          </div>
        </div>

        <div className={`mt-3 ${mCardClass}`}>
          <div className="px-1">
            <div className="truncate text-[19px] font-extrabold uppercase tracking-[-0.01em] text-slate-900">
              {order.stores?.name || "Loja não identificada"}
            </div>
            {order.stores?.legal_name ? <div className="mt-0.5 truncate text-[14px] text-slate-500">{order.stores.legal_name}</div> : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 px-1">
            <MPill tone={mStatus === "EM_SEPARACAO" ? "amber" : mStatus === "ENTREGUE" ? "green" : "blue"}>
              {mStatus === "EM_SEPARACAO" ? "Em separação" : mStatus === "ENTREGUE" ? "Entregue" : "Recebido"}
            </MPill>
            <MPill tone={order.is_paid ? "green" : "yellow"}>
              {order.is_paid ? "Pago" : "Pendente"} · {paymentLabel(order.payment_method)}
            </MPill>
          </div>
          <div className="mt-3 space-y-2 px-1 text-[16px] text-slate-800">
            <div className="flex items-center gap-3">
              <span className="text-slate-700">{order.delivery_mode === "RETIRADA" ? <MIconBag /> : <MIconTruck />}</span>
              <span>
                {order.delivery_mode === "FRETE" ? "Entrega" : deliveryModeLabel(order.delivery_mode)}
                {Number(order.freight_fee) > 0 ? <span className="text-slate-500"> · frete {fmtBRL(order.freight_fee)}</span> : null}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-slate-700"><MIconCalendar /></span>
              <span>Previsão {fmtDate(order.delivery_forecast)}</span>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 px-1 pt-3 text-[14px]">
            <div>
              <div className="text-slate-500">Criado</div>
              <div className="font-semibold text-slate-900">{fmtDT(order.created_at)}</div>
            </div>
            <div>
              <div className="text-slate-500">Aprovado</div>
              <div className="font-semibold text-slate-900">{fmtDT(order.approved_at)}</div>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <MSummary
            items={[
              { label: "Itens", value: totals.lines },
              { label: "Quantidade", value: fmtNumBR(totals.qtyTotal) },
              { label: "Valor", value: <span className="text-[20px]">{fmtBRL(totals.valueTotal)}</span> },
            ]}
          />
        </div>
      </div>

      <div className="min-h-[40vh] bg-slate-50 px-4 pb-6 pt-5">
        {msg ? (
          <div className="mb-4 whitespace-pre-wrap rounded-2xl border border-slate-200 bg-white p-4 text-[15px] text-slate-700">{msg}</div>
        ) : null}

        <div className="mb-4 text-[17px] font-bold text-slate-900">Itens para separar</div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
            Nenhum item encontrado neste pedido.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item, index) => {
              const unit = item.products?.unit || item.unit || "UN";
              const total = Number(item.qty ?? 0) * Number(item.unit_cost ?? 0);
              return (
                <div key={item.id} className={mCardClass}>
                  <div className="flex items-start gap-3 px-1">
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[14px] font-bold text-slate-600">{index + 1}</div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[17px] font-extrabold leading-snug text-slate-900">{item.products?.name || "Produto sem nome"}</div>
                      <div className="mt-1 text-[14px] text-slate-500">
                        {item.products?.sku || "Sem SKU"} <span className="mx-1">•</span> {fmtBRL(total)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[22px] font-bold leading-none text-cyan-700">{fmtNumBR(item.qty)}</div>
                      <div className="mt-1 text-[13px] font-semibold uppercase text-slate-500">{unit}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {order.notes ? (
          <div className={`mt-4 ${mCardClass}`}>
            <div className="px-1 text-[13px] font-semibold uppercase tracking-wide text-slate-400">Observações</div>
            <div className="mt-2 whitespace-pre-wrap px-1 text-[15px] text-slate-700">{order.notes}</div>
          </div>
        ) : null}
      </div>
    </div>

    {/* ===== Computador (layout novo) ===== */}
    <div className="hidden space-y-6 md:block">
      <DeskHeader
        back={{ label: "Voltar para expedição", onClick: () => router.push("/adm/expedicao") }}
        title={`Pedido ${shortCode(order.id)} · separação`}
        subtitle={order.stores?.name || "Loja não identificada"}
        actions={
          <DeskPill tone={mStatus === "ENTREGUE" ? "green" : mStatus === "EM_SEPARACAO" ? "amber" : "blue"}>
            {mStatus === "EM_SEPARACAO" ? "Em separação" : mStatus === "ENTREGUE" ? "Entregue" : "Recebido"}
          </DeskPill>
        }
      />

      {msg ? <DeskNotice tone="amber">{msg}</DeskNotice> : null}

      <DeskKpis items={[
        { label: "Itens (linhas)", value: String(totals.lines), icon: dIcons.box, tone: "cyan" },
        { label: "Quantidade total", value: fmtNumBR(totals.qtyTotal), icon: dIcons.layers, tone: "violet" },
        { label: "Valor dos itens", value: fmtBRL(totals.valueTotal), icon: dIcons.money, tone: "green" },
        { label: "Previsão de entrega", value: fmtDate(order.delivery_forecast), sub: deliveryModeLabel(order.delivery_mode), icon: dIcons.truck, tone: "amber" },
      ]} />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <div className="min-w-0 space-y-6">
          <DeskCard title="Itens para separar" subtitle="Confira a quantidade de cada produto">
            {items.length === 0 ? (
              <DeskEmpty>Nenhum item encontrado neste pedido.</DeskEmpty>
            ) : (
              <DeskTable minWidth={0} headers={["#", "Produto", "Separar", <span key="v" className="block text-right">Valor</span>]}>
                {items.map((item, index) => {
                  const unit = item.products?.unit || item.unit || "UN";
                  const total = Number(item.qty ?? 0) * Number(item.unit_cost ?? 0);
                  return (
                    <tr key={item.id} className={deskTrCls}>
                      <td className={deskTdCls + " w-10 font-bold text-slate-400"}>{index + 1}</td>
                      <td className={deskTdCls}>
                        <div className="font-semibold text-slate-900">{item.products?.name || "Produto sem nome"}</div>
                        <div className="text-[13px] text-slate-500">SKU {item.products?.sku || "-"}</div>
                      </td>
                      <td className={deskTdCls + " whitespace-nowrap text-[17px] font-bold text-cyan-700"}>{fmtNumBR(item.qty)} <span className="text-[14px] font-medium text-slate-500">{unit}</span></td>
                      <td className={deskTdCls + " whitespace-nowrap text-right font-semibold text-slate-900"}>{fmtBRL(total)}</td>
                    </tr>
                  );
                })}
              </DeskTable>
            )}
          </DeskCard>

          {order.notes ? (
            <DeskCard title="Observações do pedido">
              <div className="whitespace-pre-wrap rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-900">{order.notes}</div>
            </DeskCard>
          ) : null}
        </div>

        <DeskCard title="Dados do pedido">
          <div className="space-y-3 text-[15px]">
            {([
              ["Loja", order.stores?.name || "-"],
              ["Razão social", order.stores?.legal_name || "-"],
              ["Criado", fmtDT(order.created_at)],
              ["Aprovado", fmtDT(order.approved_at)],
              ["Entrega", deliveryModeLabel(order.delivery_mode)],
              ["Frete", fmtBRL(order.freight_fee)],
              ["Pagamento", `${order.is_paid ? "Pago" : "Pendente"} · ${paymentLabel(order.payment_method)}`],
            ] as const).map(([l, val]) => (
              <div key={l} className="flex justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
                <span className="text-slate-500">{l}</span>
                <b className="text-right text-slate-900">{val}</b>
              </div>
            ))}
          </div>
        </DeskCard>
      </div>
    </div>
    </>
  );
}