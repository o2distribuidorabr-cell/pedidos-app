import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ASAAS_PAID,
  ASAAS_REVERSED,
  getAsaasPayment,
  listAsaasPaymentsByPaymentDate,
  type AsaasPayment,
} from "@/lib/asaasApi";
import { findInstallmentCharge, settleCharge, type ChargeLink } from "@/lib/installmentPayments";
import { isMissingTable } from "@/lib/installments";
import { insertPaidAudit } from "@/lib/paidAudit";
import type { AdminUser } from "@/lib/adminAuth";

/**
 * Conciliação Asaas x portal, num período de datas de pagamento:
 *  - pago no Asaas e aberto no portal (dá para corrigir com um clique);
 *  - estornado no Asaas e pago no portal;
 *  - pago no portal "pelo Asaas", mas o Asaas não confirma;
 *  - pago no Asaas sem pedido no portal (cobrança avulsa);
 *  - baixas manuais no período (sem pagamento de integração), para conferir.
 */

const PORTAL_PAID_STATUSES = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "APPROVED", "CONCLUIDA", "PAID"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARCEL_REF = /^parcela:([0-9a-f-]{36}):([0-9a-f-]{36})$/i;
const IN_CHUNK = 100;
const MAX_INDIVIDUAL_LOOKUPS = 40;

export type ConcOrder = {
  id: string;
  store_name: string | null;
  is_paid: boolean | null;
  paid_at: string | null;
  paid_amount: number | null;
  payment_method: string | null;
  credit_applied: number | null;
  mp_status: string | null;
};

export type ConcItem = {
  orderId: string | null;
  code: string | null;
  store: string | null;
  paymentId: string | null;
  asaasStatus: string | null;
  asaasValue: number | null;
  asaasDate: string | null;
  billingType: string | null;
  installmentNumber: number | null;
  portalPaid: boolean | null;
  portalPaidAt: string | null;
  paymentMethod: string | null;
  description: string | null;
};

export type ConcResult = {
  from: string;
  to: string;
  asaasPaidCount: number;
  asaasPaidTotal: number;
  okCount: number;
  pagoAsaasAbertoPortal: ConcItem[];
  estornadoAsaasPagoPortal: ConcItem[];
  portalPagoAsaasNaoConfirma: ConcItem[];
  pagoAsaasSemPedido: ConcItem[];
  baixasManuais: ConcItem[];
  individualLookupsSkipped: number;
};

export type ConcInput = {
  from: string;
  to: string;
  /** Cobranças do Asaas pagas no período + as consultadas uma a uma. */
  asaas: AsaasPayment[];
  /** payment_id -> parcela (order_installment_charges). */
  chargeByPayment: Map<string, ChargeLink>;
  /** payment_id -> pedido, pelos registros ASAAS de order_payments. */
  orderByPayment: Map<string, string>;
  orders: Map<string, ConcOrder>;
  installments: Map<string, { is_paid: boolean; number: number; order_id: string }>;
  /** Pedidos pagos no portal dentro do período. */
  portalPaidIds: string[];
  /** order_id -> pagamentos registrados (qualquer provedor). */
  paymentsByOrder: Map<string, { gateway: string; payment_id: string; status: string | null }[]>;
  /** Pedidos que têm parcelas. */
  ordersWithInstallments: Set<string>;
  individualLookupsSkipped?: number;
};

const upper = (v: unknown) => String(v ?? "").toUpperCase();
const shortCode = (id: string | null) => (id ? id.slice(0, 6).toUpperCase() : null);

/** Liga uma cobrança do Asaas a pedido/parcela do portal. */
export function linkAsaasPayment(p: AsaasPayment, input: Pick<ConcInput, "chargeByPayment" | "orderByPayment" | "orders">): ChargeLink | null {
  const charge = input.chargeByPayment.get(p.id);
  if (charge) return charge;
  const ref = String(p.externalReference ?? "").trim();
  const parcel = PARCEL_REF.exec(ref);
  if (parcel) return { orderId: parcel[2], installmentId: parcel[1] };
  const byLog = input.orderByPayment.get(p.id);
  if (byLog) return { orderId: byLog, installmentId: null };
  if (UUID.test(ref) && input.orders.has(ref)) return { orderId: ref, installmentId: null };
  return null;
}

function item(order: ConcOrder | undefined, orderId: string | null, p: AsaasPayment | null, extra?: Partial<ConcItem>): ConcItem {
  return {
    orderId,
    code: shortCode(orderId),
    store: order?.store_name ?? null,
    paymentId: p?.id ?? null,
    asaasStatus: p?.status ?? null,
    asaasValue: p?.value == null ? null : Number(p.value),
    asaasDate: p?.paymentDate ?? p?.clientPaymentDate ?? null,
    billingType: p?.billingType ?? null,
    installmentNumber: null,
    portalPaid: order ? !!order.is_paid : null,
    portalPaidAt: order?.paid_at ?? null,
    paymentMethod: order?.payment_method ?? null,
    description: p?.description ?? null,
    ...extra,
  };
}

/** Compara Asaas e portal. Função pura: não lê nada de fora. */
export function classifyConciliacao(input: ConcInput): ConcResult {
  const res: ConcResult = {
    from: input.from,
    to: input.to,
    asaasPaidCount: 0,
    asaasPaidTotal: 0,
    okCount: 0,
    pagoAsaasAbertoPortal: [],
    estornadoAsaasPagoPortal: [],
    portalPagoAsaasNaoConfirma: [],
    pagoAsaasSemPedido: [],
    baixasManuais: [],
    individualLookupsSkipped: input.individualLookupsSkipped ?? 0,
  };

  const asaasById = new Map<string, AsaasPayment>();
  for (const p of input.asaas) if (p?.id && !p.deleted) asaasById.set(p.id, p);

  const reported = new Set<string>(); // pedidos já listados num problema

  // 1) Lado Asaas: cada cobrança paga ou estornada no período
  for (const p of asaasById.values()) {
    const status = upper(p.status);
    const inPeriod = !!p.paymentDate && p.paymentDate >= input.from && p.paymentDate <= input.to;
    if (!inPeriod) continue;

    const paid = ASAAS_PAID.includes(status);
    const reversed = ASAAS_REVERSED.includes(status);
    if (!paid && !reversed) continue;

    if (paid) {
      res.asaasPaidCount++;
      res.asaasPaidTotal += Number(p.value) || 0;
    }

    const link = linkAsaasPayment(p, input);
    const order = link ? input.orders.get(link.orderId) : undefined;

    if (!link || !order) {
      if (paid) res.pagoAsaasSemPedido.push(item(undefined, link?.orderId ?? null, p));
      continue;
    }

    const parcel = link.installmentId ? input.installments.get(link.installmentId) : undefined;
    const portalPaid = parcel ? parcel.is_paid : !!order.is_paid;
    const extra = parcel ? { installmentNumber: parcel.number, portalPaid: parcel.is_paid } : undefined;

    if (paid && !portalPaid) {
      res.pagoAsaasAbertoPortal.push(item(order, link.orderId, p, extra));
      reported.add(link.orderId);
    } else if (reversed && portalPaid) {
      // Só é problema se nenhuma outra cobrança do mesmo pedido/parcela está paga.
      const otherPaid = (input.paymentsByOrder.get(link.orderId) ?? []).some((x) => {
        const other = asaasById.get(x.payment_id);
        return x.payment_id !== p.id && !!other && ASAAS_PAID.includes(upper(other.status));
      });
      if (!otherPaid) {
        res.estornadoAsaasPagoPortal.push(item(order, link.orderId, p, extra));
        reported.add(link.orderId);
      } else res.okCount++;
    } else if (paid) {
      res.okCount++;
    }
  }

  // 2) Lado portal: pedidos pagos no período
  for (const orderId of input.portalPaidIds) {
    if (reported.has(orderId)) continue;
    const order = input.orders.get(orderId);
    if (!order || !order.is_paid) continue;

    const pays = input.paymentsByOrder.get(orderId) ?? [];
    const asaasRows = pays.filter((x) => upper(x.gateway) === "ASAAS" && PORTAL_PAID_STATUSES.includes(upper(x.status)));

    if (asaasRows.length) {
      const states = asaasRows.map((x) => asaasById.get(x.payment_id));
      if (states.some((s) => s && ASAAS_PAID.includes(upper(s.status)))) continue; // confirmado
      const reversed = states.find((s) => s && ASAAS_REVERSED.includes(upper(s.status)));
      if (reversed) {
        res.estornadoAsaasPagoPortal.push(item(order, orderId, reversed));
        continue;
      }
      if (states.every((s) => s === undefined)) continue; // não consultado (limite); não acusa
      const known = states.find((s) => !!s) ?? null;
      res.portalPagoAsaasNaoConfirma.push(item(order, orderId, known));
      continue;
    }

    // Outros provedores confirmados (Santander, Mercado Pago): fora desta conciliação.
    const otherProvider =
      pays.some((x) => PORTAL_PAID_STATUSES.includes(upper(x.status))) || String(order.mp_status ?? "").toLowerCase() === "approved";
    if (otherProvider) continue;

    // Pago só com crédito: não entrou dinheiro, nada a conferir.
    const method = upper(order.payment_method);
    const paidAmount = order.paid_amount == null ? null : Number(order.paid_amount);
    const credit = Number(order.credit_applied ?? 0);
    if (method === "PREPAGO" || (paidAmount != null && credit > 0 && Math.abs(paidAmount - credit) < 0.01)) continue;

    // Valor gravado por webhook antigo (cartão MP antes de 25/11): pago por integração.
    if (paidAmount != null && !input.ordersWithInstallments.has(orderId)) continue;

    res.baixasManuais.push(item(order, orderId, null));
  }

  res.asaasPaidTotal = Math.round(res.asaasPaidTotal * 100) / 100;
  return res;
}

// ---------------------------------------------------------------------------
// Leitura do banco + Asaas

async function inChunks<T>(ids: string[], run: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) out.push(...(await run(ids.slice(i, i + IN_CHUNK))));
  return out;
}

/** Período em datas de São Paulo -> limites em ISO. */
function spRange(from: string, to: string) {
  return { start: `${from}T00:00:00-03:00`, end: `${to}T23:59:59.999-03:00` };
}

type OrderRow = Omit<ConcOrder, "store_name"> & { stores?: { name?: string | null } | { name?: string | null }[] | null };

async function loadOrders(db: SupabaseClient, ids: string[]) {
  const map = new Map<string, ConcOrder>();
  const rows = await inChunks(ids, async (chunk) => {
    const { data, error } = await db
      .from("orders")
      .select("id,is_paid,paid_at,paid_amount,payment_method,credit_applied,mp_status,stores(name)")
      .in("id", chunk);
    if (error) throw new Error(`Erro ao ler pedidos: ${error.message}`);
    return (data ?? []) as OrderRow[];
  });
  for (const r of rows) {
    const s = Array.isArray(r.stores) ? r.stores[0] : r.stores;
    map.set(r.id, {
      id: r.id,
      store_name: s?.name ?? null,
      is_paid: r.is_paid,
      paid_at: r.paid_at,
      paid_amount: r.paid_amount == null ? null : Number(r.paid_amount),
      payment_method: r.payment_method,
      credit_applied: r.credit_applied == null ? null : Number(r.credit_applied),
      mp_status: r.mp_status,
    });
  }
  return map;
}

export async function runConciliacao(db: SupabaseClient, from: string, to: string): Promise<ConcResult> {
  const asaas = await listAsaasPaymentsByPaymentDate(from, to);
  const asaasIds = asaas.map((p) => p.id);

  // Pedidos pagos no portal dentro do período
  const { start, end } = spRange(from, to);
  const portalPaid: string[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await db
      .from("orders")
      .select("id")
      .eq("is_paid", true)
      .gte("paid_at", start)
      .lte("paid_at", end)
      .order("id")
      .range(off, off + 999);
    if (error) throw new Error(`Erro ao ler pedidos pagos: ${error.message}`);
    portalPaid.push(...(data ?? []).map((r: { id: string }) => r.id));
    if (!data || data.length < 1000) break;
  }

  // Ligações cobrança -> parcela
  const chargeByPayment = new Map<string, ChargeLink>();
  const charges = await inChunks(asaasIds, async (chunk) => {
    const { data, error } = await db
      .from("order_installment_charges")
      .select("payment_id,order_id,installment_id")
      .eq("gateway", "ASAAS")
      .in("payment_id", chunk);
    if (error) {
      if (isMissingTable(error)) return [];
      throw new Error(`Erro ao ler cobranças de parcelas: ${error.message}`);
    }
    return (data ?? []) as { payment_id: string; order_id: string; installment_id: string | null }[];
  });
  for (const c of charges) chargeByPayment.set(c.payment_id, { orderId: c.order_id, installmentId: c.installment_id });

  // Registros de pagamento (pelas cobranças do Asaas e pelos pedidos pagos no período)
  type PayRow = { order_id: string; gateway: string; payment_id: string; status: string | null };
  const byPayment = await inChunks(asaasIds, async (chunk) => {
    const { data, error } = await db.from("order_payments").select("order_id,gateway,payment_id,status").eq("gateway", "ASAAS").in("payment_id", chunk);
    if (error) throw new Error(`Erro ao ler pagamentos: ${error.message}`);
    return (data ?? []) as PayRow[];
  });
  const orderByPayment = new Map<string, string>();
  for (const r of byPayment) if (r.order_id) orderByPayment.set(r.payment_id, r.order_id);

  const byOrder = await inChunks(portalPaid, async (chunk) => {
    const { data, error } = await db.from("order_payments").select("order_id,gateway,payment_id,status").in("order_id", chunk);
    if (error) throw new Error(`Erro ao ler pagamentos: ${error.message}`);
    return (data ?? []) as PayRow[];
  });
  const paymentsByOrder = new Map<string, { gateway: string; payment_id: string; status: string | null }[]>();
  for (const r of [...byOrder, ...byPayment]) {
    const list = paymentsByOrder.get(r.order_id) ?? [];
    if (!list.some((x) => x.payment_id === r.payment_id && x.gateway === r.gateway)) list.push(r);
    paymentsByOrder.set(r.order_id, list);
  }

  // Pedidos envolvidos
  const orderIds = new Set<string>(portalPaid);
  for (const p of asaas) {
    const ref = String(p.externalReference ?? "").trim();
    const parcel = PARCEL_REF.exec(ref);
    if (parcel) orderIds.add(parcel[2]);
    else if (UUID.test(ref)) orderIds.add(ref);
  }
  for (const c of chargeByPayment.values()) orderIds.add(c.orderId);
  for (const id of orderByPayment.values()) orderIds.add(id);
  const orders = await loadOrders(db, [...orderIds]);

  // Parcelas
  const installments = new Map<string, { is_paid: boolean; number: number; order_id: string }>();
  const ordersWithInstallments = new Set<string>();
  const instRows = await inChunks([...orderIds], async (chunk) => {
    const { data, error } = await db.from("order_installments").select("id,order_id,number,is_paid").in("order_id", chunk);
    if (error) {
      if (isMissingTable(error)) return [];
      throw new Error(`Erro ao ler parcelas: ${error.message}`);
    }
    return (data ?? []) as { id: string; order_id: string; number: number; is_paid: boolean }[];
  });
  for (const r of instRows) {
    installments.set(r.id, { is_paid: !!r.is_paid, number: r.number, order_id: r.order_id });
    ordersWithInstallments.add(r.order_id);
  }

  // Pedidos pagos no portal "pelo Asaas" cuja cobrança não veio na lista do período:
  // consulta uma a uma (pode ter sido paga em outra data, estornada ou apagada).
  const listed = new Set(asaasIds);
  const toLookup: string[] = [];
  for (const id of portalPaid) {
    const rows = (paymentsByOrder.get(id) ?? []).filter((x) => upper(x.gateway) === "ASAAS" && PORTAL_PAID_STATUSES.includes(upper(x.status)));
    if (rows.length && !rows.some((x) => listed.has(x.payment_id))) toLookup.push(...rows.map((x) => x.payment_id));
  }
  const extra: AsaasPayment[] = [];
  const unique = [...new Set(toLookup)];
  for (const pid of unique.slice(0, MAX_INDIVIDUAL_LOOKUPS)) {
    try {
      extra.push(await getAsaasPayment(pid));
    } catch {
      extra.push({ id: pid, status: "NAO_ENCONTRADA" });
    }
  }

  return classifyConciliacao({
    from,
    to,
    asaas: [...asaas, ...extra],
    chargeByPayment,
    orderByPayment,
    orders,
    installments,
    portalPaidIds: portalPaid,
    paymentsByOrder,
    ordersWithInstallments,
    individualLookupsSkipped: Math.max(unique.length - MAX_INDIVIDUAL_LOOKUPS, 0),
  });
}

// ---------------------------------------------------------------------------
// Correção: dar baixa num pagamento que o Asaas confirma

export async function darBaixaPeloAsaas(db: SupabaseClient, paymentId: string, admin: AdminUser, request: Request) {
  const p = await getAsaasPayment(paymentId);
  if (p.deleted || !ASAAS_PAID.includes(upper(p.status))) {
    return { ok: false as const, message: `O Asaas não confirma este pagamento (situação: ${p.status ?? "desconhecida"}).` };
  }

  const paidAt = `${p.paymentDate ?? p.clientPaymentDate ?? new Date().toISOString().slice(0, 10)}T12:00:00`;
  const amount = p.value == null ? null : Number(p.value);
  const ref = String(p.externalReference ?? "").trim();

  let link: ChargeLink | null = await findInstallmentCharge(db, "ASAAS", p.id);
  const parcelRef = PARCEL_REF.exec(ref);
  if (!link && parcelRef) link = { orderId: parcelRef[2], installmentId: parcelRef[1] };
  if (!link) {
    const { data: log } = await db.from("order_payments").select("order_id").eq("gateway", "ASAAS").eq("payment_id", p.id).maybeSingle();
    if (log?.order_id) link = { orderId: String(log.order_id), installmentId: null };
  }
  if (!link && UUID.test(ref)) link = { orderId: ref, installmentId: null };
  if (!link) return { ok: false as const, message: "Não achei o pedido desta cobrança no portal." };

  const { data: order, error: oErr } = await db.from("orders").select("id,store_id,is_paid,paid_at").eq("id", link.orderId).maybeSingle();
  if (oErr) throw new Error(oErr.message);
  if (!order) return { ok: false as const, message: "Pedido desta cobrança não existe mais no portal." };

  // Registro do pagamento, igual ao webhook
  await db.from("order_payments").upsert(
    {
      order_id: order.id,
      store_id: order.store_id,
      gateway: "ASAAS",
      payment_id: p.id,
      status: p.status,
      amount,
      invoice_url: p.invoiceUrl ?? null,
      external_reference: ref || null,
      raw_response: { event: "CONCILIACAO_PORTAL", payment: p },
    },
    { onConflict: "gateway,payment_id" }
  );

  if (link.installmentId) {
    await settleCharge(db, { gateway: "ASAAS", paymentId: p.id, link, amount, paidAt });
  } else if (!order.is_paid) {
    const { error } = await db
      .from("orders")
      .update({
        is_paid: true,
        paid_at: paidAt,
        paid_amount: amount,
        payment_method: upper(p.billingType) === "CREDIT_CARD" ? "CARTAO" : "PIX",
      })
      .eq("id", order.id);
    if (error) throw new Error(error.message);
  } else {
    return { ok: true as const, message: "O pedido já estava pago." };
  }

  const { data: after } = await db.from("orders").select("is_paid,paid_at").eq("id", order.id).maybeSingle();
  await insertPaidAudit(
    db,
    request,
    {
      order_id: order.id,
      source: "conciliacao-asaas",
      actor: `${admin.email} (Asaas ${p.id})`,
      old_is_paid: order.is_paid,
      new_is_paid: after?.is_paid ?? null,
      old_paid_at: order.paid_at,
      new_paid_at: after?.paid_at ?? null,
    },
    "conciliacao-asaas"
  );

  return { ok: true as const, message: link.installmentId ? "Parcela baixada." : "Pedido marcado como pago." };
}
