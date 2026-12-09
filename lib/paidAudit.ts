import type { SupabaseClient } from "@supabase/supabase-js";

/** IP e navegador de quem chamou a rota (Netlify manda o IP real do cliente). */
export function requestOrigin(request: Request) {
  const h = request.headers;
  const forwarded = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ip = h.get("x-nf-client-connection-ip") || forwarded || h.get("x-real-ip") || null;
  const userAgent = (h.get("user-agent") ?? "").slice(0, 300) || null;
  return { ip, user_agent: userAgent };
}

type AuditRow = {
  order_id: string;
  source: string;
  actor: string | null;
  old_is_paid: boolean | null;
  new_is_paid: boolean | null;
  old_paid_at: string | null;
  new_paid_at: string | null;
};

/**
 * Grava no histórico order_paid_audit, com IP e navegador. Best-effort: se as
 * colunas ip/user_agent ainda não existirem (SQL não rodado), grava sem elas;
 * se a tabela não existir, só avisa no log.
 */
export async function insertPaidAudit(db: SupabaseClient, request: Request, row: AuditRow, logTag: string) {
  const { error } = await db.from("order_paid_audit").insert({ ...row, ...requestOrigin(request) });
  if (!error) return;

  const { error: retryError } = await db.from("order_paid_audit").insert(row);
  if (retryError) console.warn(`[${logTag}] histórico não gravado:`, retryError.message);
  else console.warn(`[${logTag}] histórico gravado sem IP:`, error.message);
}
