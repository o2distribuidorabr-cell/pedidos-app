/** Servidor: chamadas de leitura à API do Asaas (conciliação e saldo). */

export type AsaasPayment = {
  id: string;
  customer?: string | null;
  value?: number | null;
  netValue?: number | null;
  billingType?: string | null;
  status?: string | null;
  dueDate?: string | null;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  description?: string | null;
  externalReference?: string | null;
  invoiceUrl?: string | null;
  deleted?: boolean | null;
};

/** Pago e com o dinheiro na conta (ou confirmado no cartão). */
export const ASAAS_PAID = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
/** Estornado ou em disputa: o dinheiro voltou (ou pode voltar) para o cliente. */
export const ASAAS_REVERSED = [
  "REFUNDED",
  "REFUND_REQUESTED",
  "REFUND_IN_PROGRESS",
  "CHARGEBACK_REQUESTED",
  "CHARGEBACK_DISPUTE",
  "AWAITING_CHARGEBACK_REVERSAL",
];

function baseUrl() {
  const env = (process.env.ASAAS_ENV || "sandbox").toLowerCase();
  return env === "production" ? "https://api.asaas.com" : "https://sandbox.asaas.com/api";
}

async function asaasGet(path: string) {
  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) throw new Error("ASAAS_API_KEY não configurado no servidor.");

  const resp = await fetch(`${baseUrl()}${path}`, {
    method: "GET",
    headers: {
      accept: "application/json",
      access_token: apiKey,
      "User-Agent": process.env.ASAAS_USER_AGENT || "o2-pedidos",
    },
    cache: "no-store",
  });

  const text = await resp.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!resp.ok) {
    const detail = data?.errors?.[0]?.description || text.slice(0, 200);
    throw new Error(`Asaas respondeu ${resp.status}: ${detail}`);
  }
  return data;
}

/** Cobranças com data de pagamento entre from e to (YYYY-MM-DD), todas as páginas. */
export async function listAsaasPaymentsByPaymentDate(from: string, to: string, maxPages = 30): Promise<AsaasPayment[]> {
  const out: AsaasPayment[] = [];
  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({
      "paymentDate[ge]": from,
      "paymentDate[le]": to,
      limit: "100",
      offset: String(page * 100),
    });
    const data = await asaasGet(`/v3/payments?${qs.toString()}`);
    out.push(...((data?.data ?? []) as AsaasPayment[]));
    if (!data?.hasMore) return out;
  }
  throw new Error("Período grande demais para conferir de uma vez. Diminua o intervalo de datas.");
}

export async function getAsaasPayment(id: string): Promise<AsaasPayment> {
  return (await asaasGet(`/v3/payments/${encodeURIComponent(id)}`)) as AsaasPayment;
}

export async function getAsaasBalance(): Promise<number> {
  const data = await asaasGet("/v3/finance/balance");
  const n = Number(data?.balance);
  if (!Number.isFinite(n)) throw new Error("Asaas não retornou o saldo.");
  return n;
}
