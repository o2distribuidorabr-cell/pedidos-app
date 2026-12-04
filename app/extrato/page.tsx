"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import PortalShell from "@/app/components/PortalShell";
import { Card, Input, StatCard, Table, Badge } from "@/app/components/ui";
import { MIconRefresh, mCardClass } from "@/app/components/mobileUi";
import {
  DeskHeader, DeskRefreshButton, DeskNotice, DeskKpis, DeskCard, DeskTable, DeskEmpty, DeskPill,
  dIcons, deskSelectCls, deskBtnPrimary, deskLink, deskTdCls, deskTrCls,
} from "@/app/components/desk";

type LedgerRow = {
  id: number;
  store_id: string;
  amount: number | null;
  note: string | null;
  created_at: string | null;
};

function money(n: number) {
  return (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtBR(iso: string | null | undefined) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("pt-BR");
  } catch {
    return iso;
  }
}

function toISOStart(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0).toISOString();
}

function toISOEnd(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).toISOString();
}

function PrimaryActionButton({
  children,
  onClick,
  disabled,
  fullWidth,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "inline-flex h-12 items-center justify-center rounded-[18px] px-5 text-sm font-semibold text-white transition",
        "bg-cyan-600 shadow-[0_14px_34px_rgba(8,145,178,0.26)] hover:bg-cyan-700",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function SecondaryActionButton({
  children,
  onClick,
  disabled,
  fullWidth,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "inline-flex h-12 items-center justify-center rounded-[18px] px-5 text-sm font-semibold transition",
        "border border-slate-200 bg-white text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] hover:bg-slate-50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div className="text-sm font-semibold text-slate-900">{title}</div>
        {subtitle ? <div className="mt-1 text-sm text-slate-600">{subtitle}</div> : null}
      </div>
      {right ? <div>{right}</div> : null}
    </div>
  );
}

export default function ExtratoFranqueadoPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  const [storeId, setStoreId] = useState<string | null>(null);
  const [storeName, setStoreName] = useState<string>("-");
  const [balance, setBalance] = useState<number>(0);

  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  const [rows, setRows] = useState<LedgerRow[]>([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setMsg("");

      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) {
        router.push("/login");
        return;
      }

      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select("store_id")
        .eq("id", auth.user.id)
        .maybeSingle();

      if (pErr) {
        setMsg(pErr.message);
        setLoading(false);
        return;
      }

      const sId = (profile?.store_id as string | null) ?? null;
      setStoreId(sId);

      if (!sId) {
        setMsg("Seu usuário não está vinculado a nenhuma loja.");
        setLoading(false);
        return;
      }

      const { data: store } = await supabase
        .from("stores")
        .select("id,name")
        .eq("id", sId)
        .maybeSingle();

      if (store) setStoreName((store as any)?.name ?? "-");

      await Promise.all([loadBalance(sId), loadLedger(sId)]);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadBalance(sId: string) {
    const { data, error } = await supabase
      .from("v_store_credit_balance")
      .select("store_id,balance")
      .eq("store_id", sId)
      .maybeSingle();

    if (error) {
      console.warn("balance:", error.message);
      setBalance(0);
      return;
    }

    setBalance(Number((data as any)?.balance ?? 0) || 0);
  }

  async function loadLedger(sId: string) {
    setMsg("");

    let q = supabase
      .from("store_credit_ledger")
      .select("id,store_id,amount,note,created_at")
      .eq("store_id", sId)
      .order("created_at", { ascending: false });

    if (dateFrom) q = q.gte("created_at", toISOStart(dateFrom));
    if (dateTo) q = q.lte("created_at", toISOEnd(dateTo));

    const { data, error } = await q;

    if (error) {
      setMsg(error.message);
      setRows([]);
      return;
    }

    setRows((data ?? []) as LedgerRow[]);
  }

  async function onReload() {
    if (!storeId) return;
    setLoading(true);
    await Promise.all([loadBalance(storeId), loadLedger(storeId)]);
    setLoading(false);
  }

  const resumo = useMemo(() => {
    const entradas = rows.reduce((a, r) => a + (Number(r.amount) > 0 ? Number(r.amount) : 0), 0);
    const saidas = rows.reduce((a, r) => a + (Number(r.amount) < 0 ? Math.abs(Number(r.amount)) : 0), 0);
    const net = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    return { entradas, saidas, net };
  }, [rows]);

  const headers = ["Data", "Valor", "Tipo", "Observação"];

  const tableRows = rows.map((r) => {
    const amt = Number(r.amount ?? 0) || 0;
    const isCredit = amt >= 0;

    return [
      <div key={`dt-${r.id}`} className="text-sm text-slate-700">
        {fmtBR(r.created_at)}
      </div>,
      <div
        key={`v-${r.id}`}
        className={`text-sm font-semibold ${isCredit ? "text-slate-900" : "text-red-700"}`}
      >
        {isCredit ? money(amt) : `- ${money(Math.abs(amt))}`}
      </div>,
      isCredit ? (
        <Badge key={`t-${r.id}`} tone="green">
          Crédito
        </Badge>
      ) : (
        <Badge key={`t-${r.id}`} tone="red">
          Débito/Ajuste
        </Badge>
      ),
      <div key={`n-${r.id}`} className="text-sm text-slate-700">
        {r.note ?? "-"}
      </div>,
    ];
  });

  if (loading) {
    return (
      <PortalShell title="Extrato de crédito" subtitle="Lançamentos do seu saldo pré-pago">
        <Card>
          <div>Carregando...</div>
        </Card>
      </PortalShell>
    );
  }

  return (
    <PortalShell
      title="Extrato de crédito"
      subtitle={`Loja: ${storeName} · Saldo atual: ${money(balance)}`}
    >
      <>
      {/* ===== Celular (layout de app) ===== */}
      <div className="-mx-4 -my-4 md:hidden">
        <div className="px-4 pt-4">
          {msg ? (
            <div className="mb-4 whitespace-pre-wrap rounded-2xl border border-red-200 bg-red-50 p-4 text-[15px] text-red-700">{msg}</div>
          ) : null}

          <div className="rounded-[22px] bg-gradient-to-br from-cyan-600 to-cyan-800 p-5 text-white shadow-[0_10px_30px_rgba(8,145,178,0.30)]">
            <div className="text-[14px] font-medium text-cyan-100">Saldo de crédito · {storeName}</div>
            <div className="mt-1 text-[32px] font-extrabold leading-tight tracking-[-0.02em]">{money(balance)}</div>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/20 pt-3">
              <div className="min-w-0">
                <div className="text-[12px] text-cyan-100">Entradas</div>
                <div className="truncate text-[16px] font-bold">{money(resumo.entradas)}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[12px] text-cyan-100">Saídas</div>
                <div className="truncate text-[16px] font-bold">- {money(resumo.saidas)}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[12px] text-cyan-100">Líquido</div>
                <div className="truncate text-[16px] font-bold">{money(resumo.net)}</div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-[1fr_1fr_auto] items-end gap-2 pb-4">
            <label className="block min-w-0">
              <span className="mb-1 block text-[13px] text-slate-500">De</span>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                className="h-12 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2 text-[15px] text-slate-900 outline-none focus:border-cyan-500" />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-[13px] text-slate-500">Até</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                className="h-12 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2 text-[15px] text-slate-900 outline-none focus:border-cyan-500" />
            </label>
            <button type="button" onClick={() => storeId && loadLedger(storeId)} disabled={!storeId}
              className="h-12 rounded-xl bg-cyan-600 px-4 font-semibold text-white disabled:opacity-50">
              Filtrar
            </button>
          </div>
        </div>

        <div className="min-h-[50vh] bg-slate-50 px-4 pb-6 pt-4">
          <div className="flex items-center justify-between px-1 pb-3">
            <div className="text-[17px] font-bold text-slate-900">Lançamentos</div>
            <button type="button" onClick={onReload} disabled={!storeId} aria-label="Atualizar"
              className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-cyan-700 disabled:opacity-50">
              <MIconRefresh />
            </button>
          </div>

          {rows.length === 0 ? (
            <div className={mCardClass + " text-center text-[15px] text-slate-500"}>Nenhum lançamento encontrado.</div>
          ) : (
            <div className={mCardClass + " divide-y divide-slate-100 !py-1"}>
              {rows.map((r) => {
                const amt = Number(r.amount ?? 0) || 0;
                const isCredit = amt >= 0;
                return (
                  <div key={r.id} className="flex items-start gap-3 py-3">
                    <div className={["mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-[18px] font-bold", isCredit ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"].join(" ")}>
                      {isCredit ? "+" : "−"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold text-slate-900">{isCredit ? "Crédito" : "Débito/Ajuste"}</div>
                      {r.note ? <div className="break-words text-[14px] text-slate-600">{r.note}</div> : null}
                      <div className="text-[13px] text-slate-400">{fmtBR(r.created_at)}</div>
                    </div>
                    <div className={["shrink-0 text-[16px] font-bold", isCredit ? "text-green-700" : "text-red-600"].join(" ")}>
                      {isCredit ? money(amt) : `- ${money(Math.abs(amt))}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ===== Computador (layout original) ===== */}
      {/* ===== Computador (layout novo) ===== */}
      <div className="hidden space-y-6 md:block">
        <DeskHeader
          title="Extrato de crédito"
          subtitle={`Entradas e saídas do saldo pré-pago${storeName !== "-" ? ` · ${storeName}` : ""}`}
          actions={<DeskRefreshButton onClick={onReload} disabled={!storeId} />}
        />

        {msg ? <DeskNotice>{msg}</DeskNotice> : null}

        <DeskKpis items={[
          { label: "Saldo atual", value: money(balance), sub: "Disponível para usar em pedidos", icon: dIcons.money, tone: "cyan" },
          { label: "Entradas no período", value: money(resumo.entradas), icon: dIcons.arrowRight, tone: "green" },
          { label: "Saídas no período", value: `- ${money(resumo.saidas)}`, sub: `Saldo líquido ${money(resumo.net)}`, icon: dIcons.arrowLeft, tone: "red" },
        ]} />

        <DeskCard pad="p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-semibold text-slate-700">De</span>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={deskSelectCls + " w-[180px]"} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-semibold text-slate-700">Até</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={deskSelectCls + " w-[180px]"} />
            </label>
            <button type="button" onClick={() => storeId && loadLedger(storeId)} disabled={!storeId} className={deskBtnPrimary}>
              Aplicar filtro
            </button>
            {dateFrom || dateTo ? (
              <button type="button" className={deskLink + " mb-3"} onClick={() => { setDateFrom(""); setDateTo(""); }}>Limpar datas</button>
            ) : null}
          </div>

          <div className="mt-5">
            {rows.length === 0 ? (
              <DeskEmpty>Nenhum lançamento encontrado.</DeskEmpty>
            ) : (
              <DeskTable minWidth={0} headers={["Data", "Tipo", "Descrição", <span key="v" className="block text-right">Valor</span>]}>
                {rows.map((r) => {
                  const amt = Number(r.amount ?? 0) || 0;
                  const isCredit = amt >= 0;
                  return (
                    <tr key={r.id} className={deskTrCls}>
                      <td className={deskTdCls + " whitespace-nowrap text-slate-700"}>{fmtBR(r.created_at)}</td>
                      <td className={deskTdCls}><DeskPill tone={isCredit ? "green" : "red"}>{isCredit ? "Crédito" : "Débito/Ajuste"}</DeskPill></td>
                      <td className={deskTdCls + " text-slate-700"}>{r.note ?? "-"}</td>
                      <td className={deskTdCls + " whitespace-nowrap text-right font-bold " + (isCredit ? "text-emerald-700" : "text-red-700")}>
                        {isCredit ? `+ ${money(amt)}` : `- ${money(Math.abs(amt))}`}
                      </td>
                    </tr>
                  );
                })}
              </DeskTable>
            )}
          </div>
        </DeskCard>
      </div>
      </>
    </PortalShell>
  );
}