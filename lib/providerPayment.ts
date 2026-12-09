import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Pagamento confirmado por um provedor (Asaas, Santander, Mercado Pago, cartão)
 * — a confirmação chega sozinha por webhook/conciliação. Pedido (ou parcela)
 * pago assim não pode ser marcado como "não pago" nem ter a data do pagamento
 * trocada à mão.
 *
 * Status gravados em order_payments quando o pagamento foi confirmado:
 *   Asaas: RECEIVED / CONFIRMED / RECEIVED_IN_CASH
 *   Mercado Pago (cartão): APPROVED
 *   Santander (Pix): CONCLUIDA
 * O Pix do Mercado Pago grava direto no pedido: orders.mp_status = "approved".
 */
export const PROVIDER_PAID_STATUSES = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "APPROVED", "CONCLUIDA"];

const STATUS_FILTER = [...PROVIDER_PAID_STATUSES, ...PROVIDER_PAID_STATUSES.map((s) => s.toLowerCase())];

export function providerLabel(gateway: string | null | undefined): string {
  const g = String(gateway ?? "").toUpperCase();
  if (g === "SANTANDER") return "Santander";
  if (g === "ASAAS") return "Asaas";
  if (g === "MP" || g === "MERCADOPAGO" || g === "MERCADO_PAGO") return "Mercado Pago";
  return g ? g.charAt(0) + g.slice(1).toLowerCase() : "provedor";
}

/** Nome do provedor que confirmou o pagamento do pedido, ou null se não houve. */
export async function findProviderPayment(db: SupabaseClient, orderId: string): Promise<string | null> {
  if (!orderId) return null;

  const { data: pays } = await db
    .from("order_payments")
    .select("gateway,status")
    .eq("order_id", orderId)
    .in("status", STATUS_FILTER)
    .limit(1);
  if (pays && pays.length > 0) return providerLabel((pays[0] as { gateway: string | null }).gateway);

  const { data: o, error } = await db
    .from("orders")
    .select("mp_status,paid_amount,payment_method,credit_applied")
    .eq("id", orderId)
    .maybeSingle();
  if (error || !o) return null;
  const row = o as { mp_status?: string | null; paid_amount?: number | string | null; payment_method?: string | null; credit_applied?: number | string | null };

  // Pix do Mercado Pago (webhook grava no próprio pedido)
  if (String(row.mp_status ?? "").toLowerCase() === "approved") return "Mercado Pago";

  // Pagamentos antigos sem linha em order_payments (cartão do Mercado Pago antes
  // de 25/11, alguns Pix): o webhook grava paid_amount e a baixa manual não.
  // Fora dessa regra: pedido pago só com crédito (paid_amount = crédito) e
  // pedido parcelado (a soma das parcelas também vai para paid_amount; a trava
  // dele é por parcela).
  if (row.paid_amount == null) return null;
  const method = String(row.payment_method ?? "").toUpperCase();
  const paid = Number(row.paid_amount);
  const credit = Number(row.credit_applied ?? 0);
  if (method === "PREPAGO" || (credit > 0 && Math.abs(paid - credit) < 0.01)) return null;

  const { data: parcels, error: parcelsError } = await db
    .from("order_installments")
    .select("id")
    .eq("order_id", orderId)
    .limit(1);
  if (!parcelsError && parcels && parcels.length > 0) return null;

  return method === "CARTAO" ? "provedor do cartão" : "provedor do Pix";
}

/** Igual, para uma parcela: só conta cobrança desta parcela que o provedor confirmou. */
export async function findProviderPaymentForInstallment(db: SupabaseClient, installmentId: string): Promise<string | null> {
  if (!installmentId) return null;
  const { data: charges, error } = await db
    .from("order_installment_charges")
    .select("gateway,payment_id")
    .eq("installment_id", installmentId);
  if (error || !charges || charges.length === 0) return null;

  const ids = charges.map((c) => String((c as { payment_id: string }).payment_id));
  const { data: pays } = await db
    .from("order_payments")
    .select("gateway,status")
    .in("payment_id", ids)
    .in("status", STATUS_FILTER)
    .limit(1);
  if (pays && pays.length > 0) return providerLabel((pays[0] as { gateway: string | null }).gateway);
  return null;
}

export function providerLockMessage(via: string) {
  return `Este pagamento foi confirmado automaticamente pelo ${via}. Não é possível marcar como não pago nem alterar a data do pagamento.`;
}
