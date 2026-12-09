import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/adminAuth";
import { getSantanderSaldo } from "@/lib/santanderSaldo";

export const runtime = "nodejs";

/** Saldo das contas Santander (só admin). */
export async function GET(request: Request) {
  try {
    const admin = await getAdminUser(request);
    if (!admin) return NextResponse.json({ ok: false, message: "Acesso negado." }, { status: 403 });

    const r = await getSantanderSaldo();
    return NextResponse.json({ ok: true, balance: r.total, contas: r.contas, at: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao consultar o saldo.";
    console.warn("[santander-saldo]", message);
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
