"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/lib/adminApi";
import type { ConcItem, ConcResult } from "@/lib/asaasConciliacao";

function money(n: number | null | undefined) {
  return (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function ymdBR(v: string | null | undefined) {
  if (!v) return "—";
  const [y, m, d] = v.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
function ymdSP(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

// ---------------------------------------------------------------------------
// Saldos (Asaas e Santander)

export function useAsaasSaldo() {
  return useSaldo("/api/adm/asaas/saldo");
}
export function useSantanderSaldo() {
  return useSaldo("/api/adm/santander/saldo");
}

function useSaldo(path: string) {
  const [saldo, setSaldo] = useState<number | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErro("");
    const r = await adminApi<{ balance: number; at: string }>(path);
    if (r.ok) {
      setSaldo(r.data.balance);
      setAt(r.data.at);
    } else setErro(r.message);
    setLoading(false);
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { saldo, at, erro, loading, reload: load };
}

const BANK_STYLE = {
  asaas: { label: "Saldo na conta Asaas", box: "bg-indigo-50 text-indigo-600", value: "text-indigo-700" },
  santander: { label: "Saldo na conta Santander", box: "bg-red-50 text-red-600", value: "text-red-700" },
};

export function SaldoAsaasCard(props: { s: ReturnType<typeof useAsaasSaldo>; onConciliar: () => void; compact?: boolean }) {
  return <SaldoCard bank="asaas" {...props} />;
}
export function SaldoSantanderCard(props: { s: ReturnType<typeof useSantanderSaldo>; compact?: boolean }) {
  return <SaldoCard bank="santander" {...props} />;
}

function SaldoCard({ bank, s, onConciliar, compact }: { bank: keyof typeof BANK_STYLE; s: ReturnType<typeof useSaldo>; onConciliar?: () => void; compact?: boolean }) {
  const st = BANK_STYLE[bank];
  const hora = s.at ? new Date(s.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className={["flex items-center gap-3 rounded-2xl border border-slate-100 bg-white shadow-[0_4px_18px_rgba(15,23,42,0.06)]", compact ? "px-4 py-3" : "px-5 py-4"].join(" ")}>
      <div className={["grid h-11 w-11 shrink-0 place-items-center rounded-2xl", st.box].join(" ")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6"><path d="M3 10l9-6 9 6" /><path d="M5 10v8M9 10v8M15 10v8M19 10v8" /><path d="M3 20h18" /></svg>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-slate-600">{st.label}</div>
        {s.erro ? (
          <div className="line-clamp-2 text-[12px] leading-snug text-red-600" title={s.erro}>Indisponível: {s.erro}</div>
        ) : (
          <div className="flex items-baseline gap-2">
            <span className={["text-[22px] font-extrabold leading-tight tracking-[-0.02em]", st.value].join(" ")}>{s.saldo == null ? "…" : money(s.saldo)}</span>
            {hora ? <span className="text-[12px] text-slate-400">às {hora}</span> : null}
          </div>
        )}
      </div>
      <button type="button" onClick={s.reload} disabled={s.loading} title="Atualizar saldo"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={["h-5 w-5", s.loading ? "animate-spin" : ""].join(" ")}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
      </button>
      {onConciliar ? (
        <button type="button" onClick={onConciliar}
          className="h-10 shrink-0 rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold text-white hover:bg-indigo-700">
          {compact ? "Conferir" : "Conferir com o Asaas"}
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conciliação

type Section = {
  key: keyof Pick<ConcResult, "pagoAsaasAbertoPortal" | "estornadoAsaasPagoPortal" | "portalPagoAsaasNaoConfirma" | "pagoAsaasSemPedido" | "baixasManuais">;
  title: string;
  help: string;
  tone: "red" | "amber" | "slate";
};

const SECTIONS: Section[] = [
  { key: "pagoAsaasAbertoPortal", title: "Pago no Asaas, mas em aberto no portal", help: "O cliente pagou e o portal não deu baixa. Use “Dar baixa” para corrigir.", tone: "red" },
  { key: "estornadoAsaasPagoPortal", title: "Estornado no Asaas, mas pago no portal", help: "O dinheiro voltou para o cliente (estorno ou contestação). Verifique o pedido.", tone: "red" },
  { key: "portalPagoAsaasNaoConfirma", title: "Pago no portal pelo Asaas, mas o Asaas não confirma", help: "A cobrança no Asaas não está como paga. Confira no painel do Asaas.", tone: "amber" },
  { key: "pagoAsaasSemPedido", title: "Recebido no Asaas sem pedido no portal", help: "Cobranças avulsas ou criadas fora do portal. Só para conferência.", tone: "slate" },
  { key: "baixasManuais", title: "Baixas manuais no período", help: "Pedidos marcados como pagos à mão (sem pagamento de integração). Confira se o dinheiro entrou.", tone: "slate" },
];

const TONE = {
  red: { box: "border-red-200 bg-red-50", title: "text-red-700", count: "bg-red-600 text-white" },
  amber: { box: "border-amber-200 bg-amber-50", title: "text-amber-800", count: "bg-amber-500 text-white" },
  slate: { box: "border-slate-200 bg-slate-50", title: "text-slate-800", count: "bg-slate-600 text-white" },
};

const STATUS_PT: Record<string, string> = {
  RECEIVED: "Recebido",
  CONFIRMED: "Confirmado",
  RECEIVED_IN_CASH: "Recebido em dinheiro",
  PENDING: "Pendente",
  OVERDUE: "Vencido",
  REFUNDED: "Estornado",
  REFUND_REQUESTED: "Estorno solicitado",
  REFUND_IN_PROGRESS: "Estorno em andamento",
  CHARGEBACK_REQUESTED: "Contestação",
  CHARGEBACK_DISPUTE: "Em disputa",
  AWAITING_CHARGEBACK_REVERSAL: "Aguardando reversão",
  NAO_ENCONTRADA: "Não encontrada no Asaas",
};

function ItemRow({ it, sectionKey, busy, onBaixa }: { it: ConcItem; sectionKey: Section["key"]; busy: boolean; onBaixa: (it: ConcItem) => void }) {
  const status = it.asaasStatus ? STATUS_PT[it.asaasStatus.toUpperCase()] ?? it.asaasStatus : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/70 bg-white px-4 py-3 first:border-t-0">
      <div className="min-w-[160px] flex-1">
        <div className="flex items-center gap-2">
          {it.orderId ? (
            <a href={`/adm/pedidos/${it.orderId}`} target="_blank" rel="noreferrer" className="font-mono text-[14px] font-bold text-cyan-700 hover:underline">#{it.code}</a>
          ) : (
            <span className="text-[14px] font-semibold text-slate-500">Sem pedido</span>
          )}
          {it.installmentNumber ? <span className="rounded-full bg-slate-100 px-2 text-[12px] text-slate-600">parcela {it.installmentNumber}</span> : null}
        </div>
        <div className="truncate text-[13px] text-slate-600">{it.store ?? it.description ?? "—"}</div>
      </div>
      {it.paymentId ? (
        <div className="text-[13px] text-slate-600">
          <div>Asaas: <b className="text-slate-800">{status ?? "—"}</b>{it.asaasValue != null ? ` · ${money(it.asaasValue)}` : ""}</div>
          <div className="text-slate-500">{it.asaasDate ? `pago em ${ymdBR(it.asaasDate)} · ` : ""}{it.paymentId}</div>
        </div>
      ) : null}
      {it.orderId ? (
        <div className="text-[13px] text-slate-600">
          Portal: <b className={it.portalPaid ? "text-emerald-700" : "text-red-600"}>{it.portalPaid ? `pago ${ymdBR(it.portalPaidAt)}` : "em aberto"}</b>
          {it.paymentMethod ? ` · ${it.paymentMethod}` : ""}
        </div>
      ) : null}
      {sectionKey === "pagoAsaasAbertoPortal" && it.paymentId ? (
        <button type="button" disabled={busy} onClick={() => onBaixa(it)}
          className="h-9 rounded-xl bg-emerald-600 px-4 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
          {busy ? "Dando baixa…" : "Dar baixa"}
        </button>
      ) : null}
    </div>
  );
}

export function ConciliacaoAsaasModal({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged?: () => void }) {
  const [from, setFrom] = useState(() => ymdSP(-30));
  const [to, setTo] = useState(() => ymdSP(0));
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [res, setRes] = useState<ConcResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const conferir = useCallback(async () => {
    setLoading(true);
    setErro("");
    setAviso("");
    const r = await adminApi<{ result: ConcResult }>(`/api/adm/asaas/conciliacao?from=${from}&to=${to}`);
    if (r.ok) setRes(r.data.result);
    else {
      setRes(null);
      setErro(r.message);
    }
    setLoading(false);
  }, [from, to]);

  useEffect(() => {
    if (open && !res && !loading) conferir();
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function darBaixa(it: ConcItem) {
    if (!it.paymentId) return;
    const quem = `#${it.code}${it.installmentNumber ? ` (parcela ${it.installmentNumber})` : ""} – ${it.store ?? ""}`;
    if (!window.confirm(`Dar baixa no pedido ${quem}?\n\nO portal vai confirmar de novo com o Asaas antes de marcar como pago (${money(it.asaasValue)}, pago em ${ymdBR(it.asaasDate)}).`)) return;
    setBusyId(it.paymentId);
    setAviso("");
    const r = await adminApi<{ message: string }>("/api/adm/asaas/conciliacao", { method: "POST", body: { paymentId: it.paymentId } });
    setBusyId(null);
    if (!r.ok) {
      setErro(r.message);
      return;
    }
    setAviso(`${quem}: ${r.data.message}`);
    onChanged?.();
    await conferir();
  }

  if (!open) return null;

  const problemas = res ? res.pagoAsaasAbertoPortal.length + res.estornadoAsaasPagoPortal.length + res.portalPagoAsaasNaoConfirma.length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 md:items-center md:p-6" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:max-w-4xl md:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        {/* topo */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <div className="text-[20px] font-bold text-slate-900">Conferência com o Asaas</div>
            <div className="text-[13px] text-slate-500">Compara as cobranças pagas no Asaas com os pedidos pagos no portal, pela data do pagamento.</div>
          </div>
          <button type="button" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" title="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {/* período */}
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 px-5 py-3" onSubmit={(e) => { e.preventDefault(); conferir(); }}>
          <label className="text-[13px] text-slate-600">Pagos de
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 block h-10 rounded-xl border border-slate-200 px-3 text-[14px] text-slate-900" />
          </label>
          <label className="text-[13px] text-slate-600">até
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1 block h-10 rounded-xl border border-slate-200 px-3 text-[14px] text-slate-900" />
          </label>
          <button type="submit" disabled={loading} className="h-10 rounded-xl bg-indigo-600 px-5 text-[14px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
            {loading ? "Conferindo…" : "Conferir"}
          </button>
          <span className="text-[12px] text-slate-400">Até 120 dias por vez.</span>
        </form>

        {/* resultado */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {erro ? <div className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">{erro}</div> : null}
          {aviso ? <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[14px] text-emerald-800">{aviso}</div> : null}
          {loading && !res ? <div className="py-10 text-center text-[15px] text-slate-500">Consultando o Asaas…</div> : null}

          {res ? (
            <>
              <div className={["mb-4 rounded-2xl border px-4 py-3", problemas ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"].join(" ")}>
                <div className={["text-[16px] font-bold", problemas ? "text-red-700" : "text-emerald-700"].join(" ")}>
                  {problemas ? `${problemas} ${problemas === 1 ? "divergência encontrada" : "divergências encontradas"}` : "Tudo certo: o que foi pago no Asaas está pago no portal"}
                </div>
                <div className="text-[13px] text-slate-600">
                  {ymdBR(res.from)} a {ymdBR(res.to)} · {res.asaasPaidCount} {res.asaasPaidCount === 1 ? "cobrança paga" : "cobranças pagas"} no Asaas ({money(res.asaasPaidTotal)}) · {res.okCount} conferidas e batendo
                </div>
                {res.individualLookupsSkipped ? (
                  <div className="mt-1 text-[12px] text-amber-700">{res.individualLookupsSkipped} cobranças antigas não foram consultadas uma a uma. Diminua o período para conferir todas.</div>
                ) : null}
              </div>

              <div className="space-y-3">
                {SECTIONS.map((s) => {
                  const list = res[s.key];
                  if (!list.length) return null;
                  const t = TONE[s.tone];
                  return (
                    <div key={s.key} className={["overflow-hidden rounded-2xl border", t.box].join(" ")}>
                      <div className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={["grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[12px] font-bold", t.count].join(" ")}>{list.length}</span>
                          <span className={["text-[15px] font-bold", t.title].join(" ")}>{s.title}</span>
                        </div>
                        <div className="mt-0.5 text-[13px] text-slate-600">{s.help}</div>
                      </div>
                      <div>
                        {list.map((it, i) => (
                          <ItemRow key={`${it.paymentId ?? ""}-${it.orderId ?? ""}-${i}`} it={it} sectionKey={s.key} busy={busyId === it.paymentId} onBaixa={darBaixa} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
