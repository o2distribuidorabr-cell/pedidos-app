import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser, loginPasswordMatches } from "@/lib/adminAuth";
import { isMissingTable, loadInstallments, round2, todaySP } from "@/lib/installments";
import { findProviderPaymentForInstallment, providerLockMessage } from "@/lib/providerPayment";

export const runtime = "nodejs";

/**
 * Parcelamento de um pedido (valores livres). Só admin, com a senha de login.
 *   save   { items: [{ amount, due_date }] }  cria ou refaz as parcelas em aberto
 *   cancel                                     desfaz (se nenhuma foi paga)
 *   pay    { installmentId, paid_at?, payment_method? }
 *   unpay  { installmentId }
 */

type Body = {
  password?: string;
  action?: "save" | "cancel" | "pay" | "unpay";
  items?: { amount?: unknown; due_date?: unknown }[];
  installmentId?: string;
  paid_at?: string | null;
  payment_method?: string | null;
};

const METHODS = ["PIX", "CARTAO", "BOLETO"];

function fail(message: string, status = 400) {
  return NextResponse.json({ ok: false, message }, { status });
}

function isYMD(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Valor do pedido: itens + frete - crédito (mesma conta da tela do pedido). */
async function orderTotal(order: { id: string; delivery_mode: string | null; freight_fee: number | null; credit_applied: number | null }) {
  const { data, error } = await supabaseAdmin.from("order_items").select("qty,unit_cost").eq("order_id", order.id);
  if (error) throw new Error(error.message);
  const items = (data ?? []).reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.unit_cost) || 0), 0);
  const freight = order.delivery_mode === "FRETE" ? Number(order.freight_fee) || 0 : 0;
  return round2(Math.max(items + freight - (Number(order.credit_applied) || 0), 0));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const admin = await getAdminUser(request);
    if (!admin) return fail("Acesso negado.", 403);

    const body = (await request.json()) as Body;
    if (typeof body.password !== "string" || !body.password || !(await loginPasswordMatches(admin.email, body.password))) {
      await new Promise((r) => setTimeout(r, 800)); // freia tentativa em sequência
      return fail("Senha incorreta.", 401);
    }

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .select("id,status,is_paid,paid_at,delivery_mode,freight_fee,credit_applied")
      .eq("id", id)
      .maybeSingle();
    if (oErr) return fail(oErr.message, 500);
    if (!order) return fail("Pedido não encontrado.", 404);

    const { error: tErr } = await supabaseAdmin.from("order_installments").select("id").limit(1);
    if (isMissingTable(tErr)) {
      return fail("Falta rodar o arquivo add_order_installments.sql no Supabase.", 503);
    }

    const plan = (await loadInstallments(supabaseAdmin, [id])).get(id) ?? [];

    if (body.action === "save") {
      if (!["submitted", "approved"].includes(String(order.status))) {
        return fail("Só dá para parcelar pedido enviado ou aprovado.");
      }
      const items: { amount: number; due_date: string }[] = [];
      for (const raw of Array.isArray(body.items) ? body.items : []) {
        const amount = round2(Number(raw?.amount));
        if (!(amount > 0)) return fail("Toda parcela precisa ter valor maior que zero.");
        if (!isYMD(raw?.due_date) || raw.due_date < todaySP()) return fail("Toda parcela precisa vencer hoje ou depois.");
        items.push({ amount, due_date: raw.due_date });
      }
      const paidCount = plan.filter((p) => p.is_paid).length;
      if (!items.length || items.length > 60) return fail("Informe de 1 a 60 parcelas.");
      if (items.length + paidCount < 2) return fail("Um parcelamento precisa de pelo menos 2 parcelas.");

      const paidBase = plan.filter((p) => p.is_paid).reduce((a, p) => a + p.amount, 0);
      const missing = round2((await orderTotal(order)) - paidBase);
      const sum = round2(items.reduce((a, p) => a + p.amount, 0));
      if (sum < missing) return fail(`A soma das parcelas é menor que o saldo do pedido (R$ ${missing.toFixed(2).replace(".", ",")}).`);
      if (sum > missing * 1.5) return fail("A soma das parcelas passou muito do saldo do pedido. Confira os valores.");

      const { error } = await supabaseAdmin.rpc("set_order_installments", { p_order_id: id, p_items: items });
      if (error) return fail(error.message, 409);
    } else if (body.action === "cancel") {
      if (!plan.length) return fail("Este pedido não está parcelado.");
      const { error } = await supabaseAdmin.rpc("set_order_installments", { p_order_id: id, p_items: [] });
      if (error) return fail(error.message, 409);
    } else if (body.action === "pay" || body.action === "unpay") {
      const parcel = plan.find((p) => p.id === body.installmentId);
      if (!parcel) return fail("Parcela não encontrada. Recarregue a página.", 404);
      const paying = body.action === "pay";
      if (paying && order.is_paid) return fail("Este pedido já está pago.", 409);
      if (!paying && parcel.is_paid) {
        const via = await findProviderPaymentForInstallment(supabaseAdmin, parcel.id);
        if (via) return fail(providerLockMessage(via), 409);
      }

      const paidAt = paying ? (body.paid_at ? new Date(body.paid_at) : new Date()) : null;
      if (paidAt && Number.isNaN(paidAt.getTime())) return fail("Data de pagamento inválida.");
      const method = METHODS.includes(String(body.payment_method)) ? body.payment_method : "PIX";

      const { error } = await supabaseAdmin.rpc("settle_order_installment", {
        p_installment_id: parcel.id,
        p_paid: paying,
        p_paid_at: paidAt?.toISOString() ?? null,
        p_amount: null,
        p_method: paying ? method : null,
      });
      if (error) return fail(error.message, 500);
    } else {
      return fail("Ação inválida.");
    }

    const { data: after, error: aErr } = await supabaseAdmin
      .from("orders")
      .select("id,is_paid,paid_at,payment_method,due_date")
      .eq("id", id)
      .single();
    if (aErr) return fail(aErr.message, 500);

    if ((order.is_paid ?? false) !== (after.is_paid ?? false)) {
      const { error } = await supabaseAdmin.from("order_paid_audit").insert({
        order_id: id,
        source: "portal-parcela",
        actor: admin.email,
        old_is_paid: order.is_paid,
        new_is_paid: after.is_paid,
        old_paid_at: order.paid_at,
        new_paid_at: after.paid_at,
      });
      if (error) console.warn("[parcelas] histórico não gravado:", error.message);
    }

    console.log(`[parcelas] pedido ${id}: ${body.action} por ${admin.email}`);
    const installments = (await loadInstallments(supabaseAdmin, [id])).get(id) ?? [];
    return NextResponse.json({ ok: true, order: after, installments });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erro ao salvar parcelas.", 500);
  }
}
