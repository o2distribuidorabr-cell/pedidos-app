import type { SupabaseClient } from "@supabase/supabase-js";
import { installmentDue, isMissingTable, loadInstallments, round2, type Installment } from "@/lib/installments";

/** Servidor: cobrança e baixa de parcelas. */

export type Gateway = "ASAAS" | "SANTANDER";
export type ChargeLink = { orderId: string; installmentId: string | null };

/** Impede gerar cobrança do valor cheio de um pedido que está parcelado. */
export async function assertNoInstallments(db: SupabaseClient, orderId: string) {
  if (!orderId) return;
  const plans = await loadInstallments(db, [orderId]);
  if (plans.has(orderId)) {
    throw new Error("Este pedido está parcelado. Recarregue a página e pague pela parcela.");
  }
}

/** Parcela em aberto + valor de hoje, calculado no servidor. */
export async function getPayableInstallment(db: SupabaseClient, installmentId: string) {
  const { data, error } = await db
    .from("order_installments")
    .select("id,order_id,number,amount,due_date,is_paid,paid_at,paid_amount,payment_method")
    .eq("id", installmentId)
    .maybeSingle();
  if (error) throw new Error(`Erro ao buscar parcela: ${error.message}`);
  if (!data) throw new Error("Parcela não encontrada. Recarregue a página.");

  const row = data as Installment;
  const parcel: Installment = { ...row, amount: Number(row.amount) };
  if (parcel.is_paid) throw new Error("Esta parcela já está paga.");

  const { data: order, error: oErr } = await db
    .from("orders")
    .select("id,store_id,is_paid")
    .eq("id", parcel.order_id)
    .maybeSingle();
  if (oErr || !order) throw new Error(oErr?.message || "Pedido não encontrado.");
  if (order.is_paid) throw new Error("Este pedido já está pago.");

  const { data: fs, error: fErr } = await db
    .from("finance_settings")
    .select("apply_late_charges,late_fee_percent,daily_interest_percent")
    .eq("id", 1)
    .maybeSingle();
  if (fErr) throw new Error(`Erro ao buscar configurações: ${fErr.message}`);

  const due = installmentDue(parcel, {
    aplicar: !!fs?.apply_late_charges,
    multaPct: (Number(fs?.late_fee_percent) || 0) / 100,
    jurosDiaPct: (Number(fs?.daily_interest_percent) || 0) / 100,
  });

  return { parcel, storeId: String(order.store_id), amount: due.total };
}

/** Última cobrança da parcela (para reaproveitar um QR ainda ativo). */
export async function lastChargeId(db: SupabaseClient, gateway: Gateway, installmentId: string) {
  const { data } = await db
    .from("order_installment_charges")
    .select("payment_id")
    .eq("gateway", gateway)
    .eq("installment_id", installmentId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.payment_id ? String(data.payment_id) : null;
}

export async function saveCharge(
  db: SupabaseClient,
  c: { gateway: Gateway; paymentId: string; installmentId: string; orderId: string; amount: number }
) {
  const { error } = await db.from("order_installment_charges").upsert(
    {
      gateway: c.gateway,
      payment_id: c.paymentId,
      installment_id: c.installmentId,
      order_id: c.orderId,
      amount: round2(c.amount),
    },
    { onConflict: "gateway,payment_id" }
  );
  if (error) throw new Error(`Cobrança criada, mas não foi ligada à parcela: ${error.message}`);
}

/** A cobrança é de uma parcela? null = não é (segue o fluxo normal do pedido). */
export async function findInstallmentCharge(
  db: SupabaseClient,
  gateway: Gateway,
  paymentId: string
): Promise<ChargeLink | null> {
  const { data, error } = await db
    .from("order_installment_charges")
    .select("order_id,installment_id")
    .eq("gateway", gateway)
    .eq("payment_id", paymentId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    // Na dúvida, não deixa baixar o pedido inteiro por engano.
    throw new Error(`Erro ao verificar parcela: ${error.message}`);
  }
  return data ? { orderId: String(data.order_id), installmentId: data.installment_id ?? null } : null;
}

/** Baixa a parcela paga pelo banco. Idempotente. */
export async function settleCharge(
  db: SupabaseClient,
  p: { gateway: Gateway; paymentId: string; link: ChargeLink; amount: number | null; paidAt: string | null }
): Promise<boolean> {
  if (!p.link.installmentId) {
    console.error(
      `[parcelas] pagamento ${p.gateway} ${p.paymentId} do pedido ${p.link.orderId} sem parcela correspondente: baixar manualmente`
    );
    return false;
  }

  const { data, error } = await db.rpc("settle_order_installment", {
    p_installment_id: p.link.installmentId,
    p_paid: true,
    p_paid_at: p.paidAt,
    p_amount: p.amount,
    p_method: "PIX",
  });
  if (error) throw new Error(`Falha ao baixar parcela: ${error.message}`);

  await db
    .from("order_installment_charges")
    .update({ settled_at: new Date().toISOString() })
    .eq("gateway", p.gateway)
    .eq("payment_id", p.paymentId);
  return data === true;
}
