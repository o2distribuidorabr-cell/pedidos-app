import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser } from "@/lib/adminAuth";
import { darBaixaPeloAsaas, runConciliacao } from "@/lib/asaasConciliacao";

export const runtime = "nodejs";

/**
 * Conciliação Asaas x portal (só admin).
 *   GET  ?from=YYYY-MM-DD&to=YYYY-MM-DD  -> relatório do período (datas de pagamento)
 *   POST { paymentId }                   -> dá baixa num pagamento que o Asaas confirma
 */

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 120;

export async function GET(request: Request) {
  try {
    const admin = await getAdminUser(request);
    if (!admin) return NextResponse.json({ ok: false, message: "Acesso negado." }, { status: 403 });

    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    if (!YMD.test(from) || !YMD.test(to) || from > to) {
      return NextResponse.json({ ok: false, message: "Período inválido." }, { status: 400 });
    }
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
    if (days > MAX_DAYS) {
      return NextResponse.json({ ok: false, message: `Escolha um período de até ${MAX_DAYS} dias.` }, { status: 400 });
    }

    const result = await runConciliacao(supabaseAdmin, from, to);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro na conciliação.";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await getAdminUser(request);
    if (!admin) return NextResponse.json({ ok: false, message: "Acesso negado." }, { status: 403 });

    const body = (await request.json().catch(() => ({}))) as { paymentId?: string };
    const paymentId = String(body.paymentId ?? "").trim();
    if (!/^pay_[A-Za-z0-9_]+$/.test(paymentId)) {
      return NextResponse.json({ ok: false, message: "Cobrança inválida." }, { status: 400 });
    }

    const result = await darBaixaPeloAsaas(supabaseAdmin, paymentId, admin, request);
    console.log(`[conciliacao-asaas] ${paymentId} por ${admin.email}: ${result.message}`);
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao dar baixa.";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
