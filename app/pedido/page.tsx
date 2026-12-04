"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import PortalShell from "@/app/components/PortalShell";
import { PageHeader, Card, Badge } from "@/app/components/ui";
import { MPill, MChip, MSearchBar, mCardClass } from "@/app/components/mobileUi";

type Product = {
  id: string;
  sku: string;
  name: string;
  unit: string | null;
  unit_cost: number | null;
  step_qty: number | null;   // ← ADICIONADO
  pack_qty: number | null;   // ← ADICIONADO
  base_price?: number | null;
  override_price?: number | null;
  ncm?: string | null;
  cest?: string | null;
  cfop?: string | null;
  ean?: string | null;
  origin?: string | null;
  icms_cst?: string | null;
  pis_cst?: string | null;
  cofins_cst?: string | null;
};

type CartItem = {
  product_id: string;
  sku: string;
  name: string;
  unit: string;
  unit_cost: number;
  qty: number;
  ncm?: string | null;
  cest?: string | null;
  cfop?: string | null;
  ean?: string | null;
  origin?: string | null;
  icms_cst?: string | null;
  pis_cst?: string | null;
  cofins_cst?: string | null;
};

type StoreRow = { id: string; name: string; freight_fee: number };
type PriceOverrideRow = { product_id: string; unit_price: number | null };

type OverdueOrderRow = {
  id: string;
  due_date: string | null;
  is_paid: boolean | null;
  created_at: string | null;
};

// ──────────────────────────────────────────────────────────────────────────────
// REMOVIDO: dicionário estático STEP_BY_SKU — agora o passo vem do banco de
// dados pelo campo step_qty cadastrado em cada produto.
// ──────────────────────────────────────────────────────────────────────────────

function getStep(product: Product): number {
  // Usa step_qty do banco. Aceita decimais (ex.: 0.397). Mínimo > 0.
  const v = Number(product.step_qty ?? 1);
  return v > 0 ? v : 1;
}

function roundToStep(value: number, step: number) {
  if (step <= 0) return value;
  // Usa arredondamento com fator de precisão para evitar erros de ponto
  // flutuante em passos decimais (ex.: 0.397 * 3 = 1.1909999... → 1.191).
  const precision = 1e10;
  const k = Math.round((value / step) * precision) / precision;
  const rounded = Math.round(k) * step;
  // Arredonda o resultado final a 3 casas decimais para exibição limpa.
  return Math.round(rounded * 1000) / 1000;
}

function money(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function ymdToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtYMDToBR(ymd: string | null | undefined) {
  if (!ymd) return "-";
  try {
    const [y, m, d] = ymd.split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return dt.toLocaleDateString("pt-BR");
  } catch {
    return String(ymd);
  }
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

function MiniQtyButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="grid h-10 w-10 place-items-center rounded-[16px] border border-slate-200 bg-white text-base font-semibold text-slate-700 shadow-[0_6px_14px_rgba(15,23,42,0.04)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function QtyControl({
  value,
  step,
  disabled,
  onDecrease,
  onIncrease,
  onChange,
}: {
  value: number;
  step: number;
  disabled?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <MiniQtyButton onClick={onDecrease} disabled={disabled || value <= 0}>
        −
      </MiniQtyButton>

      <input
        className="h-10 w-28 rounded-[16px] border border-slate-200 bg-white px-3 text-center text-sm font-semibold text-slate-900 outline-none transition focus:border-cyan-300 focus:ring-4 focus:ring-cyan-100"
        type="number"
        value={value}
        step={step}
        min={0}
        disabled={disabled}
        onChange={(e) => {
          const raw = parseFloat(e.target.value);
          onChange(Number.isFinite(raw) ? raw : 0);
        }}
      />

      <MiniQtyButton onClick={onIncrease} disabled={disabled}>
        +
      </MiniQtyButton>
    </div>
  );
}

function SegmentedSwitch({
  value,
  onChange,
  disabled,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="rounded-[22px] border border-slate-200 bg-white/80 p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={[
                "h-11 rounded-[16px] px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
                active
                  ? "bg-cyan-600 text-white shadow-[0_12px_24px_rgba(8,145,178,0.22)]"
                  : "bg-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900",
              ].join(" ")}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PedidoPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string>("");

  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Record<string, CartItem>>({});

  const [deliveryMode, setDeliveryMode] = useState<"RETIRADA" | "FRETE">("RETIRADA");
  const [freightFee, setFreightFee] = useState<number>(0);
  const [storeName, setStoreName] = useState<string>("-");
  const [storeId, setStoreId] = useState<string | null>(null);

  const [overdueLoading, setOverdueLoading] = useState(false);
  const [overdues, setOverdues] = useState<OverdueOrderRow[]>([]);
  const hasOverdue = overdues.length > 0;

  const [search, setSearch] = useState("");

  const [suggestions,   setSuggestions]   = useState<Record<string, number>>({});
  const [dailyAvg,      setDailyAvg]      = useState<Record<string, number>>({});
  const [suggPeriod,    setSuggPeriod]    = useState("14");
  const [suggCoverage,  setSuggCoverage]  = useState("7");
  const [suggMargin,    setSuggMargin]    = useState("0");
  const [suggLoading,   setSuggLoading]   = useState(false);

  // só visual (celular): mostrar só os itens escolhidos / abrir a sugestão
  const [mOnlySelected, setMOnlySelected] = useState(false);
  const [mSuggOpen, setMSuggOpen] = useState(false);

  const itemsTotal = useMemo(() => {
    return Object.values(cart).reduce((acc, it) => acc + it.qty * it.unit_cost, 0);
  }, [cart]);

  const selectedItemsCount = useMemo(() => Object.values(cart).length, [cart]);

  const selectedUnitsCount = useMemo(() => {
    return Object.values(cart).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  }, [cart]);

  const freightApplied = useMemo(
    () => (deliveryMode === "FRETE" ? freightFee : 0),
    [deliveryMode, freightFee]
  );

  const grandTotal = useMemo(() => itemsTotal + freightApplied, [itemsTotal, freightApplied]);
  const hasItems = useMemo(() => Object.keys(cart).length > 0, [cart]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;

    return products.filter((p) => {
      const sku = String(p.sku ?? "").toLowerCase();
      const name = String(p.name ?? "").toLowerCase();
      return sku.includes(q) || name.includes(q);
    });
  }, [products, search]);

  useEffect(() => {
    (async () => {
      setMsg("");
      setLoading(true);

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
        setLoading(false);
        setMsg(pErr.message);
        return;
      }

      const sId = (profile?.store_id as string | null) ?? null;
      setStoreId(sId);

      if (!sId) {
        setLoading(false);
        setMsg("Seu usuário não está vinculado a nenhuma loja (profiles.store_id).");
        return;
      }

      await loadOverdues(sId);

      const { data: store, error: sErr } = await supabase
        .from("stores")
        .select("id,name,freight_fee")
        .eq("id", sId)
        .maybeSingle();

      if (sErr || !store) {
        setLoading(false);
        setMsg(sErr?.message || "Loja não encontrada.");
        return;
      }

      const st = store as StoreRow;
      setStoreName(st.name ?? "-");
      setFreightFee(Number(st.freight_fee ?? 0) || 0);

      // ── CORRIGIDO: inclui step_qty e pack_qty na query ──────────────────────
      const selectOld = "id, sku, name, unit, unit_price, step_qty, pack_qty, active, cod_mat";
      const selectNew =
        "id, sku, name, unit, unit_price, step_qty, pack_qty, active, cod_mat, ncm, cest, cfop, ean, origin, icms_cst, pis_cst, cofins_cst";
      // ────────────────────────────────────────────────────────────────────────

      const prodTry = await supabase
        .from("products")
        .select(selectNew)
        .eq("active", true)
        .order("name", { ascending: true });

      let prodData: any[] | null = null;

      if (prodTry.error) {
        const prodFallback = await supabase
          .from("products")
          .select(selectOld)
          .eq("active", true)
          .order("name", { ascending: true });

        if (prodFallback.error) {
          setLoading(false);
          setMsg(prodFallback.error.message);
          return;
        }

        prodData = (prodFallback.data ?? []).map((p: any) => ({
          ...p,
          ncm: null,
          cest: null,
          cfop: null,
          ean: null,
          origin: null,
          icms_cst: null,
          pis_cst: null,
          cofins_cst: null,
        }));
      } else {
        prodData = prodTry.data ?? [];
      }

      const { data: ovData, error: ovErr } = await supabase
        .from("store_product_prices")
        .select("product_id, unit_price")
        .eq("store_id", sId);

      if (ovErr) {
        setLoading(false);
        setMsg(ovErr.message);
        return;
      }

      const ovMap: Record<string, number> = {};
      (ovData as PriceOverrideRow[] | null)?.forEach((r) => {
        if (!r?.product_id) return;
        const v = Number(r.unit_price ?? 0);
        if (Number.isFinite(v) && v > 0) ovMap[String(r.product_id)] = v;
      });

      // ── CORRIGIDO: mapeia step_qty e pack_qty do banco ─────────────────────
      const merged: Product[] = (prodData ?? []).map((p: any) => {
        const base = Number(p.unit_price ?? 0) || 0;
        const ov = ovMap[p.id];
        const effective = ov != null ? ov : base;

        return {
          id: String(p.id),
          sku: String(p.sku ?? ""),
          name: String(p.name ?? ""),
          unit: (p.unit ?? "un") as string,
          unit_cost: Number(effective) || 0,
          step_qty: p.step_qty != null ? Math.max(0.001, Number(p.step_qty)) : 1,
          pack_qty: p.pack_qty != null ? Math.max(0.001, Number(p.pack_qty)) : 1,
          cod_mat:  p.cod_mat != null ? Number(p.cod_mat) : null,
          base_price: base,
          override_price: ov ?? null,
          ncm: (p.ncm ?? null) as any,
          cest: (p.cest ?? null) as any,
          cfop: (p.cfop ?? null) as any,
          ean: (p.ean ?? null) as any,
          origin: (p.origin ?? null) as any,
          icms_cst: (p.icms_cst ?? null) as any,
          pis_cst: (p.pis_cst ?? null) as any,
          cofins_cst: (p.cofins_cst ?? null) as any,
        };
      });
      // ────────────────────────────────────────────────────────────────────────

      setProducts(merged);
      setLoading(false);
      loadSuggestions(sId, merged, parseInt(suggPeriod), parseInt(suggCoverage), parseInt(suggMargin));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (storeId && products.length) {
      loadSuggestions(storeId, products, parseInt(suggPeriod), parseInt(suggCoverage), parseInt(suggMargin));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggPeriod, suggCoverage, suggMargin]);

  async function loadOverdues(sId: string) {
    setOverdueLoading(true);
    try {
      const today = ymdToday();

      const { data, error } = await supabase
        .from("orders")
        .select("id,due_date,is_paid,created_at")
        .eq("store_id", sId)
        .or("is_paid.is.null,is_paid.eq.false")
        .not("due_date", "is", null)
        .lt("due_date", today)
        .order("due_date", { ascending: true })
        .limit(10);

      if (error) {
        console.warn("loadOverdues:", error.message);
        setOverdues([]);
        return;
      }

      setOverdues((data ?? []) as OverdueOrderRow[]);
    } finally {
      setOverdueLoading(false);
    }
  }

  async function loadSuggestions(
    sId: string,
    prods: Product[],
    pDays: number,
    cDays: number,
    margin: number = 0,
  ) {
    if (!sId || !prods.length) return;
    setSuggLoading(true);
    try {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - pDays);
      const startStr = startDate.toISOString().slice(0, 10);
      const endStr   = new Date().toISOString().slice(0, 10);

      // Filtra só pelos cod_mat dos produtos O2 (evita limite de 1000 linhas do Supabase)
      const codMatsO2 = prods
        .map(p => Number((p as any).cod_mat))
        .filter(cm => cm > 0);

      if (!codMatsO2.length) { setSuggestions({}); setDailyAvg({}); return; }

      const { data: consumption } = await supabase
        .from("material_consumption")
        .select("cod_mat, quantity")
        .eq("store_id", sId)
        .in("cod_mat", codMatsO2)
        .gte("consumption_date", startStr)
        .lte("consumption_date", endStr);

      if (!consumption?.length) { setSuggestions({}); setDailyAvg({}); return; }

      // Agrega consumo total por cod_mat
      const totals: Record<number, number> = {};
      for (const row of consumption as any[]) {
        const cm = Number(row.cod_mat);
        totals[cm] = (totals[cm] ?? 0) + Number(row.quantity ?? 0);
      }

      // Mapeia cod_mat -> produto pelo campo cod_mat dos produtos
      const result: Record<string, number> = {};
      const avgs:   Record<string, number> = {};
      for (const p of prods) {
        const cm = Number((p as any).cod_mat);
        if (!cm) continue;
        const total = totals[cm];
        if (!total) continue;
        const daily = total / pDays;
        const step  = Math.max(0.001, Number(p.step_qty ?? 1));
        const sugg  = Math.ceil(((cDays + margin) * daily) / step) * step;
        if (sugg > 0) {
          result[p.id] = Math.round(sugg * 1000) / 1000;
          avgs[p.id]   = Math.round(total * 100) / 100;
        }
      }
      setSuggestions(result);
      setDailyAvg(avgs);
    } finally {
      setSuggLoading(false);
    }
  }

  function setQty(prod: Product, qtyRaw: number) {
    const unit = (prod.unit ?? "un").toString();
    const unit_cost = Number(prod.unit_cost ?? 0) || 0;

    // ── CORRIGIDO: usa getStep(prod) que lê step_qty do banco ────────────────
    const step = getStep(prod);
    const qty = Math.max(0, roundToStep(qtyRaw, step));
    // ────────────────────────────────────────────────────────────────────────

    setCart((prev) => {
      const next = { ...prev };

      if (qty === 0) {
        delete next[prod.id];
        return next;
      }

      next[prod.id] = {
        product_id: prod.id,
        sku: prod.sku,
        name: prod.name,
        unit,
        unit_cost,
        qty,
        ncm: prod.ncm ?? null,
        cest: prod.cest ?? null,
        cfop: prod.cfop ?? null,
        ean: prod.ean ?? null,
        origin: prod.origin ?? null,
        icms_cst: prod.icms_cst ?? null,
        pis_cst: prod.pis_cst ?? null,
        cofins_cst: prod.cofins_cst ?? null,
      };

      return next;
    });
  }

  function inc(prod: Product) {
    const step = getStep(prod);
    const current = cart[prod.id]?.qty ?? 0;
    setQty(prod, current + step);
  }

  function dec(prod: Product) {
    const step = getStep(prod);
    const current = cart[prod.id]?.qty ?? 0;
    setQty(prod, current - step);
  }

  function onContinue() {
    const items = Object.values(cart);

    localStorage.setItem("cart_items", JSON.stringify(items));
    localStorage.setItem(
      "delivery_info",
      JSON.stringify({
        delivery_mode: deliveryMode,
        freight_fee: deliveryMode === "FRETE" ? freightFee : 0,
        store_name: storeName,
      })
    );

    router.push("/pedido/confirmar");
  }

  const continueBlocked = hasOverdue || !hasItems;

  return (
    <PortalShell
      title="Novo pedido"
      subtitle={storeName && storeName !== "-" ? `Loja: ${storeName}` : "Monte seu pedido"}
    >
      {/* ===== Celular (layout de app) ===== */}
      <div className="-mx-4 -my-4 md:hidden">
        <div className="px-4 pt-4">
          {!loading && storeId && (overdueLoading || hasOverdue) ? (
            <div className="mb-4 rounded-[22px] border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[16px] font-bold text-amber-900">Títulos vencidos</div>
                <MPill tone="red">Bloqueado</MPill>
              </div>
              <div className="mt-1 text-[15px] text-amber-900/80">
                Para criar novos pedidos, regularize os títulos vencidos no Financeiro.
              </div>
              {overdueLoading ? (
                <div className="mt-2 text-[14px] text-slate-600">Verificando...</div>
              ) : overdues.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  {overdues.map((o) => (
                    <div key={o.id} className="flex items-center justify-between rounded-xl bg-white/80 px-3 py-2 text-[14px]">
                      <span className="font-mono text-slate-500">#{o.id.replace(/-/g, "").slice(0, 6).toUpperCase()}</span>
                      <span className="text-slate-800">Venceu em <b>{fmtYMDToBR(o.due_date)}</b></span>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => router.push("/financeiro")}
                  className="h-11 rounded-xl bg-amber-600 text-[15px] font-semibold text-white">
                  Ir para Financeiro
                </button>
                <button type="button" onClick={() => loadOverdues(storeId)} disabled={overdueLoading}
                  className="h-11 rounded-xl border border-amber-200 bg-white text-[15px] font-semibold text-amber-800 disabled:opacity-50">
                  {overdueLoading ? "Verificando..." : "Atualizar"}
                </button>
              </div>
            </div>
          ) : null}

          {msg ? (
            <div className="mb-4 whitespace-pre-wrap rounded-2xl border border-red-200 bg-red-50 p-4 text-[15px] text-red-700">{msg}</div>
          ) : null}

          {/* entrega */}
          <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">Entrega</div>
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100/70 p-1.5">
            {[
              { value: "RETIRADA", label: "Retirada", sub: "Sem frete" },
              { value: "FRETE", label: "Frete", sub: money(freightFee) },
            ].map((o) => {
              const active = deliveryMode === o.value;
              return (
                <button key={o.value} type="button" disabled={hasOverdue}
                  onClick={() => setDeliveryMode(o.value as "RETIRADA" | "FRETE")}
                  className={[
                    "rounded-xl px-3 py-2.5 text-center transition disabled:opacity-50",
                    active ? "bg-white text-cyan-700 shadow-sm" : "text-slate-500",
                  ].join(" ")}>
                  <div className="text-[16px] font-bold">{o.label}</div>
                  <div className="text-[13px]">{o.sub}</div>
                </button>
              );
            })}
          </div>

          {/* sugestão de compras */}
          <div className="mt-4 rounded-2xl border border-cyan-100 bg-cyan-50/60">
            <button type="button" onClick={() => setMSuggOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
              <div>
                <div className="text-[15px] font-bold text-cyan-800">✦ Sugestão de compras</div>
                <div className="text-[13px] text-slate-500">
                  {suggLoading ? "Calculando..." : Object.keys(suggestions).length > 0
                    ? `${Object.keys(suggestions).length} produtos com sugestão`
                    : "Sem sugestões para o período"}
                </div>
              </div>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                className={["h-5 w-5 shrink-0 text-cyan-700 transition", mSuggOpen ? "rotate-180" : ""].join(" ")}><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {mSuggOpen ? (
              <div className="border-t border-cyan-100 px-4 pb-4 pt-3">
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-semibold text-slate-600">Analisar</span>
                    <select value={suggPeriod} onChange={(e) => setSuggPeriod(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-slate-800 outline-none">
                      <option value="7">7 dias</option>
                      <option value="14">14 dias</option>
                      <option value="30">30 dias</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-semibold text-slate-600">Cobrir</span>
                    <select value={suggCoverage} onChange={(e) => setSuggCoverage(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-slate-800 outline-none">
                      <option value="7">7 dias</option>
                      <option value="14">14 dias</option>
                      <option value="30">30 dias</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-semibold text-slate-600">Margem</span>
                    <select value={suggMargin} onChange={(e) => setSuggMargin(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-slate-800 outline-none">
                      <option value="0">Sem</option>
                      <option value="1">+1 dia</option>
                      <option value="2">+2 dias</option>
                      <option value="3">+3 dias</option>
                    </select>
                  </label>
                </div>
                <button type="button"
                  disabled={hasOverdue || suggLoading || Object.keys(suggestions).length === 0}
                  onClick={() => {
                    for (const p of products) {
                      const sugg = suggestions[p.id];
                      if (sugg && sugg > 0) setQty(p, sugg);
                    }
                  }}
                  className="mt-3 h-11 w-full rounded-xl bg-cyan-600 text-[15px] font-semibold text-white disabled:opacity-50">
                  {suggLoading ? "Calculando..." : "Aplicar todas as sugestões"}
                </button>
              </div>
            ) : null}
          </div>

          {/* busca */}
          <div className="mt-4">
            <MSearchBar value={search} onChange={setSearch} placeholder="Buscar por nome ou SKU" />
          </div>
          <div className="mt-3 flex gap-2 pb-4">
            <MChip active={!mOnlySelected} onClick={() => setMOnlySelected(false)}>Todos ({filteredProducts.length})</MChip>
            <MChip active={mOnlySelected} onClick={() => setMOnlySelected(true)}>Escolhidos ({selectedItemsCount})</MChip>
          </div>
        </div>

        {/* lista de produtos */}
        <div className={["min-h-[50vh] bg-slate-50 px-4 pt-5", hasItems || hasOverdue ? "pb-32" : "pb-6"].join(" ")}>
          {loading ? (
            <div className="py-10 text-center text-slate-500">Carregando…</div>
          ) : msg ? null : (() => {
            const list = mOnlySelected ? filteredProducts.filter((p) => (cart[p.id]?.qty ?? 0) > 0) : filteredProducts;
            if (list.length === 0) {
              return (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
                  {mOnlySelected ? "Nenhum item escolhido ainda." : "Nenhum produto encontrado."}
                </div>
              );
            }
            return (
              <div className="space-y-3">
                {list.map((p) => {
                  const unit = (p.unit ?? "un").toString();
                  const unit_cost = Number(p.unit_cost ?? 0) || 0;
                  const qty = cart[p.id]?.qty ?? 0;
                  const step = getStep(p);
                  const selected = qty > 0;
                  const sugg = suggestions[p.id] ?? 0;
                  const avg = dailyAvg[p.id] ?? 0;
                  return (
                    <div key={p.id}
                      className={[mCardClass, selected ? "!border-cyan-300 ring-1 ring-cyan-100" : "", hasOverdue ? "opacity-60" : ""].join(" ")}>
                      <div className="flex items-start gap-3 px-1">
                        <div className="min-w-0 flex-1">
                          <div className="text-[17px] font-extrabold leading-snug text-slate-900">{p.name}</div>
                          <div className="mt-1 text-[14px] text-slate-500">
                            {p.sku} <span className="mx-1">•</span> {unit}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-[17px] font-bold text-slate-900">{money(unit_cost)}</div>
                          <div className="text-[12px] text-slate-500">por {unit}</div>
                        </div>
                      </div>

                      {step !== 1 || sugg > 0 ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
                          {step !== 1 ? <MPill tone="amber">De {step.toLocaleString("pt-BR")} em {step.toLocaleString("pt-BR")}</MPill> : null}
                          {sugg > 0 ? (
                            <button type="button" disabled={hasOverdue || qty === sugg} onClick={() => setQty(p, sugg)}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-3 py-1 text-[14px] font-semibold text-cyan-700 disabled:opacity-60">
                              ✦ Sugestão {sugg} {unit}{qty !== sugg && !hasOverdue ? " · usar" : ""}
                            </button>
                          ) : null}
                          {sugg > 0 ? <span className="text-[13px] text-slate-500">consumo {suggPeriod}d: {avg}</span> : null}
                        </div>
                      ) : null}

                      <div className="mt-3 flex items-center gap-3 border-t border-slate-100 px-1 pt-3">
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => dec(p)} disabled={hasOverdue || qty <= 0} aria-label="Diminuir"
                            className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-[22px] font-semibold text-slate-700 active:bg-slate-100 disabled:opacity-40">−</button>
                          <input type="number" inputMode="decimal" value={qty} step={step} min={0} disabled={hasOverdue}
                            onChange={(e) => { const raw = parseFloat(e.target.value); setQty(p, Number.isFinite(raw) ? raw : 0); }}
                            className="h-11 w-20 rounded-xl border border-slate-200 bg-white px-1 text-center font-bold text-slate-900 outline-none focus:border-cyan-400" />
                          <button type="button" onClick={() => inc(p)} disabled={hasOverdue} aria-label="Aumentar"
                            className="grid h-11 w-11 place-items-center rounded-xl bg-cyan-600 text-[22px] font-semibold text-white active:bg-cyan-700 disabled:opacity-40">+</button>
                        </div>
                        <div className="ml-auto text-right">
                          <div className="text-[12px] text-slate-500">Total</div>
                          <div className={["text-[17px] font-bold", selected ? "text-cyan-700" : "text-slate-400"].join(" ")}>{money(qty * unit_cost)}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* barra de total + continuar */}
        {!loading && !msg && (hasItems || hasOverdue) ? (
          <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 px-4 pb-3">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="min-w-0 flex-1 pl-1">
                <div className="text-[13px] text-slate-500">
                  {selectedItemsCount} {selectedItemsCount === 1 ? "item" : "itens"}
                  {freightApplied > 0 ? ` · frete ${money(freightApplied)}` : ""}
                </div>
                <div className="truncate text-[20px] font-extrabold text-slate-900">{money(grandTotal)}</div>
              </div>
              <button type="button" onClick={onContinue} disabled={continueBlocked}
                className="h-12 shrink-0 rounded-xl bg-gradient-to-b from-cyan-600 to-cyan-700 px-5 text-[16px] font-bold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] disabled:opacity-50">
                {hasOverdue ? "Bloqueado" : "Continuar"}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* ===== Computador (layout original) ===== */}
      <div className="hidden space-y-6 md:block">
        <PageHeader
          title="Novo pedido"
          subtitle={
            storeName && storeName !== "-"
              ? `Selecione os itens e quantidades da loja ${storeName}.`
              : "Selecione os itens e quantidades do pedido."
          }
          right={
            <div className="flex flex-wrap gap-2">
              <SecondaryActionButton onClick={() => router.push("/pedidos")}>
                Histórico
              </SecondaryActionButton>

              <PrimaryActionButton onClick={onContinue} disabled={continueBlocked}>
                {hasOverdue ? "Bloqueado por vencidos" : `Continuar (${money(grandTotal)})`}
              </PrimaryActionButton>
            </div>
          }
        />

        {!loading && storeId && (overdueLoading || hasOverdue) ? (
          <div className="rounded-[28px] border border-amber-200 bg-[linear-gradient(180deg,#fffaf0_0%,#fff7e8_100%)] p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2">
                  <div className="text-base font-semibold text-amber-900">
                    Atenção: existem títulos vencidos
                  </div>
                  <Badge tone="yellow">Bloqueado</Badge>
                </div>

                <div className="mt-2 text-sm leading-6 text-amber-900/80">
                  Para criar novos pedidos, regularize os títulos vencidos no Financeiro.
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <SecondaryActionButton onClick={() => router.push("/financeiro")}>
                  Ir para Financeiro
                </SecondaryActionButton>

                <SecondaryActionButton
                  onClick={() => loadOverdues(storeId)}
                  disabled={overdueLoading}
                >
                  {overdueLoading ? "Verificando..." : "Atualizar vencidos"}
                </SecondaryActionButton>
              </div>
            </div>

            <div className="mt-4">
              {overdueLoading ? (
                <div className="text-sm text-slate-600">Carregando títulos vencidos...</div>
              ) : overdues.length === 0 ? (
                <div className="text-sm text-slate-600">Nenhum título vencido encontrado.</div>
              ) : (
                <div className="grid gap-3">
                  {overdues.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-2xl border border-amber-200 bg-white/80 px-4 py-3"
                    >
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="min-w-0">
                          <div className="font-mono text-xs text-slate-500 truncate">{o.id}</div>
                          <div className="mt-1 text-sm text-slate-800">
                            Vencimento: <b>{fmtYMDToBR(o.due_date)}</b>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Badge tone="red">Vencido</Badge>
                          <SecondaryActionButton onClick={() => router.push("/financeiro")}>
                            Ver no Financeiro
                          </SecondaryActionButton>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {msg ? (
          <Card title="Erro">
            <div className="text-sm whitespace-pre-wrap text-red-600">{msg}</div>
          </Card>
        ) : null}

        {loading ? (
          <Card>
            <div className="text-sm text-slate-600">Carregando...</div>
          </Card>
        ) : null}

        {!loading && !msg ? (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-6">
              <div className="rounded-[30px] border border-slate-200 bg-[linear-gradient(180deg,#fbfdff_0%,#f6fafc_100%)] p-5 shadow-sm md:p-6">
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Entrega</div>
                    <div className="mt-1 text-sm text-slate-600">
                      Escolha entre retirada ou frete padrão da loja.
                    </div>

                    <div className="mt-4 max-w-md">
                      <SegmentedSwitch
                        value={deliveryMode}
                        onChange={(v) => setDeliveryMode(v as "RETIRADA" | "FRETE")}
                        disabled={hasOverdue}
                        options={[
                          { value: "RETIRADA", label: "Retirada" },
                          { value: "FRETE", label: "Frete" },
                        ]}
                      />
                    </div>

                    <div className="mt-3 text-xs text-slate-500">
                      Quantidades com <b>passo</b> são travadas por caixa ou lote.
                    </div>

                    {hasOverdue ? (
                      <div className="mt-3 text-sm text-red-700">
                        Você possui títulos vencidos. Regularize no <b>Financeiro</b> para continuar.
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Resumo da entrega
                    </div>

                    <div className="mt-4 grid gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-slate-600">Modalidade</span>
                        {deliveryMode === "FRETE" ? (
                          <Badge tone="yellow">Frete</Badge>
                        ) : (
                          <Badge tone="neutral">Retirada</Badge>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-slate-600">Frete aplicado</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {money(freightApplied)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-slate-600">Itens selecionados</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {selectedItemsCount}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[30px] border border-slate-200 bg-white p-5 shadow-sm md:p-6">
                {/* ── Sugestão de compras ───────────────────────────────────── */}
                <div className="mb-5 rounded-[22px] border border-cyan-100 bg-cyan-50/60 p-4">
                  <div className="flex flex-wrap items-end gap-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-cyan-700">
                        Sugestão de compras
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Baseado no histórico de pedidos aprovados
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Analisar
                        </label>
                        <select
                          value={suggPeriod}
                          onChange={(e) => setSuggPeriod(e.target.value)}
                          className="h-9 rounded-[14px] border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100"
                        >
                          <option value="7">Últimos 7 dias</option>
                          <option value="14">Últimos 14 dias</option>
                          <option value="30">Últimos 30 dias</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Cobrir
                        </label>
                        <select
                          value={suggCoverage}
                          onChange={(e) => setSuggCoverage(e.target.value)}
                          className="h-9 rounded-[14px] border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100"
                        >
                          <option value="7">7 dias</option>
                          <option value="14">14 dias</option>
                          <option value="30">30 dias</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Margem de segurança
                        </label>
                        <select
                          value={suggMargin}
                          onChange={(e) => setSuggMargin(e.target.value)}
                          className="h-9 rounded-[14px] border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100"
                        >
                          <option value="0">Sem margem</option>
                          <option value="1">+1 dia</option>
                          <option value="2">+2 dias</option>
                          <option value="3">+3 dias</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={hasOverdue || suggLoading || Object.keys(suggestions).length === 0}
                      onClick={() => {
                        for (const p of products) {
                          const sugg = suggestions[p.id];
                          if (sugg && sugg > 0) setQty(p, sugg);
                        }
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[14px] bg-cyan-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {suggLoading ? "Calculando..." : "↑ Aplicar todas as sugestões"}
                    </button>
                  </div>
                </div>
                {/* ─────────────────────────────────────────────────────────── */}

                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Produtos ({filteredProducts.length})
                    </div>
                    <div className="mt-1 text-sm text-slate-600">
                      Use a busca para localizar mais rápido e ajuste as quantidades.
                    </div>
                  </div>

                  <div className="w-full lg:w-[320px]">
                    <label className="mb-2 block text-[13px] font-semibold text-slate-700">
                      Buscar produto
                    </label>
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar por nome ou SKU"
                      className="h-12 w-full rounded-[18px] border border-slate-200 bg-slate-50/70 px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-cyan-300 focus:bg-white focus:ring-4 focus:ring-cyan-100"
                    />
                  </div>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                    Nenhum produto encontrado.
                  </div>
                ) : (
                  <div className="mt-6 grid gap-4">
                    {filteredProducts.map((p) => {
                      const unit = (p.unit ?? "un").toString();
                      const unit_cost = Number(p.unit_cost ?? 0) || 0;
                      const qty = cart[p.id]?.qty ?? 0;
                      const step = getStep(p);  // ← CORRIGIDO: passa o objeto p
                      const lineTotal = qty * unit_cost;
                      const selected = qty > 0;
                      const sugg = suggestions[p.id] ?? 0;
                      const avg  = dailyAvg[p.id] ?? 0;

                      return (
                        <div
                          key={p.id}
                          className={[
                            "rounded-[26px] border p-4 transition md:p-5",
                            selected
                              ? "border-cyan-200 bg-cyan-50/40"
                              : "border-slate-200 bg-white",
                            hasOverdue ? "opacity-60" : "",
                          ].join(" ")}
                        >
                          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="text-base font-semibold text-slate-900">
                                  {p.name}
                                </div>

                                {selected ? <Badge tone="blue">Selecionado</Badge> : null}
                                {step !== 1 ? <Badge tone="yellow">Passo {step}</Badge> : null}
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                                <span className="font-mono text-xs text-slate-500">
                                  SKU {p.sku}
                                </span>
                                <span>Unidade: {unit}</span>
                                <span className="font-semibold text-slate-900">
                                  {money(unit_cost)}
                                </span>
                              </div>

                              {sugg > 0 ? (
                                <div className="mt-2 flex flex-wrap items-center gap-3">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-sm font-bold text-cyan-700">
                                    ✦ Sugestão: {sugg} {unit}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm font-semibold text-slate-600">
                                    Consumo ({suggPeriod}d): {avg} {unit}
                                  </span>
                                  {!hasOverdue && qty !== sugg ? (
                                    <button
                                      type="button"
                                      onClick={() => setQty(p, sugg)}
                                      className="text-xs font-semibold text-cyan-600 underline-offset-2 hover:underline"
                                    >
                                      Usar
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            <div className="flex flex-col gap-3 xl:items-end">
                              <QtyControl
                                value={qty}
                                step={step}
                                disabled={hasOverdue}
                                onDecrease={() => dec(p)}
                                onIncrease={() => inc(p)}
                                onChange={(v) => setQty(p, v)}
                              />

                              <div className="text-right">
                                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Total do item
                                </div>
                                <div className="text-lg font-semibold text-slate-900">
                                  {money(lineTotal)}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="xl:sticky xl:top-24">
                <div className="rounded-[30px] border border-slate-200 bg-[linear-gradient(180deg,#ffffff_0%,#f8fbfd_100%)] p-5 shadow-sm md:p-6">
                  <div className="text-lg font-semibold tracking-[-0.02em] text-slate-900">
                    Resumo do pedido
                  </div>

                  <div className="mt-1 text-sm text-slate-600">
                    Confira os valores antes de continuar.
                  </div>

                  <div className="mt-6 space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Itens
                      </div>
                      <div className="mt-1 text-2xl font-semibold text-slate-900">
                        {selectedItemsCount}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        Quantidade total: {selectedUnitsCount}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-slate-600">Subtotal dos itens</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {money(itemsTotal)}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-sm text-slate-600">Frete</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {money(freightApplied)}
                        </span>
                      </div>

                      <div className="my-4 h-px bg-slate-200" />

                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Total do pedido
                          </div>
                          <div className="mt-1 text-3xl font-semibold tracking-[-0.03em] text-slate-900">
                            {money(grandTotal)}
                          </div>
                        </div>

                        {deliveryMode === "FRETE" ? (
                          <Badge tone="yellow">Frete</Badge>
                        ) : (
                          <Badge tone="neutral">Retirada</Badge>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3">
                      <PrimaryActionButton onClick={onContinue} disabled={continueBlocked} fullWidth>
                        {hasOverdue ? "Bloqueado por vencidos" : "Continuar pedido"}
                      </PrimaryActionButton>

                      <SecondaryActionButton
                        onClick={() => router.push("/pedidos")}
                        fullWidth
                      >
                        Ver histórico
                      </SecondaryActionButton>
                    </div>

                    {hasOverdue ? (
                      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        Regularize os títulos vencidos no <b>Financeiro</b> para criar novos pedidos.
                      </div>
                    ) : !hasItems ? (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                        Selecione pelo menos um item para continuar.
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </PortalShell>
  );
}