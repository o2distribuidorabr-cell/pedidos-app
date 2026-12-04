"use client";

/**
 * Visão geral do administrativo (somente computador).
 * Só LÊ dados: pedidos do dia, recebimentos, vencidos, operação em andamento,
 * pendências (cobranças vencidas, pedidos sem NF-e, cadastros pendentes).
 * Os botões apenas levam para as telas que já existem.
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { loadInstallments, todaySP, type Installment } from "@/lib/installments";
import { shortCode } from "@/app/components/mobileUi";
import {
  DeskHeader, DeskNotice, DeskKpis, DeskCard, DeskTable, DeskEmpty, DeskPill, DIcon, dIcons,
  deskBtnPrimary, deskBtnOutline, deskLink, deskTdCls, deskTrCls,
} from "@/app/components/desk";

type OrderLite = {
  id: string;
  store_id: string;
  status: string | null;
  logistic_status: string | null;
  created_at: string | null;
  is_paid: boolean | null;
  paid_at: string | null;
  paid_amount: number | null;
  due_date: string | null;
  delivery_mode: string | null;
  freight_fee: number | null;
  credit_applied: number | null;
  stores?: { name: string | null } | { name: string | null }[] | null;
};

type Overview = {
  todayCount: number;
  todayValue: number;
  todayCredit: number;
  receivedDay: number;
  overdueTotal: number;
  overdueCount: number;
  dueDayTotal: number;
  pipeline: { RECEBIDO: number; EM_SEPARACAO: number; SAIU_PARA_ENTREGA: number };
  awaiting: Array<{ id: string; store: string; paid: boolean; total: number }>;
  semNfe: number;
  signupsPending: number;
};

const ORDER_COLS =
  "id,store_id,status,logistic_status,created_at,is_paid,paid_at,paid_amount,due_date,delivery_mode,freight_fee,credit_applied";

function money(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function addDaysYMD(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayLabel(ymd: string, today: string) {
  const d = new Date(`${ymd}T12:00:00`);
  const txt = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(/ de /g, " ");
  return ymd === today ? `Hoje · ${txt}` : txt;
}

function storeName(o: OrderLite) {
  const s = Array.isArray(o.stores) ? o.stores[0] : o.stores;
  return s?.name ?? "-";
}

async function inChunks<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await run(ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

export default function AdminOverview() {
  const router = useRouter();
  const today = todaySP();
  const [day, setDay] = useState(today);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [data, setData] = useState<Overview | null>(null);

  async function load(ymd: string) {
    setLoading(true);
    setMsg("");
    try {
      const start = new Date(`${ymd}T00:00:00`).toISOString();
      const end = new Date(`${addDaysYMD(ymd, 1)}T00:00:00`).toISOString();
      const dueLimit = ymd > today ? ymd : today;
      const since30 = new Date(`${addDaysYMD(today, -30)}T00:00:00`).toISOString();

      const [dayRes, activeRes, paidRes, dueRes, deliveredRes, signupRes] = await Promise.all([
        supabase.from("orders").select(ORDER_COLS).gte("created_at", start).lt("created_at", end).neq("status", "draft"),
        supabase.from("orders").select(`${ORDER_COLS},stores:stores (name)`).in("status", ["submitted", "approved"]).neq("logistic_status", "ENTREGUE").order("created_at", { ascending: false }),
        supabase.from("orders").select(ORDER_COLS).gte("paid_at", start).lt("paid_at", end).eq("is_paid", true),
        supabase.from("orders").select(ORDER_COLS).or("is_paid.is.null,is_paid.eq.false").not("due_date", "is", null).lte("due_date", dueLimit).neq("status", "rejected"),
        supabase.from("orders").select("id").eq("status", "approved").in("logistic_status", ["SAIU_PARA_ENTREGA", "ENTREGUE"]).gte("created_at", since30).limit(500),
        supabase.from("signup_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      ]);
      const firstErr = dayRes.error ?? activeRes.error ?? paidRes.error ?? dueRes.error;
      if (firstErr) throw new Error(firstErr.message);

      const dayOrders = (dayRes.data ?? []) as OrderLite[];
      const active = (activeRes.data ?? []) as OrderLite[];
      const paidDay = (paidRes.data ?? []) as OrderLite[];
      const unpaidDue = (dueRes.data ?? []) as OrderLite[];

      const ids = Array.from(new Set([...dayOrders, ...active, ...paidDay, ...unpaidDue].map((o) => o.id)));
      const totals = await inChunks<{ order_id: string; total_cost: number | null }>(ids, (c) =>
        supabase.from("v_order_totals").select("order_id,total_cost").in("order_id", c));
      const totMap = new Map<string, number>();
      for (const t of totals) totMap.set(t.order_id, Number(t.total_cost) || 0);
      const orderTotal = (o: OrderLite) => (totMap.get(o.id) ?? 0) + (o.delivery_mode === "FRETE" ? Number(o.freight_fee ?? 0) : 0);
      const orderDue = (o: OrderLite) => Math.max(orderTotal(o) - Number(o.credit_applied ?? 0), 0);

      // parcelas dos pedidos em aberto (vencido / a vencer no dia)
      let plans: Map<string, Installment[]> = new Map();
      try { plans = await loadInstallments(supabase, unpaidDue.map((o) => o.id)); } catch { /* sem parcelas: usa o pedido inteiro */ }

      let overdueTotal = 0, overdueCount = 0, dueDayTotal = 0;
      for (const o of unpaidDue) {
        const plan = plans.get(o.id);
        if (plan && plan.length > 0) {
          const open = plan.filter((p) => !p.is_paid);
          const od = open.filter((p) => p.due_date < today).reduce((a, p) => a + p.amount, 0);
          const dd = open.filter((p) => p.due_date === ymd).reduce((a, p) => a + p.amount, 0);
          if (od > 0) { overdueTotal += od; overdueCount++; }
          dueDayTotal += dd;
        } else if (o.due_date) {
          if (o.due_date < today) { overdueTotal += orderDue(o); overdueCount++; }
          if (o.due_date === ymd) dueDayTotal += orderDue(o);
        }
      }

      // recebido no dia: pedidos pagos no dia + parcelas pagas no dia (de pedidos que não fecharam no dia)
      let receivedDay = paidDay.reduce((a, o) => a + (Number(o.paid_amount ?? 0) > 0 ? Number(o.paid_amount) : orderDue(o)), 0);
      const paidIds = new Set(paidDay.map((o) => o.id));
      const instRes = await supabase.from("order_installments").select("order_id,amount,paid_amount").eq("is_paid", true).gte("paid_at", start).lt("paid_at", end);
      if (!instRes.error) {
        for (const p of (instRes.data ?? []) as Array<{ order_id: string; amount: number | null; paid_amount: number | null }>) {
          if (!paidIds.has(p.order_id)) receivedDay += Number(p.paid_amount ?? p.amount ?? 0) || 0;
        }
      }

      const pipeline = { RECEBIDO: 0, EM_SEPARACAO: 0, SAIU_PARA_ENTREGA: 0 };
      for (const o of active) {
        const s = (o.logistic_status ?? "RECEBIDO") as keyof typeof pipeline;
        if (s in pipeline) pipeline[s]++;
      }
      const awaiting = active
        .filter((o) => (o.logistic_status ?? "RECEBIDO") === "RECEBIDO")
        .slice(0, 5)
        .map((o) => ({ id: o.id, store: storeName(o), paid: !!o.is_paid, total: orderTotal(o) }));

      // pedidos já separados (saíram / entregues) sem NF-e
      let semNfe = 0;
      const delivIds = ((deliveredRes.data ?? []) as Array<{ id: string }>).map((r) => r.id);
      if (!deliveredRes.error && delivIds.length > 0) {
        try {
          const docs = await inChunks<{ order_id: string }>(delivIds, (c) =>
            supabase.from("focus_nfe_documents").select("order_id").in("order_id", c));
          const withDoc = new Set(docs.map((d) => d.order_id));
          semNfe = delivIds.filter((id) => !withDoc.has(id)).length;
        } catch { semNfe = 0; }
      }

      setData({
        todayCount: dayOrders.length,
        todayValue: dayOrders.reduce((a, o) => a + orderTotal(o), 0),
        todayCredit: dayOrders.reduce((a, o) => a + (Number(o.credit_applied ?? 0) || 0), 0),
        receivedDay,
        overdueTotal,
        overdueCount,
        dueDayTotal,
        pipeline,
        awaiting,
        semNfe,
        signupsPending: signupRes.error ? 0 : signupRes.count ?? 0,
      });
    } catch (e) {
      setMsg(`Não foi possível carregar a visão geral: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(day);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  const v = (n: number | undefined, fmt: (x: number) => string) => (loading || n == null ? "…" : fmt(n));
  const isToday = day === today;
  const dayWord = isToday ? "hoje" : "no dia";

  const attention = useMemo(() => {
    if (!data) return [];
    const list: Array<{ key: string; tone: "red" | "amber"; icon: React.ReactNode; title: string; sub: string; link: string; href: string }> = [];
    if (data.overdueCount > 0) list.push({ key: "venc", tone: "red", icon: dIcons.alert, title: `${data.overdueCount} cobrança${data.overdueCount > 1 ? "s" : ""} vencida${data.overdueCount > 1 ? "s" : ""}`, sub: `${money(data.overdueTotal)} em aberto`, link: "Ver cobranças", href: "/adm/financeiro" });
    if (data.semNfe > 0) list.push({ key: "nfe", tone: "amber", icon: dIcons.doc, title: `${data.semNfe} pedido${data.semNfe > 1 ? "s" : ""} sem NF-e`, sub: "Separação concluída (últimos 30 dias)", link: "Ver pedidos", href: "/adm/emissao-fiscal" });
    if (data.signupsPending > 0) list.push({ key: "cad", tone: "amber", icon: dIcons.user, title: `${data.signupsPending} cadastro${data.signupsPending > 1 ? "s" : ""} pendente${data.signupsPending > 1 ? "s" : ""}`, sub: "Aguardando aprovação de acesso", link: "Ver cadastros", href: "/adm/cadastros" });
    return list;
  }, [data]);

  return (
    <div className="space-y-6">
      <DeskHeader
        title="Visão geral"
        subtitle="Pedidos, recebimentos e pendências em um só lugar."
        actions={<>
          <label className="relative flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white pl-4 pr-3 text-[16px] font-semibold text-slate-800 hover:border-slate-400">
            <DIcon className="h-5 w-5 text-slate-600">{dIcons.clock}</DIcon>
            <span>{dayLabel(day, today)}</span>
            <DIcon className="h-4 w-4 text-slate-500">{dIcons.chevronDown}</DIcon>
            <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)}
              aria-label="Escolher o dia"
              className="absolute inset-0 cursor-pointer opacity-0"
              onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker?.(); } catch { /* navegador sem showPicker */ } }} />
          </label>
          <button type="button" onClick={() => load(day)} disabled={loading} className={deskBtnOutline + " !border-cyan-600 !text-cyan-700"}>
            <DIcon className={loading ? "animate-spin" : ""}>{dIcons.refresh}</DIcon>
            Atualizar
          </button>
        </>}
      />

      {msg ? <DeskNotice>{msg}</DeskNotice> : null}

      <DeskKpis items={[
        { label: `Pedidos ${dayWord}`, value: v(data?.todayCount, (x) => String(x)), icon: <path d="M3 4h2l2.4 10.2a1 1 0 001 .8h8.9a1 1 0 001-.8L20 7H6M9 20h.01M17 20h.01" />, tone: "cyan", onClick: () => router.push("/adm/pedidos") },
        { label: `Valor dos pedidos ${dayWord}`, value: v(data?.todayValue, money), icon: dIcons.money, tone: "cyan" },
        { label: `Recebido ${dayWord}`, value: v(data?.receivedDay, money), icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>, tone: "cyan", onClick: () => router.push("/adm/financeiro") },
        { label: "Total vencido", value: v(data?.overdueTotal, money), sub: "Sem multa e juros", icon: dIcons.alert, tone: "red", valueClass: "text-red-600", onClick: () => router.push("/adm/financeiro") },
      ]} />

      <div className="grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] items-stretch gap-6">
        <DeskCard
          title="Operação em andamento"
          subtitle="Todos os pedidos ativos."
          right={<button type="button" onClick={() => router.push("/adm/expedicao")} className={deskLink + " underline"}>Ver pedidos</button>}
        >
          <div className="grid grid-cols-3 gap-4">
            {([
              ["Recebidos", data?.pipeline.RECEBIDO, "bg-slate-100 text-slate-700", "text-slate-700", dIcons.box, "/adm/expedicao"],
              ["Em separação", data?.pipeline.EM_SEPARACAO, "bg-amber-50 text-amber-600", "text-amber-600", dIcons.layers, "/adm/expedicao"],
              ["Em entrega", data?.pipeline.SAIU_PARA_ENTREGA, "bg-sky-50 text-sky-700", "text-sky-700", dIcons.truck, "/adm/logistica"],
            ] as const).map(([label, n, box, num, icon, href]) => (
              <button key={label} type="button" onClick={() => router.push(href)}
                className={["flex items-center gap-3 rounded-2xl px-4 py-4 text-left transition hover:brightness-[0.97]", box].join(" ")}>
                <DIcon className="h-8 w-8 shrink-0" strokeWidth={1.6}>{icon}</DIcon>
                <div>
                  <div className="text-[15px] font-medium text-slate-700">{label}</div>
                  <div className={["text-[30px] font-extrabold leading-none", num].join(" ")}>{loading || n == null ? "…" : n}</div>
                </div>
              </button>
            ))}
          </div>

          <div className="mb-3 mt-6 text-[18px] font-bold text-slate-900">Pedidos aguardando ação</div>
          {loading ? (
            <DeskEmpty>Carregando…</DeskEmpty>
          ) : !data || data.awaiting.length === 0 ? (
            <DeskEmpty>Nenhum pedido recebido esperando separação.</DeskEmpty>
          ) : (
            <DeskTable minWidth={0} headers={["Pedido / Loja", "Pagamento", "Total", "Ação"]}>
              {data.awaiting.map((o) => (
                <tr key={o.id} className={deskTrCls}>
                  <td className={deskTdCls + " max-w-[150px] 2xl:max-w-[320px]"}>
                    <div className="truncate font-semibold text-slate-900" title={o.store}>{shortCode(o.id)} <span className="font-normal text-slate-400">·</span> {o.store}</div>
                  </td>
                  <td className={deskTdCls}><DeskPill tone={o.paid ? "green" : "amber"}>{o.paid ? "Pago" : "Pendente"}</DeskPill></td>
                  <td className={deskTdCls + " whitespace-nowrap font-bold " + (o.paid ? "text-emerald-700" : "text-slate-900")}>{money(o.total)}</td>
                  <td className={deskTdCls}>
                    {o.paid ? (
                      <button type="button" onClick={() => router.push(`/adm/expedicao/pedido/${o.id}`)} className={deskBtnPrimary + " !min-h-[36px] w-[100px] justify-center !px-2 !text-[14px]"}>Separar</button>
                    ) : (
                      <button type="button" onClick={() => router.push(`/adm/pedidos/${o.id}`)} className={deskBtnOutline + " !min-h-[36px] w-[100px] justify-center !border-cyan-600 !px-2 !text-[14px] !text-cyan-700"}>Ver pedido</button>
                    )}
                  </td>
                </tr>
              ))}
            </DeskTable>
          )}
        </DeskCard>

        <DeskCard
          title="Precisa de atenção"
          right={attention.length > 0 ? <DeskPill tone="cyan">{attention.length} {attention.length > 1 ? "grupos" : "grupo"}</DeskPill> : null}
        >
          {loading ? (
            <DeskEmpty>Carregando…</DeskEmpty>
          ) : attention.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><DIcon>{dIcons.check}</DIcon></span>
              <div className="font-semibold text-slate-800">Tudo em dia</div>
              <div className="text-[14px] text-slate-500">Nenhuma pendência no momento.</div>
            </div>
          ) : (
            <div className="space-y-3">
              {attention.map((a) => (
                <button key={a.key} type="button" onClick={() => router.push(a.href)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-cyan-300 hover:bg-cyan-50/30">
                  <span className={["grid h-11 w-11 shrink-0 place-items-center rounded-xl", a.tone === "red" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"].join(" ")}>
                    <DIcon>{a.icon}</DIcon>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-slate-900">{a.title}</span>
                    <span className="block truncate text-[14px] text-slate-500">{a.sub}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[15px] font-semibold text-cyan-700">
                    <span className="hidden 2xl:inline">{a.link}</span><DIcon className="h-5 w-5">{dIcons.chevronRight}</DIcon>
                  </span>
                </button>
              ))}
            </div>
          )}
        </DeskCard>
      </div>

      <div className="grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] items-stretch gap-6">
        <DeskCard
          title="Resumo financeiro"
          subtitle={isToday ? "Hoje" : dayLabel(day, today)}
          right={<button type="button" onClick={() => router.push("/adm/financeiro")} className={deskLink + " underline"}>Abrir financeiro</button>}
        >
          <div className="grid grid-cols-3 divide-x divide-slate-200">
            {([
              ["Recebido", data?.receivedDay, "text-emerald-700", <><rect key="r" x="3" y="6" width="18" height="13" rx="2" /><path key="p" d="M16 12h2M3 9l14-4v4" /></>],
              [isToday ? "A vencer hoje" : "A vencer no dia", data?.dueDayTotal, "text-slate-900", dIcons.clock],
              ["Créditos utilizados", data?.todayCredit, "text-slate-900", dIcons.tag],
            ] as const).map(([label, n, cls, icon], i) => (
              <div key={label} className={["flex items-start gap-3", i === 0 ? "pr-4" : "px-4"].join(" ")}>
                <DIcon className="mt-0.5 hidden h-6 w-6 shrink-0 text-cyan-700 2xl:block">{icon}</DIcon>
                <div className="min-w-0">
                  <div className="text-[15px] text-slate-700">{label}</div>
                  <div className={["whitespace-nowrap text-[19px] font-extrabold 2xl:text-[24px]", cls].join(" ")}>{v(n, money)}</div>
                </div>
              </div>
            ))}
          </div>
        </DeskCard>

        <DeskCard title="Acesso rápido">
          <div className="grid grid-cols-2 gap-3">
            {([
              ["Nova loja", dIcons.store, "/adm/lojas"],
              ["Cobranças", dIcons.money, "/adm/financeiro"],
              ["Logística", dIcons.truck, "/adm/logistica"],
              ["Emitir NF-e", dIcons.doc, "/adm/emissao-fiscal"],
            ] as const).map(([label, icon, href]) => (
              <button key={label} type="button" onClick={() => router.push(href)}
                className="flex items-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-3 text-left text-[15px] font-bold text-slate-900 transition hover:border-cyan-400 hover:bg-cyan-50/40 2xl:gap-3 2xl:px-4 2xl:text-[16px]">
                <DIcon className="h-6 w-6 shrink-0 text-cyan-700 2xl:h-7 2xl:w-7" strokeWidth={1.6}>{icon}</DIcon>
                {label}
              </button>
            ))}
          </div>
        </DeskCard>
      </div>
    </div>
  );
}
