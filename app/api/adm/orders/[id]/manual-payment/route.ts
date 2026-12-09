import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser, loginPasswordMatches } from "@/lib/adminAuth";
import { loadInstallments } from "@/lib/installments";
import { findProviderPayment, providerLockMessage } from "@/lib/providerPayment";
import { insertPaidAudit } from "@/lib/paidAudit";

export const runtime = "nodejs";

/**
 * Baixa manual de pagamento (marcar pago / marcar como não pago) protegida por senha.
 *
 * A senha pedida é a do próprio login do admin que está logado: o servidor
 * confere e-mail + senha no Supabase Auth. Não existe senha extra para criar
 * e o log mostra quem fez a baixa.
 *
 * Só quem está logado como admin pode chamar (Bearer = access token do Supabase).
 * Os pagamentos automáticos (webhook/conciliação Santander, cartão) NÃO passam
 * por aqui e continuam funcionando sem senha.
 */

type Body = {
  password?: string;
  is_paid?: boolean;
  paid_at?: string | null;
  payment_method?: string | null;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ ok: false, message: "Pedido inválido." }, { status: 400 });
    }

    const admin = await getAdminUser(request);
    if (!admin) {
      return NextResponse.json({ ok: false, message: "Acesso negado." }, { status: 403 });
    }

    const body = (await request.json()) as Body;

    // Pago por provedor (webhook/conciliação): não deixa desfazer nem mudar a data.
    const { data: current } = await supabaseAdmin.from("orders").select("is_paid,paid_at").eq("id", id).maybeSingle();
    if (current?.is_paid) {
      const via = await findProviderPayment(supabaseAdmin, id);
      if (via) {
        // Registra a tentativa (quem, IP), mesmo sem mudar nada.
        await insertPaidAudit(supabaseAdmin, request, {
          order_id: id,
          source: "portal-bloqueado",
          actor: admin.email,
          old_is_paid: true,
          new_is_paid: typeof body.is_paid === "boolean" ? body.is_paid : null,
          old_paid_at: current.paid_at ?? null,
          new_paid_at: body.paid_at ?? null,
        }, "manual-payment");
        return NextResponse.json({ ok: false, message: providerLockMessage(via) }, { status: 409 });
      }
    }

    if (typeof body.password !== "string" || !body.password || !(await loginPasswordMatches(admin.email, body.password))) {
      await sleep(800); // freia tentativa em sequência
      return NextResponse.json({ ok: false, message: "Senha incorreta." }, { status: 401 });
    }

    if (typeof body.is_paid !== "boolean") {
      return NextResponse.json({ ok: false, message: "Dados inválidos." }, { status: 400 });
    }

    // Pedido parcelado: a baixa é por parcela, senão pedido e parcelas ficam diferentes.
    // Só deixa desfazer se o pedido foi pago inteiro por fora (ainda há parcela aberta).
    const plan = (await loadInstallments(supabaseAdmin, [id])).get(id) ?? [];
    if (plan.length && (body.is_paid || plan.every((p) => p.is_paid))) {
      return NextResponse.json(
        { ok: false, message: "Este pedido está parcelado. Use a área de Parcelas, na tela do pedido." },
        { status: 409 }
      );
    }

    const patch: Record<string, unknown> = { is_paid: body.is_paid };

    if (body.is_paid) {
      const paidAt = body.paid_at ? new Date(body.paid_at) : new Date();
      if (Number.isNaN(paidAt.getTime())) {
        return NextResponse.json({ ok: false, message: "Data de pagamento inválida." }, { status: 400 });
      }
      patch.paid_at = paidAt.toISOString();
      if (typeof body.payment_method === "string" && body.payment_method.trim() && body.payment_method.length <= 30) {
        patch.payment_method = body.payment_method.trim();
      }
    } else {
      patch.paid_at = null;
    }

    const { data: before } = await supabaseAdmin
      .from("orders")
      .select("is_paid,paid_at")
      .eq("id", id)
      .maybeSingle();

    const { data, error } = await supabaseAdmin
      .from("orders")
      .update(patch)
      .eq("id", id)
      .select("id,is_paid,paid_at,payment_method")
      .single();

    if (error) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
    }

    // Histórico de quem confirmou com a senha (com IP). Best-effort: a baixa continua valendo.
    await insertPaidAudit(supabaseAdmin, request, {
      order_id: id,
      source: "portal-senha",
      actor: admin.email,
      old_is_paid: before?.is_paid ?? null,
      new_is_paid: data.is_paid,
      old_paid_at: before?.paid_at ?? null,
      new_paid_at: data.paid_at,
    }, "manual-payment");

    console.log(`[manual-payment] pedido ${id} -> is_paid=${body.is_paid} por ${admin.email}`);
    return NextResponse.json({ ok: true, order: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao registrar baixa manual.";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
