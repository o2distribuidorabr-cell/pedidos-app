import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/adminAuth";
import { getAsaasBalance } from "@/lib/asaasApi";

export const runtime = "nodejs";

/** Saldo da conta no Asaas (só admin). */
export async function GET(request: Request) {
  try {
    const admin = await getAdminUser(request);
    if (!admin) return NextResponse.json({ ok: false, message: "Acesso negado." }, { status: 403 });

    const balance = await getAsaasBalance();
    return NextResponse.json({ ok: true, balance, at: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao consultar o saldo.";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
