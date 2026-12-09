/**
 * Servidor: saldo das contas Santander pela API "Saldo e Extrato"
 * (Portal do Desenvolvedor > Saldo e extrato, documentação de 19/11/2026).
 *
 *  - token:   POST https://trust-open.api.santander.com.br/auth/oauth/v2/token (mTLS)
 *  - contas:  GET  /bank_account_information/v2/banks/{bank_id}/accounts?_limit&_offset
 *  - saldo:   GET  /bank_account_information/v2/banks/{bank_id}/balances/{agencia.conta}
 *  - headers: Authorization: Bearer <token>, X-Application-Key: <client_id>
 *
 * Usa o mesmo certificado do PIX. As credenciais podem ser as do PIX ou, se a
 * aplicação de saldo for outra no portal, SANTANDER_SALDO_CLIENT_ID/SECRET.
 * A conta pode ser fixada com SANTANDER_SALDO_CONTA ("AAAA.CCCCCCCCCCCC").
 */

import https from "https";
import axios from "axios";
import { buildHttpsAgent } from "@/lib/santanderPix";

const OPEN_BASE = "https://trust-open.api.santander.com.br";
const SANTANDER_CNPJ = "90400888000142";

export type SantanderSaldoConta = {
  conta: string; // "AAAA.CCCCCCCCCCCC"
  disponivel: number;
  bloqueado: number;
  aplicacaoAutomatica: number;
};

function creds() {
  const id = String(process.env.SANTANDER_SALDO_CLIENT_ID || process.env.SANTANDER_CLIENT_ID || "").trim();
  const secret = String(process.env.SANTANDER_SALDO_CLIENT_SECRET || process.env.SANTANDER_CLIENT_SECRET || "").trim();
  if (!id || !secret) throw new Error("Credenciais do Santander não configuradas no servidor.");
  return { id, secret };
}

function num(v: unknown) {
  const n = Number(String(v ?? "0").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function brief(data: unknown) {
  const raw = typeof data === "string" ? data : JSON.stringify(data ?? "");
  return raw.slice(0, 200);
}

/** Mensagem clara para o que normalmente dá errado na primeira vez. */
function explain(step: string, status: number, data: unknown) {
  if (/invalid_client/i.test(brief(data))) {
    return `As credenciais atuais do Santander não têm acesso ao saldo. Habilite a API "Saldo e Extrato" na aplicação do Portal do Desenvolvedor do Santander (ou cadastre as credenciais da aplicação de saldo no servidor).`;
  }
  if (status === 401 || status === 403) {
    return `O Santander recusou o acesso ao saldo (${step}, HTTP ${status}). A API "Saldo e Extrato" precisa estar habilitada na aplicação do Portal do Desenvolvedor e com o consentimento aprovado no Internet Banking PJ.`;
  }
  return `Santander respondeu HTTP ${status} em ${step}: ${brief(data)}`;
}

async function getOpenToken(agent: https.Agent, id: string, secret: string) {
  const res = await axios.post(
    `${OPEN_BASE}/auth/oauth/v2/token`,
    new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }).toString(),
    {
      httpsAgent: agent,
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      timeout: 20000,
      validateStatus: () => true,
    }
  );
  if (res.status < 200 || res.status >= 300 || !res.data?.access_token) throw new Error(explain("token", res.status, res.data));
  return String(res.data.access_token);
}

function pad(v: unknown, size: number) {
  return String(v ?? "").replace(/\D/g, "").padStart(size, "0").slice(-size);
}

export async function getSantanderSaldo(): Promise<{ contas: SantanderSaldoConta[]; total: number }> {
  const { id, secret } = creds();
  const agent = await buildHttpsAgent();
  const token = await getOpenToken(agent, id, secret);
  const headers = { Authorization: `Bearer ${token}`, "X-Application-Key": id, Accept: "application/json" };
  const get = (path: string) => axios.get(`${OPEN_BASE}${path}`, { httpsAgent: agent, headers, timeout: 20000, validateStatus: () => true });

  // Contas: a fixada no ambiente ou todas as contas Santander do CNPJ
  let contas: string[] = [];
  const fixa = String(process.env.SANTANDER_SALDO_CONTA || "").trim();
  if (fixa) contas = fixa.split(",").map((c) => c.trim()).filter(Boolean);
  else {
    const res = await get(`/bank_account_information/v2/banks/${SANTANDER_CNPJ}/accounts?_limit=50&_offset=1`);
    if (res.status < 200 || res.status >= 300) throw new Error(explain("lista de contas", res.status, res.data));
    const list = (res.data?._content ?? []) as { branchCode?: string; number?: string }[];
    contas = list.filter((c) => c.branchCode && c.number).map((c) => `${pad(c.branchCode, 4)}.${pad(c.number, 12)}`);
    if (!contas.length) throw new Error("O Santander não retornou nenhuma conta para este CNPJ.");
  }

  const out: SantanderSaldoConta[] = [];
  for (const conta of contas) {
    let res = await get(`/bank_account_information/v2/banks/${SANTANDER_CNPJ}/balances/${encodeURIComponent(conta)}`);
    // A documentação mostra o caminho com "banks/banks"; tenta essa forma se a primeira não existir.
    if (res.status === 404) res = await get(`/bank_account_information/v2/banks/banks/${SANTANDER_CNPJ}/balances/${encodeURIComponent(conta)}`);
    if (res.status < 200 || res.status >= 300) throw new Error(explain(`saldo da conta ${conta.slice(0, 4)}`, res.status, res.data));
    out.push({
      conta,
      disponivel: num(res.data?.availableAmount),
      bloqueado: num(res.data?.blockedAmount),
      aplicacaoAutomatica: num(res.data?.automaticallyInvestedAmount),
    });
  }

  const total = Math.round(out.reduce((s, c) => s + c.disponivel, 0) * 100) / 100;
  return { contas: out, total };
}
