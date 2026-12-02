import type { SupabaseClient } from "@supabase/supabase-js";

/** Parcelas de um pedido (tabela order_installments). Serve navegador e servidor. */
export type Installment = {
  id: string;
  order_id: string;
  number: number;
  amount: number;
  due_date: string;
  is_paid: boolean;
  paid_at: string | null;
  paid_amount: number | null;
  payment_method: string | null;
};

export type ChargeRules = { aplicar: boolean; multaPct: number; jurosDiaPct: number };

export function round2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Hoje (YYYY-MM-DD) no fuso de São Paulo. */
export function todaySP() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** true quando a tabela ainda não existe (add_order_installments.sql não rodou). */
export function isMissingTable(error: { code?: string } | null | undefined) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/** "1.234,56", "1234,56" ou "1234.56" vira número (NaN se inválido). */
export function parseBRL(text: string) {
  let s = String(text ?? "").replace(/[R$\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}

/** Carrega as parcelas dos pedidos, agrupadas por pedido. Lança erro se falhar. */
export async function loadInstallments(
  client: SupabaseClient,
  orderIds: string[]
): Promise<Map<string, Installment[]>> {
  const map = new Map<string, Installment[]>();
  const ids = Array.from(new Set(orderIds.filter(Boolean)));
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));

  const results = await Promise.all(
    chunks.map((chunk) =>
      client
        .from("order_installments")
        .select("id,order_id,number,amount,due_date,is_paid,paid_at,paid_amount,payment_method")
        .in("order_id", chunk)
        .order("number", { ascending: true })
    )
  );

  for (const { data, error } of results) {
    if (error) {
      if (isMissingTable(error)) return new Map();
      throw new Error(`Erro ao carregar parcelas: ${error.message}`);
    }
    for (const raw of (data ?? []) as Installment[]) {
      const row: Installment = {
        ...raw,
        amount: Number(raw.amount) || 0,
        paid_amount: raw.paid_amount == null ? null : Number(raw.paid_amount),
      };
      const list = map.get(row.order_id);
      if (list) list.push(row);
      else map.set(row.order_id, [row]);
    }
  }
  return map;
}

/** Quanto custa hoje uma parcela em aberto (multa e juros só se ELA estiver vencida). */
export function installmentDue(p: Pick<Installment, "amount" | "due_date">, rules: ChargeRules, today = todaySP()) {
  const overdue = p.due_date < today;
  const days = overdue
    ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${p.due_date}T12:00:00Z`)) / 86400000)
    : 0;
  const multa = rules.aplicar && overdue ? round2(p.amount * rules.multaPct) : 0;
  const juros = rules.aplicar && overdue ? round2(p.amount * rules.jurosDiaPct * days) : 0;
  return { overdue, days, multa, juros, total: round2(p.amount + multa + juros) };
}

/** Resumo do parcelamento: saldo, encargos e o que já entrou. */
export function summarizePlan(list: Installment[], rules: ChargeRules, today = todaySP()) {
  const open = list.filter((p) => !p.is_paid);
  const dues = open.map((p) => installmentDue(p, rules, today));
  const sum = (ns: number[]) => round2(ns.reduce((a, n) => a + n, 0));
  return {
    base: sum(open.map((p) => p.amount)),
    multa: sum(dues.map((d) => d.multa)),
    juros: sum(dues.map((d) => d.juros)),
    total: sum(dues.map((d) => d.total)),
    overdueBase: sum(open.filter((_, i) => dues[i].overdue).map((p) => p.amount)),
    overdueTotal: sum(dues.filter((d) => d.overdue).map((d) => d.total)),
    paid: sum(list.filter((p) => p.is_paid).map((p) => p.paid_amount ?? p.amount)),
  };
}
