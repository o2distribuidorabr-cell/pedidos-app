"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Badge } from "@/app/components/ui";
import ManualPaymentModal from "@/app/components/ManualPaymentModal";
import { loadInstallments, parseBRL, round2, todaySP, type Installment } from "@/lib/installments";

export type InstallmentOrder = {
  is_paid: boolean | null;
  paid_at: string | null;
  payment_method: string | null;
  due_date: string | null;
};

type Props = {
  orderId: string;
  orderStatus: string;
  orderPaid: boolean;
  /** itens + frete - crédito */
  orderTotal: number;
  paymentMethod: string | null;
  disabled?: boolean;
  onChanged: (order: InstallmentOrder) => void;
};

type Draft = { amount: string; due_date: string };
type Action =
  | { action: "save"; items: { amount: number; due_date: string }[] }
  | { action: "cancel" }
  | { action: "pay"; installmentId: string; payment_method: string; paid_at: string | null }
  | { action: "unpay"; installmentId: string };

const inputCls =
  "h-11 w-full rounded-[18px] border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-slate-300";
const btnCls =
  "inline-flex h-11 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const primaryCls =
  "inline-flex h-11 items-center justify-center rounded-[18px] bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50";

function money(n: number) {
  return (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function dateBR(ymd: string) {
  return ymd.split("-").reverse().join("/");
}
function toText(n: number) {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function InstallmentsCard({ orderId, orderStatus, orderPaid, orderTotal, paymentMethod, disabled, onChanged }: Props) {
  const [list, setList] = useState<Installment[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [payDate, setPayDate] = useState(todaySP());

  useEffect(() => {
    let alive = true;
    loadInstallments(supabase, [orderId])
      .then((m) => alive && setList(m.get(orderId) ?? []))
      .catch((e) => alive && setError(String(e?.message ?? e)));
    return () => {
      alive = false;
    };
  }, [orderId]);

  const open = list.filter((p) => !p.is_paid);
  const paid = list.filter((p) => p.is_paid);
  const missing = round2(Math.max(orderTotal - paid.reduce((a, p) => a + p.amount, 0), 0));
  const openSum = round2(open.reduce((a, p) => a + p.amount, 0));

  const values = (draft ?? []).map((d) => parseBRL(d.amount));
  const draftSum = round2(values.reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0));
  const diff = round2(missing - draftSum);
  const today = todaySP();
  const draftError = !draft
    ? ""
    : values.some((v) => !(v > 0))
      ? "Preencha o valor de todas as parcelas."
      : draft.some((d) => !d.due_date || d.due_date < today)
        ? "Preencha o vencimento de todas as parcelas (hoje ou depois)."
        : draft.length + paid.length < 2
          ? "Um parcelamento precisa de pelo menos 2 parcelas."
          : diff > 0
            ? `Ainda faltam ${money(diff)} para fechar o saldo.`
            : "";

  function startEdit() {
    setError("");
    setDraft(
      open.length
        ? open.map((p) => ({ amount: toText(p.amount), due_date: p.due_date }))
        : [
            { amount: "", due_date: "" },
            { amount: "", due_date: "" },
          ]
    );
  }

  function setRow(i: number, patch: Partial<Draft>) {
    setDraft((d) => d && d.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  }

  function fillRest(i: number) {
    const others = round2(values.reduce((a, v, j) => a + (j !== i && Number.isFinite(v) ? v : 0), 0));
    const rest = round2(missing - others);
    if (rest > 0) setRow(i, { amount: toText(rest) });
  }

  function ask(a: Action) {
    setModalError("");
    setPending(a);
  }

  async function confirm(password: string) {
    if (!pending) return;
    setBusy(true);
    setModalError("");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sessão expirada. Entre novamente.");
      const res = await fetch(`/api/adm/orders/${orderId}/installments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ password, ...pending }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.message || "Não foi possível salvar.");
      setList(json.installments);
      setDraft(null);
      setPending(null);
      onChanged(json.order);
    } catch (e) {
      setModalError(e instanceof Error ? e.message : "Falha de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const canEdit = !orderPaid && missing > 0 && ["submitted", "approved"].includes(orderStatus);
  if (!list.length && !canEdit && !error) return null;

  const texts: Record<Action["action"], { title: string; description: string }> = {
    save: { title: "Salvar parcelamento", description: "As parcelas em aberto deste pedido ficarão como você preencheu." },
    cancel: { title: "Cancelar parcelamento", description: "O pedido volta a ter um valor só, com o vencimento de antes." },
    pay: { title: "Dar baixa na parcela", description: `Só esta parcela será marcada como paga, com data de ${payDate ? dateBR(payDate) : "hoje"}.` },
    unpay: { title: "Desfazer baixa da parcela", description: "Esta parcela voltará a ficar em aberto." },
  };

  return (
    <div className="no-print rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-[30px] sm:p-5 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-slate-900">Parcelas</div>
          <div className="mt-1 text-sm text-slate-600">
            {list.length
              ? `${paid.length} de ${list.length} pagas. Em aberto: ${money(openSum)}`
              : `Divida o saldo de ${money(missing)} em parcelas com o valor que quiser.`}
          </div>
        </div>
        {canEdit && !draft ? (
          <div className="flex flex-wrap gap-2">
            {list.length && !paid.length ? (
              <button type="button" className={btnCls} disabled={disabled} onClick={() => ask({ action: "cancel" })}>
                Cancelar parcelamento
              </button>
            ) : null}
            <button type="button" className={primaryCls} disabled={disabled} onClick={startEdit}>
              {list.length ? "Alterar parcelas" : "Parcelar"}
            </button>
          </div>
        ) : null}
      </div>

      {error ? <div className="mt-3 text-sm font-medium text-red-600">{error}</div> : null}

      {!orderPaid && list.length && !draft && Math.abs(openSum - missing) >= 0.01 ? (
        <div className="mt-3 rounded-[18px] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Saldo do pedido: <b>{money(missing)}</b>. Soma das parcelas em aberto: <b>{money(openSum)}</b>.
        </div>
      ) : null}

      {list.length && !draft ? (
        <>
          {!orderPaid && open.length ? (
            <label className="mt-4 block max-w-[220px] text-xs font-semibold uppercase tracking-wide text-slate-500">
              Data da baixa
              <input type="date" className={`${inputCls} mt-1`} value={payDate} max={today} onChange={(e) => setPayDate(e.target.value)} />
            </label>
          ) : null}
          <div className="mt-4 space-y-2">
            {list.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-slate-50 p-3">
                <div className="text-sm">
                  <b>Parcela {p.number}</b>: {money(p.amount)}
                  <div className="text-xs text-slate-500">
                    Vence {dateBR(p.due_date)}
                    {p.is_paid && p.paid_at
                      ? ` • Paga em ${new Date(p.paid_at).toLocaleDateString("pt-BR")} (${money(p.paid_amount ?? p.amount)}, ${p.payment_method ?? "PIX"})`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={p.is_paid ? "green" : orderPaid ? "neutral" : p.due_date < today ? "red" : "yellow"}>
                    {p.is_paid ? "Paga" : orderPaid ? "Pedido quitado" : p.due_date < today ? "Vencida" : "A vencer"}
                  </Badge>
                  {p.is_paid ? (
                    <button type="button" className={btnCls} disabled={disabled} onClick={() => ask({ action: "unpay", installmentId: p.id })}>
                      Desfazer
                    </button>
                  ) : !orderPaid ? (
                    <button
                      type="button"
                      className={primaryCls}
                      disabled={disabled}
                      onClick={() =>
                        ask({
                          action: "pay",
                          installmentId: p.id,
                          payment_method: paymentMethod ?? "PIX",
                          paid_at: payDate ? `${payDate}T12:00:00-03:00` : null,
                        })
                      }
                    >
                      Marcar paga
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {draft ? (
        <div className="mt-4 space-y-3">
          {draft.map((row, i) => (
            <div key={i} className="grid gap-2 rounded-[18px] border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[90px_1fr_1fr_auto] sm:items-center">
              <div className="text-sm font-semibold text-slate-700">Parcela {paid.length + i + 1}</div>
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="Valor (ex.: 5.000,00)"
                  aria-label={`Valor da parcela ${paid.length + i + 1}`}
                  value={row.amount}
                  onChange={(e) => setRow(i, { amount: e.target.value })}
                />
                <button type="button" className={btnCls} onClick={() => fillRest(i)} title="Preenche com o que falta">
                  Restante
                </button>
              </div>
              <input
                type="date"
                className={inputCls}
                min={today}
                aria-label={`Vencimento da parcela ${paid.length + i + 1}`}
                value={row.due_date}
                onChange={(e) => setRow(i, { due_date: e.target.value })}
              />
              <button type="button" className={btnCls} disabled={draft.length === 1} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>
                Remover
              </button>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" className={btnCls} disabled={draft.length >= 60} onClick={() => setDraft([...draft, { amount: "", due_date: "" }])}>
              + Adicionar parcela
            </button>
            <div className="text-sm text-slate-700">
              Saldo: <b>{money(missing)}</b> • Soma: <b>{money(draftSum)}</b>
            </div>
          </div>

          {draftError ? <div className="text-sm font-medium text-amber-700">{draftError}</div> : null}
          {!draftError && diff < 0 ? (
            <div className="text-sm font-medium text-amber-700">
              A soma passa do saldo em {money(-diff)}. Esse valor será cobrado a mais, como acréscimo.
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button type="button" className={btnCls} onClick={() => setDraft(null)}>
              Voltar
            </button>
            <button
              type="button"
              className={primaryCls}
              disabled={disabled || !!draftError}
              onClick={() => ask({ action: "save", items: draft.map((d, i) => ({ amount: values[i], due_date: d.due_date })) })}
            >
              Salvar parcelas
            </button>
          </div>
        </div>
      ) : null}

      <ManualPaymentModal
        open={pending !== null}
        markingPaid={pending?.action === "pay"}
        title={pending ? texts[pending.action].title : undefined}
        description={pending ? `${texts[pending.action].description} Digite a sua senha de login para confirmar.` : undefined}
        busy={busy}
        error={modalError}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
