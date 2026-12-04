"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

import { PageHeader, Card, Input, Select, Badge, StatCard } from "@/app/components/ui";
import * as XLSX from "xlsx";

type StoreRow = {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  active: boolean | null;

  code?: string | null;
  freight_fee?: number | null;

  legal_name: string | null;
  cnpj: string | null;

  address_zip: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;

  ie?: string | null;
  email_nf?: string | null;
  phone_nf?: string | null;

  billing_email?: string | null;
  billing_phone?: string | null;
  asaas_customer_id?: string | null;
  ecletica_cod_loja?: string | null;

  default_payment_method?: "PIX" | "CARTAO" | "BOLETO" | null;
  default_payment_days?: number | null;
  credit_card_provider?: "ASAAS" | "MERCADOPAGO" | null;
};

type CnpjaResponse = {
  ok: boolean;
  message?: string;
  raw?: any;
  company?: {
    name?: string | null;
    alias?: string | null;
    status?: string | null;
    founded?: string | null;
    nature?: string | null;
    size?: string | null;
    equity?: number | null;
  };
  address?: {
    zip?: string | null;
    street?: string | null;
    number?: string | null;
    details?: string | null;
    district?: string | null;
    city?: string | null;
    state?: string | null;
  };
  phones?: string[];
  emails?: string[];
  registrations?: Array<{
    number?: string | null;
    state?: string | null;
    enabled?: boolean | null;
  }>;
  activity?: {
    main?: { code?: string | null; text?: string | null } | null;
    secondary?: Array<{ code?: string | null; text?: string | null }> | null;
  };
  tax?: {
    ie?: string | null;
    registrations?: Array<{
      number?: string | null;
      state?: string | null;
      enabled?: boolean | null;
      status?: string | null;
    }> | null;
    simples?: {
      opted?: boolean | null;
      since?: string | null;
    } | null;
  };
  contacts?: {
    phoneMain?: string | null;
    emailMain?: string | null;
  };
};

// ── Opções de formas de pagamento por loja ──────────────────────────────────
const STORE_PM_OPTIONS = [
  { value: "PIX_1D",             label: "Pix — 1 dia",               feePercent: 0    },
  { value: "PIX_7D",             label: "Pix — 7 dias",              feePercent: 0    },
  { value: "CREDIT_CARD_ONLINE", label: "Cartão de crédito online",  feePercent: 4.25 },
  { value: "CREDIT_PREPAGO",     label: "Crédito Pré-Pago",          feePercent: 0    },
] as const;

type StorePMValue = (typeof STORE_PM_OPTIONS)[number]["value"];

function money(n: number) {
  return (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function onlyDigits(v: string) {
  return String(v ?? "").replace(/\D/g, "");
}

function normalizeCNPJ(v: string) {
  return onlyDigits(v).slice(0, 14);
}

function normalizeCEP(v: string) {
  return onlyDigits(v).slice(0, 8);
}

function formatCNPJ(v: string | null | undefined) {
  const d = onlyDigits(v || "");
  if (d.length !== 14) return v || "-";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function formatCEP(v: string | null | undefined) {
  const d = onlyDigits(v || "");
  if (d.length !== 8) return v || "-";
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function parseAmountBR(v: string) {
  const raw = String(v ?? "").trim();
  if (!raw) return NaN;

  let s = raw.replace(/\s/g, "").replace(/[R$\u00A0]/g, "");

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    if (lastComma > lastDot) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function formatSbError(prefix: string, err: any) {
  const parts: string[] = [];
  parts.push(prefix);
  if (err?.message) parts.push(`message: ${err.message}`);
  if (err?.details) parts.push(`details: ${err.details}`);
  if (err?.hint) parts.push(`hint: ${err.hint}`);
  if (err?.code) parts.push(`code: ${err.code}`);
  return parts.join(" | ");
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
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold text-white transition",
        "bg-cyan-600 shadow-[0_14px_34px_rgba(8,145,178,0.22)] hover:bg-cyan-700",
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
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition",
        "border border-slate-200 bg-white text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] hover:bg-slate-50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function WarnActionButton({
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
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition",
        "border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100",
        "disabled:cursor-not-allowed disabled:opacity-50",
        fullWidth ? "w-full" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function DangerActionButton({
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
        "inline-flex h-11 items-center justify-center rounded-[18px] px-4 text-sm font-semibold transition",
        "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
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

function InfoPair({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-sm text-slate-500">{label}</span>
      <span className="text-right text-sm font-semibold text-slate-900">{value}</span>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-[28px] border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
      <div className="text-sm text-slate-600">{text}</div>
    </div>
  );
}

function FormSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 md:p-5">
      <div className="mb-4">
        <div className="text-sm font-semibold text-slate-900">{title}</div>
        {subtitle ? <div className="mt-1 text-xs text-slate-500">{subtitle}</div> : null}
      </div>
      {children}
    </div>
  );
}

function ReadOnlyField({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-[18px] border border-slate-200 bg-white px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-sm font-semibold text-slate-900 break-words">{value || "-"}</div>
    </div>
  );
}

/* ---------- computador: peças do formulário em etapas ---------- */
function DField({ label, req, children }: { label: string; req?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-semibold text-slate-900">
        {label} {req ? <span className="text-red-500">*</span> : null}
      </span>
      {children}
    </label>
  );
}

function DCollapse({ open, onToggle, title, sub, children }: { open: boolean; onToggle: () => void; title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-4 px-4 py-3 text-left">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={["h-5 w-5 shrink-0 text-slate-700 transition", open ? "rotate-180" : ""].join(" ")}><path d="M6 9l6 6 6-6" /></svg>
        <span>
          <span className="block text-[16px] font-bold text-slate-900">{title}</span>
          <span className="block text-[14px] text-slate-500">{sub}</span>
        </span>
      </button>
      {open ? <div className="border-t border-slate-100 p-4">{children}</div> : null}
    </div>
  );
}

const D_STEPS = [
  { title: "Identificação", sub: "Nome e dados da empresa", icon: <><path d="M4 9l1.5-5h13L20 9" /><path d="M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 2 3s2-1.3 2-3c0 1.7 1.3 3 3 3s3-1.3 3-3" /><path d="M5 12v8h14v-8" /></> },
  { title: "Endereço e fiscal", sub: "Localização, IE e contato NF-e", icon: <><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></> },
  { title: "Cobrança e pagamentos", sub: "Contatos, prazos e formas aceitas", icon: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h4" /></> },
  { title: "Revisão", sub: "Confira antes de cadastrar", icon: <><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1" /><path d="M9 13l2 2 4-4" /></> },
];

export default function AdmLojasPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [fillingCnpj, setFillingCnpj] = useState(false);
  const [msg, setMsg] = useState("");

  const [stores, setStores] = useState<StoreRow[]>([]);
  const [balancesByStore, setBalancesByStore] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [active, setActive] = useState(true);
  const [freightFee, setFreightFee] = useState<string>("");

  const [legalName, setLegalName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [zip, setZip] = useState("");
  const [street, setStreet] = useState("");
  const [numberAddr, setNumberAddr] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");

  const [ie, setIe] = useState("");
  const [emailNf, setEmailNf] = useState("");
  const [phoneNf, setPhoneNf] = useState("");

  const [billingEmail, setBillingEmail] = useState("");
  const [billingPhone, setBillingPhone] = useState("");
  const [asaasCustomerId, setAsaasCustomerId] = useState("");
  const [ecleticaCodLoja, setEcleticaCodLoja] = useState("");

  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<"PIX" | "CARTAO" | "BOLETO" | "">("");
  const [defaultPaymentDays, setDefaultPaymentDays] = useState<string>("");

  // Formas de pagamento disponíveis para a loja (nova tabela store_payment_methods)
  const [storePaymentMethods, setStorePaymentMethods] = useState<Set<StorePMValue>>(new Set());

  // Provedor de cartão de crédito online
  const [creditCardProvider, setCreditCardProvider] = useState<"ASAAS" | "MERCADOPAGO">("ASAAS");

  const [tradeName, setTradeName] = useState("");
  const [companyStatus, setCompanyStatus] = useState("");
  const [companyFounded, setCompanyFounded] = useState("");
  const [companyNature, setCompanyNature] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [companyEquity, setCompanyEquity] = useState("");
  const [mainCnae, setMainCnae] = useState("");
  const [secondaryCnaes, setSecondaryCnaes] = useState("");
  const [simplesText, setSimplesText] = useState("");
  const [registrationsText, setRegistrationsText] = useState("");

  const [creditStoreId, setCreditStoreId] = useState<string | null>(null);
  const [creditAmount, setCreditAmount] = useState<string>("");
  const [creditNote, setCreditNote] = useState<string>("");
  const [creditMode, setCreditMode] = useState<"ADD" | "REMOVE">("ADD");

  // computador: estados só de tela
  const [dView, setDView] = useState<"list" | "form">("list");
  const [dStep, setDStep] = useState(1);
  const [dNotice, setDNotice] = useState("");
  const [dStatus, setDStatus] = useState<"" | "active" | "inactive">("");
  const [dCity, setDCity] = useState("");
  const [dUf, setDUf] = useState("");
  const [dPage, setDPage] = useState(1);
  const [dMenuId, setDMenuId] = useState<string | null>(null);
  const [dMenuPos, setDMenuPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 0 });
  const [dOpenCnpj, setDOpenCnpj] = useState(false);
  const [dOpenInt, setDOpenInt] = useState(false);
  const [dPendingSave, setDPendingSave] = useState(false);
  // depois de salvar no computador: se deu certo (formulário limpo, sem aviso), volta para a lista
  useEffect(() => {
    if (!dPendingSave || working) return;
    setDPendingSave(false);
    if (!msg && !editingId && !name) {
      setDView("list");
      setDNotice("Loja salva com sucesso.");
      window.scrollTo(0, 0);
    }
  }, [dPendingSave, working, msg, editingId, name]);

  async function requireAuth() {
    const { data } = await supabase.auth.getUser();
    if (!data?.user) {
      router.push("/login");
      return false;
    }
    return true;
  }

  async function loadBalances(storeIds: string[]) {
    if (storeIds.length === 0) {
      setBalancesByStore({});
      return;
    }

    const { data, error } = await supabase
      .from("v_store_credit_balance")
      .select("store_id,balance")
      .in("store_id", storeIds);

    if (error) {
      console.warn("loadBalances error:", error);
      return;
    }

    const map: Record<string, number> = {};
    (data ?? []).forEach((r: any) => {
      map[String(r.store_id)] = Number(r.balance ?? 0);
    });
    setBalancesByStore(map);
  }

  async function loadStores() {
    setMsg("");
    const ok = await requireAuth();
    if (!ok) return;

    const baseSelect = "id,name,city,state,active,freight_fee,code";
    const fullSelect =
      "id,name,city,state,active,freight_fee,code,legal_name,cnpj,address_zip,address_street,address_number,address_complement,address_neighborhood,ie,email_nf,phone_nf,billing_email,billing_phone,asaas_customer_id,default_payment_method,default_payment_days,credit_card_provider,ecletica_cod_loja";

    let data: any[] | null = null;

    const first = await supabase.from("stores").select(fullSelect).order("name", { ascending: true });

    if (first.error) {
      console.warn("loadStores fullSelect error:", first.error);

      const fallback = await supabase.from("stores").select(baseSelect).order("name", { ascending: true });

      if (fallback.error) {
        setMsg(formatSbError("Falha ao carregar stores.", fallback.error));
        setStores([]);
        return;
      }

      data = (fallback.data ?? []).map((s: any) => ({
        ...s,
        legal_name: null,
        cnpj: null,
        address_zip: null,
        address_street: null,
        address_number: null,
        address_complement: null,
        address_neighborhood: null,
        ie: null,
        email_nf: null,
        phone_nf: null,
        billing_email: null,
        billing_phone: null,
        asaas_customer_id: null,
        default_payment_method: null,
        default_payment_days: null,
        credit_card_provider: null,
      }));
    } else {
      data = first.data ?? [];
    }

    const rows = (data ?? []) as StoreRow[];
    setStores(rows);
    await loadBalances(rows.map((s) => s.id));
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      await loadStores();
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!qq) return stores;

    return stores.filter((s) => {
      const blob = `${s.name} ${s.legal_name ?? ""} ${s.cnpj ?? ""} ${s.address_street ?? ""} ${
        s.address_neighborhood ?? ""
      } ${s.address_zip ?? ""} ${s.city ?? ""} ${s.state ?? ""} ${s.code ?? ""} ${s.ie ?? ""} ${
        s.email_nf ?? ""
      } ${s.phone_nf ?? ""} ${s.billing_email ?? ""} ${s.billing_phone ?? ""} ${
        s.asaas_customer_id ?? ""
      } ${s.id}`.toLowerCase();

      return blob.includes(qq);
    });
  }, [stores, q]);

  const summary = useMemo(() => {
    return {
      total: stores.length,
      active: stores.filter((s) => s.active ?? true).length,
      inactive: stores.filter((s) => !(s.active ?? true)).length,
      totalCredit: Object.values(balancesByStore).reduce((acc, v) => acc + (Number(v) || 0), 0),
    };
  }, [stores, balancesByStore]);

  function resetConsultationExtras() {
    setTradeName("");
    setCompanyStatus("");
    setCompanyFounded("");
    setCompanyNature("");
    setCompanySize("");
    setCompanyEquity("");
    setMainCnae("");
    setSecondaryCnaes("");
    setSimplesText("");
    setRegistrationsText("");
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setCity("");
    setStateUf("");
    setActive(true);
    setFreightFee("");

    setLegalName("");
    setCnpj("");
    setZip("");
    setStreet("");
    setNumberAddr("");
    setComplement("");
    setNeighborhood("");

    setIe("");
    setEmailNf("");
    setPhoneNf("");

    setBillingEmail("");
    setBillingPhone("");
    setAsaasCustomerId("");
    setEcleticaCodLoja("");

    setDefaultPaymentMethod("");
    setDefaultPaymentDays("");
    setStorePaymentMethods(new Set());
    setCreditCardProvider("ASAAS");

    resetConsultationExtras();
  }

  async function startEdit(s: StoreRow) {
    setEditingId(s.id);
    setName(s.name ?? "");
    setCity(s.city ?? "");
    setStateUf((s.state ?? "").toUpperCase());
    setActive(s.active ?? true);
    setFreightFee(s.freight_fee != null ? String(s.freight_fee) : "");
    setMsg("");

    setLegalName(s.legal_name ?? "");
    setCnpj(s.cnpj ?? "");
    setZip(s.address_zip ?? "");
    setStreet(s.address_street ?? "");
    setNumberAddr(s.address_number ?? "");
    setComplement(s.address_complement ?? "");
    setNeighborhood(s.address_neighborhood ?? "");

    setIe(s.ie ?? "");
    setEmailNf(s.email_nf ?? "");
    setPhoneNf(s.phone_nf ?? "");

    setBillingEmail(s.billing_email ?? "");
    setBillingPhone(s.billing_phone ?? "");
    setAsaasCustomerId(s.asaas_customer_id ?? "");
    setEcleticaCodLoja(s.ecletica_cod_loja ?? "");

    setDefaultPaymentMethod((s.default_payment_method ?? "") as any);
    setDefaultPaymentDays(s.default_payment_days != null ? String(s.default_payment_days) : "");
    setCreditCardProvider((s.credit_card_provider ?? "ASAAS") as "ASAAS" | "MERCADOPAGO");

    resetConsultationExtras();

    // Carrega formas de pagamento da loja
    const { data: pmData } = await supabase
      .from("store_payment_methods")
      .select("payment_method")
      .eq("store_id", s.id)
      .eq("enabled", true);

    const validValues = new Set(STORE_PM_OPTIONS.map((o) => o.value as string));
    const enabled = new Set<StorePMValue>(
      (pmData ?? [])
        .map((r: any) => String(r.payment_method) as StorePMValue)
        .filter((v) => validValues.has(v))
    );
    setStorePaymentMethods(enabled);
  }

  async function fillFromCNPJ() {
    setMsg("");

    const normalizedCnpj = normalizeCNPJ(cnpj);
    if (normalizedCnpj.length !== 14) {
      setMsg("CNPJ inválido. Informe 14 dígitos.");
      return;
    }

    try {
      setFillingCnpj(true);

      const resp = await fetch(`/api/cnpja/${normalizedCnpj}`, {
        method: "GET",
        cache: "no-store",
      });

      const data = (await resp.json()) as CnpjaResponse;

      if (!resp.ok || !data.ok) {
        setMsg(data?.message || "Não foi possível consultar o CNPJ.");
        return;
      }

      setLegalName(data.company?.name ?? "");
      setName(data.company?.alias ?? data.company?.name ?? "");
      setCnpj(normalizedCnpj);
      setZip(data.address?.zip ?? "");
      setStreet(data.address?.street ?? "");
      setNumberAddr(data.address?.number ?? "");
      setComplement(data.address?.details ?? "");
      setNeighborhood(data.address?.district ?? "");
      setCity(data.address?.city ?? "");
      setStateUf((data.address?.state ?? "").toUpperCase());

      const ieFromRegistrations =
        data.registrations?.find((x) => x?.state?.toUpperCase() === (data.address?.state ?? "").toUpperCase())?.number ??
        data.registrations?.find((x) => !!x?.number)?.number ??
        "";

      setIe(ieFromRegistrations || "");
      setEmailNf(data.emails?.[0] ?? "");
      setPhoneNf(data.phones?.[0] ?? "");

      setBillingEmail(data.emails?.[0] ?? "");
      setBillingPhone(data.phones?.[0] ?? "");

      setTradeName(data.company?.alias ?? "");
      setCompanyStatus(data.company?.status ?? "");
      setCompanyFounded(data.company?.founded ?? "");
      setCompanyNature(data.company?.nature ?? "");
      setCompanySize(data.company?.size ?? "");
      setCompanyEquity(
        data.company?.equity != null && Number.isFinite(Number(data.company.equity))
          ? money(Number(data.company.equity))
          : ""
      );
      setMainCnae(data.activity?.main ? [data.activity.main.code, data.activity.main.text].filter(Boolean).join(" - ") : "");
      setSecondaryCnaes(
        Array.isArray(data.activity?.secondary)
          ? data.activity.secondary
              .map((x) => [x.code, x.text].filter(Boolean).join(" - "))
              .filter(Boolean)
              .join(" | ")
          : ""
      );
      setSimplesText(
        data.tax?.simples
          ? `Optante: ${data.tax.simples.opted ? "Sim" : "Não"}${
              data.tax.simples.since ? ` • Desde: ${data.tax.simples.since}` : ""
            }`
          : ""
      );
      setRegistrationsText(
        Array.isArray(data.registrations)
          ? data.registrations
              .map((x) =>
                [
                  x.state ?? "",
                  x.number ?? "",
                  x.enabled == null ? "" : x.enabled ? "Habilitada" : "Desabilitada",
                ]
                  .filter(Boolean)
                  .join(" - ")
              )
              .filter(Boolean)
              .join(" | ")
          : ""
      );

      setMsg("Dados do CNPJ atualizados e reaplicados no formulário.");
    } catch (error: any) {
      setMsg(error?.message || "Erro ao consultar o CNPJ.");
    } finally {
      setFillingCnpj(false);
    }
  }

  async function saveStore() {
    setMsg("");
    setWorking(true);

    const nm = name.trim();
    if (!nm) {
      setWorking(false);
      setMsg("Preencha o nome da loja.");
      return;
    }

    const ln = legalName.trim();
    if (!ln) {
      setWorking(false);
      setMsg("Preencha a Razão Social.");
      return;
    }

    const cnpjNorm = normalizeCNPJ(cnpj);
    if (cnpjNorm.length !== 14) {
      setWorking(false);
      setMsg("CNPJ inválido. Informe 14 dígitos.");
      return;
    }

    const zipNorm = normalizeCEP(zip);
    if (zipNorm.length !== 8) {
      setWorking(false);
      setMsg("CEP inválido. Informe 8 dígitos.");
      return;
    }

    const st = street.trim();
    if (!st) {
      setWorking(false);
      setMsg("Preencha o Logradouro.");
      return;
    }

    const num = numberAddr.trim();
    if (!num) {
      setWorking(false);
      setMsg("Preencha o número do endereço.");
      return;
    }

    const neigh = neighborhood.trim();
    if (!neigh) {
      setWorking(false);
      setMsg("Preencha o bairro.");
      return;
    }

    const ct = city.trim();
    if (!ct) {
      setWorking(false);
      setMsg("Preencha a cidade.");
      return;
    }

    const uf = stateUf.trim().toUpperCase();
    if (uf.length !== 2) {
      setWorking(false);
      setMsg("UF inválida. Use 2 letras.");
      return;
    }

    let ff: number | null = null;
    if (freightFee.trim() !== "") {
      const parsed = parseAmountBR(freightFee);
      if (Number.isNaN(parsed) || parsed < 0) {
        setWorking(false);
        setMsg("Frete inválido. Use número válido.");
        return;
      }
      ff = parsed;
    }

    const payload: any = {
      name: nm,
      legal_name: ln,
      cnpj: cnpjNorm,
      address_zip: zipNorm,
      address_street: st,
      address_number: num,
      address_complement: complement.trim() || null,
      address_neighborhood: neigh,
      city: ct || null,
      state: uf || null,
      active: !!active,
      freight_fee: ff,

      ie: (ie || "").trim() || null,
      email_nf: (emailNf || "").trim() || null,
      phone_nf: (phoneNf || "").trim() || null,

      billing_email: (billingEmail || "").trim() || null,
      billing_phone: (billingPhone || "").trim() || null,
      asaas_customer_id: (asaasCustomerId || "").trim() || null,
      ecletica_cod_loja: (ecleticaCodLoja || "").trim() || null,

      default_payment_method: (defaultPaymentMethod || null) as "PIX" | "CARTAO" | "BOLETO" | null,
      default_payment_days: defaultPaymentDays.trim() !== "" ? Number(defaultPaymentDays) : null,
      credit_card_provider: creditCardProvider,
    };

    let savedStoreId: string | null = editingId;

    if (editingId) {
      const { error } = await supabase.from("stores").update(payload).eq("id", editingId);
      if (error) {
        setWorking(false);
        setMsg(formatSbError("Falha ao atualizar loja.", error));
        return;
      }
    } else {
      const { data: inserted, error } = await supabase
        .from("stores")
        .insert(payload)
        .select("id")
        .single();
      if (error) {
        setWorking(false);
        setMsg(formatSbError("Falha ao criar loja.", error));
        return;
      }
      savedStoreId = (inserted as any)?.id ?? null;
    }

    // Salva formas de pagamento (store_payment_methods)
    if (savedStoreId) {
      // Remove todos os métodos existentes da loja
      const { error: delError } = await supabase
        .from("store_payment_methods")
        .delete()
        .eq("store_id", savedStoreId);

      if (delError) {
        console.warn("Aviso: não foi possível limpar store_payment_methods:", delError.message);
      }

      // Insere os métodos selecionados
      const selectedOptions = STORE_PM_OPTIONS.filter((opt) =>
        storePaymentMethods.has(opt.value)
      );

      if (selectedOptions.length > 0) {
        const methodRows = selectedOptions.map((opt, idx) => ({
          store_id: savedStoreId,
          payment_method: opt.value,
          enabled: true,
          fee_percent: opt.feePercent,
          is_default: idx === 0,
          requires_payment_before_submit: opt.value === "CREDIT_CARD_ONLINE",
        }));

        const { error: insError } = await supabase
          .from("store_payment_methods")
          .insert(methodRows);

        if (insError) {
          setWorking(false);
          setMsg(formatSbError("Loja salva, mas falha ao salvar formas de pagamento.", insError));
          await loadStores();
          return;
        }
      }
    }

    setWorking(false);
    resetForm();
    await loadStores();
  }

  async function toggleActive(s: StoreRow) {
    setMsg("");
    setWorking(true);

    const { error } = await supabase
      .from("stores")
      .update({ active: !(s.active ?? true) })
      .eq("id", s.id);

    if (error) {
      setWorking(false);
      setMsg(formatSbError("Falha ao ativar/desativar loja.", error));
      return;
    }

    setWorking(false);
    await loadStores();
  }

  function openCredit(s: StoreRow) {
    setCreditStoreId(s.id);
    setCreditAmount("");
    setCreditNote("");
    setCreditMode("ADD");
    setMsg("");
  }

  function closeCredit() {
    setCreditStoreId(null);
    setCreditAmount("");
    setCreditNote("");
    setCreditMode("ADD");
  }

  async function applyCredit() {
    if (!creditStoreId) return;

    setMsg("");
    setWorking(true);

    const amt = parseAmountBR(creditAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      setWorking(false);
      setMsg("Informe um valor válido maior que zero.");
      return;
    }

    const currentBal = balancesByStore[creditStoreId] ?? 0;
    if (creditMode === "REMOVE" && amt > currentBal) {
      setWorking(false);
      setMsg(`Saldo insuficiente. Saldo atual: ${money(currentBal)}`);
      return;
    }

    if (creditMode === "ADD") {
      const { error } = await supabase.rpc("add_store_credit", {
        p_store_id: creditStoreId,
        p_amount: amt,
        p_note: creditNote.trim() || null,
      });

      if (error) {
        setWorking(false);
        setMsg(formatSbError("Falha ao adicionar crédito (RPC add_store_credit).", error));
        return;
      }
    } else {
      const { error } = await supabase.rpc("remove_store_credit", {
        p_store_id: creditStoreId,
        p_amount: amt,
        p_note: creditNote.trim() || null,
      });

      if (error) {
        setWorking(false);
        setMsg(formatSbError("Falha ao remover crédito (RPC remove_store_credit).", error));
        return;
      }
    }

    setWorking(false);
    closeCredit();
    await loadStores();
  }

  const creditStore = creditStoreId ? stores.find((s) => s.id === creditStoreId) : null;
  const creditBalance = creditStoreId ? balancesByStore[creditStoreId] ?? 0 : 0;

  const previewAfter = useMemo(() => {
    const amt = parseAmountBR(creditAmount);
    if (!creditStoreId || Number.isNaN(amt) || amt <= 0) return creditBalance;
    return creditMode === "ADD" ? creditBalance + amt : Math.max(creditBalance - amt, 0);
  }, [creditStoreId, creditAmount, creditMode, creditBalance]);

  function exportXLS() {
    const rows = stores
      .filter((s) => s.cnpj || s.legal_name)
      .map((s) => ({
        "Razão Social": s.legal_name ?? "",
        "CNPJ": formatCNPJ(s.cnpj),
        "Nome Fantasia": s.name,
        "Cidade/UF": [s.city, s.state].filter(Boolean).join("/"),
      }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [{ wch: 50 }, { wch: 20 }, { wch: 40 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Lojas");
    XLSX.writeFile(wb, "franqueados.xlsx");
  }

  // ---------- computador ----------
  const D_PAGE_SIZE = 10;
  const dStoreIconPath = <><path d="M4 9l1.5-5h13L20 9" /><path d="M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 2 3s2-1.3 2-3c0 1.7 1.3 3 3 3s3-1.3 3-3" /><path d="M5 12v8h14v-8" /><path d="M10 20v-5h4v5" /></>;
  const dSelectCls = "h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-[16px] text-slate-800 outline-none focus:border-cyan-500";
  const dInputCls = "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-500";
  const dCardCls = "rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_4px_18px_rgba(15,23,42,0.05)]";
  const dCities = Array.from(new Set(stores.map((s) => (s.city ?? "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const dUfs = Array.from(new Set(stores.map((s) => (s.state ?? "").trim().toUpperCase()).filter(Boolean))).sort();
  const dList = filtered.filter((s) => {
    const on = s.active ?? true;
    if (dStatus === "active" && !on) return false;
    if (dStatus === "inactive" && on) return false;
    if (dCity && (s.city ?? "").trim() !== dCity) return false;
    if (dUf && (s.state ?? "").trim().toUpperCase() !== dUf) return false;
    return true;
  });
  const dPages = Math.max(1, Math.ceil(dList.length / D_PAGE_SIZE));
  const dPageSafe = Math.min(dPage, dPages);
  const dPageRows = dList.slice((dPageSafe - 1) * D_PAGE_SIZE, dPageSafe * D_PAGE_SIZE);

  function dNew() {
    resetForm();
    setMsg("");
    setDNotice("");
    setDStep(1);
    setDOpenCnpj(false);
    setDOpenInt(false);
    setDView("form");
    window.scrollTo(0, 0);
  }
  function dEdit(s: StoreRow) {
    setDNotice("");
    startEdit(s);
    setDStep(1);
    setDOpenCnpj(false);
    setDOpenInt(!!(s.asaas_customer_id || s.ecletica_cod_loja));
    setDView("form");
    window.scrollTo(0, 0);
  }
  function dBack() {
    resetForm();
    setMsg("");
    setDView("list");
  }
  function dSave() {
    setDNotice("");
    setDPendingSave(true);
    saveStore();
  }

  return (
    <>
    {/* ===================== CELULAR (layout atual) ===================== */}
    <div className="space-y-6 md:hidden">
      <PageHeader
        title="Lojas"
        subtitle="Cadastre, consulte CNPJ, edite e administre os dados comerciais, fiscais e financeiros das unidades."
        right={
          <div className="flex flex-wrap gap-2">
            <SecondaryActionButton onClick={exportXLS}>
              Exportar XLS
            </SecondaryActionButton>
            <SecondaryActionButton onClick={() => router.push("/adm/financeiro")}>
              Financeiro
            </SecondaryActionButton>
            <SecondaryActionButton onClick={loadStores} disabled={working || loading}>
              Atualizar
            </SecondaryActionButton>
          </div>
        }
      />

      {msg ? (
        <Card>
          <div className="text-sm text-red-600 whitespace-pre-wrap">{msg}</div>
        </Card>
      ) : null}

      <div className="rounded-[30px] border border-slate-200 bg-[linear-gradient(180deg,#fbfdff_0%,#f6fafc_100%)] p-5 shadow-sm md:p-6">
        <SectionTitle
          title="Visão geral"
          subtitle="Resumo das lojas e do crédito pré-pago"
        />

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total de lojas" value={summary.total} />
          <StatCard label="Lojas ativas" value={summary.active} />
          <StatCard label="Lojas inativas" value={summary.inactive} />
          <StatCard label="Crédito total" value={money(summary.totalCredit)} />
        </div>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="rounded-[30px] border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <SectionTitle
              title={editingId ? "Editar loja" : "Nova loja"}
              subtitle={
                editingId
                  ? "Atualize os dados da unidade selecionada"
                  : "Preencha os dados da loja. Você pode consultar o CNPJ para reaplicar automaticamente os dados."
              }
              right={
                <div className="flex flex-wrap gap-2">
                  <SecondaryActionButton onClick={resetForm} disabled={working || fillingCnpj}>
                    Limpar
                  </SecondaryActionButton>

                  <PrimaryActionButton onClick={saveStore} disabled={working || fillingCnpj}>
                    {working ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar loja"}
                  </PrimaryActionButton>
                </div>
              }
            />

            <div className="mt-6 space-y-5">
              <FormSection
                title="Consulta automática por CNPJ"
                subtitle="Ao consultar, os campos do formulário serão preenchidos novamente com os dados mais atuais retornados pela CNPJA."
              >
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_220px]">
                  <Input
                    label="CNPJ"
                    value={cnpj}
                    onChange={setCnpj}
                    placeholder="Somente números"
                  />

                  <div className="flex items-end">
                    <PrimaryActionButton onClick={fillFromCNPJ} disabled={fillingCnpj || working} fullWidth>
                      {fillingCnpj ? "Consultando..." : "Preencher pelo CNPJ"}
                    </PrimaryActionButton>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <ReadOnlyField label="Nome fantasia consultado" value={tradeName || "-"} />
                  <ReadOnlyField label="Situação cadastral" value={companyStatus || "-"} />
                  <ReadOnlyField label="Abertura" value={companyFounded || "-"} />
                  <ReadOnlyField label="Porte" value={companySize || "-"} />
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <ReadOnlyField label="Natureza jurídica" value={companyNature || "-"} />
                  <ReadOnlyField label="Capital social" value={companyEquity || "-"} />
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <ReadOnlyField label="CNAE principal" value={mainCnae || "-"} />
                  <ReadOnlyField label="Simples / enquadramento" value={simplesText || "-"} />
                </div>

                <div className="mt-3 grid gap-3">
                  <ReadOnlyField label="CNAEs secundários" value={secondaryCnaes || "-"} />
                  <ReadOnlyField label="Inscrições estaduais encontradas" value={registrationsText || "-"} />
                </div>
              </FormSection>

              <FormSection
                title="Identificação da loja"
                subtitle="Dados principais do cadastro interno"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Nome da loja"
                    value={name}
                    onChange={setName}
                    placeholder="Ex.: Loja Shopping Cidade"
                  />

                  <Input
                    label="Razão social"
                    value={legalName}
                    onChange={setLegalName}
                    placeholder="Ex.: Minha Empresa LTDA"
                  />
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <Input
                    label="Cidade"
                    value={city}
                    onChange={setCity}
                    placeholder="Ex.: Belo Horizonte"
                  />
                  <Input
                    label="UF"
                    value={stateUf}
                    onChange={(v) => setStateUf(v.toUpperCase())}
                    placeholder="MG"
                    maxLength={2}
                  />
                  <Input
                    label="Frete padrão"
                    value={freightFee}
                    onChange={setFreightFee}
                    placeholder="Ex.: 65,00"
                  />
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Select
                    label="Ativa?"
                    value={active ? "true" : "false"}
                    onChange={(v) => setActive(v === "true")}
                    options={[
                      { value: "true", label: "Sim" },
                      { value: "false", label: "Não" },
                    ]}
                  />

                  <Input
                    label="Asaas customer id"
                    value={asaasCustomerId}
                    onChange={setAsaasCustomerId}
                    placeholder="Será preenchido pelo sistema quando existir"
                  />

                  <Input
                    label="Código Eclética (cod_loja)"
                    value={ecleticaCodLoja}
                    onChange={setEcleticaCodLoja}
                    placeholder="Ex: 3 — código da loja no sistema Eclética"
                  />
                </div>
              </FormSection>

              <FormSection
                title="Endereço"
                subtitle="Endereço fiscal e operacional da loja"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="CEP"
                    value={zip}
                    onChange={setZip}
                    placeholder="Somente números"
                  />
                  <Input
                    label="Bairro"
                    value={neighborhood}
                    onChange={setNeighborhood}
                    placeholder="Ex.: Centro"
                  />
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <div className="md:col-span-2">
                    <Input
                      label="Logradouro"
                      value={street}
                      onChange={setStreet}
                      placeholder="Rua / Avenida / etc."
                    />
                  </div>

                  <Input
                    label="Número"
                    value={numberAddr}
                    onChange={setNumberAddr}
                    placeholder="Ex.: 123"
                  />
                </div>

                <div className="mt-4">
                  <Input
                    label="Complemento"
                    value={complement}
                    onChange={setComplement}
                    placeholder="Opcional"
                  />
                </div>
              </FormSection>

              <FormSection
                title="Dados fiscais"
                subtitle="Informações usadas em emissão e conferência fiscal"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Inscrição Estadual"
                    value={ie}
                    onChange={setIe}
                    placeholder="IE"
                  />
                  <Input
                    label="CNPJ"
                    value={cnpj}
                    onChange={setCnpj}
                    placeholder="Somente números"
                  />
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Input
                    label="Email NFe"
                    value={emailNf}
                    onChange={setEmailNf}
                    placeholder="financeiro@loja.com"
                    inputMode="email"
                  />
                  <Input
                    label="Telefone NFe"
                    value={phoneNf}
                    onChange={setPhoneNf}
                    placeholder="(xx) xxxxx-xxxx"
                  />
                </div>
              </FormSection>

              <FormSection
                title="Cobrança"
                subtitle="Contatos de financeiro e cobrança da unidade"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Email cobrança"
                    value={billingEmail}
                    onChange={setBillingEmail}
                    placeholder="financeiro@loja.com"
                    inputMode="email"
                  />
                  <Input
                    label="Telefone cobrança"
                    value={billingPhone}
                    onChange={setBillingPhone}
                    placeholder="(xx) xxxxx-xxxx"
                  />
                  <Select
                    label="Forma de pagamento padrão (legado)"
                    value={defaultPaymentMethod}
                    onChange={(v) => setDefaultPaymentMethod(v as any)}
                    options={[
                      { value: "", label: "Nenhuma" },
                      { value: "PIX", label: "PIX" },
                      { value: "CARTAO", label: "Cartão" },
                      { value: "BOLETO", label: "Boleto" },
                    ]}
                  />
                  <Input
                    label="Prazo de pagamento padrão (dias)"
                    value={defaultPaymentDays}
                    onChange={setDefaultPaymentDays}
                    placeholder="Ex.: 7"
                    type="number"
                  />
                </div>
              </FormSection>

              <FormSection
                title="Formas de pagamento disponíveis"
                subtitle="Selecione as opções de pagamento que esta unidade poderá utilizar ao fechar um pedido. O acréscimo percentual é aplicado automaticamente sobre o total do pedido."
              >
                <div className="grid gap-3">
                  {STORE_PM_OPTIONS.map((opt) => {
                    const checked = storePaymentMethods.has(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className={[
                          "flex cursor-pointer items-center gap-3 rounded-[16px] border px-4 py-3 transition select-none",
                          checked
                            ? "border-cyan-300 bg-cyan-50"
                            : "border-slate-200 bg-white hover:bg-slate-50",
                        ].join(" ")}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setStorePaymentMethods((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(opt.value);
                              else next.delete(opt.value);
                              return next;
                            });
                          }}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 accent-cyan-600"
                        />
                        <div className="flex flex-1 items-center justify-between gap-2 min-w-0">
                          <span
                            className={[
                              "text-sm font-semibold",
                              checked ? "text-cyan-800" : "text-slate-900",
                            ].join(" ")}
                          >
                            {opt.label}
                          </span>
                          {opt.feePercent > 0 ? (
                            <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              +{opt.feePercent}%
                            </span>
                          ) : null}
                        </div>
                      </label>
                    );
                  })}
                </div>

                {storePaymentMethods.has("CREDIT_CARD_ONLINE") ? (
                  <div className="mt-4 space-y-3">
                    <Select
                      label="Provedor do cartão de crédito online"
                      value={creditCardProvider}
                      onChange={(v) => setCreditCardProvider(v as "ASAAS" | "MERCADOPAGO")}
                      options={[
                        { value: "ASAAS", label: "Asaas" },
                        { value: "MERCADOPAGO", label: "Mercado Pago" },
                      ]}
                    />
                    <div className="rounded-[14px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <b>Cartão de crédito online ativo:</b> será cobrado <b>+4,25%</b> sobre o valor total do pedido. Provedor selecionado: <b>{creditCardProvider === "MERCADOPAGO" ? "Mercado Pago" : "Asaas"}</b>. O acréscimo é exibido claramente para o franqueado na tela de confirmação.
                    </div>
                  </div>
                ) : null}
              </FormSection>

              {editingId ? (
                <div className="rounded-[18px] border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                  ID da loja: <span className="font-mono">{editingId}</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-[30px] border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <SectionTitle
              title="Lista de lojas"
              subtitle="Busque, edite, ative/desative e gerencie crédito por unidade"
            />

            <div className="mt-6">
              <Input
                label="Buscar"
                value={q}
                onChange={setQ}
                placeholder="Nome, razão social, CNPJ, cidade, UF, endereço..."
              />
            </div>

            <div className="mt-6 space-y-4">
              {loading ? <EmptyState text="Carregando lojas..." /> : null}

              {!loading && filtered.length === 0 ? (
                <EmptyState text="Nenhuma loja encontrada." />
              ) : null}

              {!loading && filtered.length > 0
                ? filtered.map((s) => {
                    const bal = balancesByStore[s.id] ?? 0;

                    return (
                      <div
                        key={s.id}
                        className="rounded-[28px] border border-slate-200 bg-white p-4 shadow-sm md:p-5"
                      >
                        <div className="flex flex-col gap-4">
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="truncate text-base font-semibold text-slate-900">
                                  {s.name}
                                </div>
                                <Badge tone={s.active ? "green" : "red"}>
                                  {s.active ? "Ativa" : "Inativa"}
                                </Badge>
                                {bal > 0 ? <Badge tone="blue">Com crédito</Badge> : null}
                              </div>

                              <div className="mt-1 text-sm text-slate-500 break-all">
                                {s.legal_name ?? "-"}
                              </div>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-3 lg:w-[330px] lg:grid-cols-3">
                              <SecondaryActionButton
                                onClick={() => startEdit(s)}
                                disabled={working}
                                fullWidth
                              >
                                Editar
                              </SecondaryActionButton>

                              <PrimaryActionButton
                                onClick={() => openCredit(s)}
                                disabled={working}
                                fullWidth
                              >
                                Crédito
                              </PrimaryActionButton>

                              {s.active ? (
                                <WarnActionButton
                                  onClick={() => toggleActive(s)}
                                  disabled={working}
                                  fullWidth
                                >
                                  Desativar
                                </WarnActionButton>
                              ) : (
                                <DangerActionButton
                                  onClick={() => toggleActive(s)}
                                  disabled={working}
                                  fullWidth
                                >
                                  Ativar
                                </DangerActionButton>
                              )}
                            </div>
                          </div>

                          <div className="grid gap-4 xl:grid-cols-2">
                            <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-4">
                              <div className="space-y-3">
                                <InfoPair label="CNPJ" value={formatCNPJ(s.cnpj)} />
                                <InfoPair
                                  label="Cidade / UF"
                                  value={`${s.city ?? "-"}${s.state ? ` / ${s.state}` : ""}`}
                                />
                                <InfoPair label="CEP" value={formatCEP(s.address_zip)} />
                                <InfoPair
                                  label="Endereço"
                                  value={`${s.address_street ?? "-"}${s.address_number ? `, ${s.address_number}` : ""}`}
                                />
                                <InfoPair label="Bairro" value={s.address_neighborhood ?? "-"} />
                                <InfoPair
                                  label="Frete padrão"
                                  value={s.freight_fee != null ? money(Number(s.freight_fee)) : "-"}
                                />
                              </div>
                            </div>

                            <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-4">
                              <div className="space-y-3">
                                <InfoPair label="IE" value={s.ie ?? "-"} />
                                <InfoPair label="Email NFe" value={s.email_nf ?? "-"} />
                                <InfoPair label="Telefone NFe" value={s.phone_nf ?? "-"} />
                                <InfoPair label="Email cobrança" value={s.billing_email ?? "-"} />
                                <InfoPair label="Telefone cobrança" value={s.billing_phone ?? "-"} />
                                <InfoPair label="Crédito" value={money(bal)} />
                              </div>
                            </div>
                          </div>

                          <div className="rounded-[18px] border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                              <span>
                                Asaas customer:{" "}
                                <span className="font-mono break-all">
                                  {s.asaas_customer_id ?? "-"}
                                </span>
                              </span>
                              <span>
                                ID: <span className="font-mono break-all">{s.id}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                : null}
            </div>
          </div>
        </div>
      </div>

    </div>

    {/* ===================== COMPUTADOR (layout novo) ===================== */}
    <div className="hidden md:block">
      {dView === "list" ? (
        <>
          {/* título + ações */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-slate-900">Lojas</h1>
              <div className="text-[16px] text-slate-500">Gerencie cadastros, pagamentos e créditos por unidade.</div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button type="button" onClick={loadStores} disabled={working || loading} title="Atualizar"
                className="grid h-12 w-12 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={["h-5 w-5", loading ? "animate-spin" : ""].join(" ")}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
              </button>
              <button type="button" onClick={exportXLS}
                className="flex h-12 items-center gap-2 rounded-xl border-2 border-cyan-600 bg-white px-5 text-[16px] font-semibold text-cyan-700 hover:bg-cyan-50">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M4 20h16" /></svg>
                Exportar
              </button>
              <button type="button" onClick={dNew}
                className="flex h-12 items-center gap-2 rounded-xl bg-cyan-600 px-5 text-[16px] font-semibold text-white shadow-[0_8px_20px_rgba(8,145,178,0.25)] hover:bg-cyan-700">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M12 5v14M5 12h14" /></svg>
                Nova loja
              </button>
            </div>
          </div>

          {dNotice ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[15px] text-emerald-800">{dNotice}</div> : null}
          {msg ? <div className="mt-4 whitespace-pre-wrap rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-700">{msg}</div> : null}

          {/* indicadores */}
          <div className="mt-6 grid grid-cols-3 gap-4">
            {[
              { label: "Total de lojas", value: summary.total, sub: `Crédito total: ${money(summary.totalCredit)}`, box: "bg-cyan-50 text-cyan-700", icon: dStoreIconPath },
              { label: "Ativas", value: summary.active, sub: "", box: "bg-emerald-50 text-emerald-600", icon: <><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></> },
              { label: "Inativas", value: summary.inactive, sub: "", box: "bg-slate-100 text-slate-600", icon: <><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></> },
            ].map((k) => (
              <div key={k.label} className="flex items-center gap-4 rounded-2xl border border-slate-100 bg-white px-5 py-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
                <div className={["grid h-14 w-14 shrink-0 place-items-center rounded-2xl", k.box].join(" ")}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">{k.icon}</svg>
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-slate-700">{k.label}</div>
                  <div className="text-[30px] font-extrabold leading-tight text-slate-900">{loading ? "…" : k.value}</div>
                  {k.sub ? <div className="truncate text-[13px] text-slate-500">{k.sub}</div> : null}
                </div>
              </div>
            ))}
          </div>

          {/* filtros + tabela */}
          <div className="mt-6 rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.06)]">
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.1fr)_120px] gap-3">
              <label className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-slate-500 focus-within:border-cyan-500">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5 shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5l-4.5-4.5" /></svg>
                <input value={q} onChange={(e) => { setQ(e.target.value); setDPage(1); }} placeholder="Buscar por loja, razão social ou CNPJ"
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400" />
              </label>
              <select value={dStatus} onChange={(e) => { setDStatus(e.target.value as typeof dStatus); setDPage(1); }} className={dSelectCls}>
                <option value="">Todos os status</option>
                <option value="active">Ativas</option>
                <option value="inactive">Inativas</option>
              </select>
              <select value={dCity} onChange={(e) => { setDCity(e.target.value); setDPage(1); }} className={dSelectCls}>
                <option value="">Todas as cidades</option>
                {dCities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={dUf} onChange={(e) => { setDUf(e.target.value); setDPage(1); }} className={dSelectCls}>
                <option value="">UF</option>
                {dUfs.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>

            <div className="mt-4">
              {loading ? (
                <div className="py-12 text-center text-slate-500">Carregando lojas…</div>
              ) : dList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-slate-500">Nenhuma loja encontrada.</div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] border-collapse text-[15px]">
                      <thead>
                        <tr className="bg-slate-100 text-left text-[14px] font-semibold text-slate-700">
                          <th className="rounded-l-xl px-3 py-3">Loja</th>
                          <th className="px-3 py-3">Cidade / UF</th>
                          <th className="px-3 py-3">Status</th>
                          <th className="px-3 py-3">Frete padrão</th>
                          <th className="px-3 py-3">Crédito disponível</th>
                          <th className="rounded-r-xl px-3 py-3">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dPageRows.map((s) => {
                          const bal = balancesByStore[s.id] ?? 0;
                          const isActive = s.active ?? true;
                          return (
                            <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                              <td className="px-3 py-3">
                                <button type="button" onClick={() => dEdit(s)} className="group flex items-center gap-3 text-left">
                                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">{dStoreIconPath}</svg>
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block font-bold text-slate-900 group-hover:text-cyan-700">{s.name}</span>
                                    {s.legal_name ? <span className="block text-[13px] text-slate-500">{s.legal_name}</span> : null}
                                  </span>
                                </button>
                              </td>
                              <td className="px-3 py-3 text-slate-700">{s.city || s.state ? `${s.city ?? "-"} / ${s.state ?? "-"}` : "—"}</td>
                              <td className="px-3 py-3">
                                <span className={["whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold", isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"].join(" ")}>{isActive ? "Ativa" : "Inativa"}</span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-slate-800">{s.freight_fee != null ? money(Number(s.freight_fee)) : "—"}</td>
                              <td className={["whitespace-nowrap px-3 py-3", bal > 0 ? "font-semibold text-slate-900" : "text-slate-700"].join(" ")}>{money(bal)}</td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-3">
                                  <button type="button" onClick={() => dEdit(s)} disabled={working} className="font-semibold text-cyan-700 hover:underline disabled:opacity-40">Editar</button>
                                  <span className="h-5 w-px bg-slate-200" />
                                  <button type="button" onClick={() => openCredit(s)} disabled={working} className="font-semibold text-cyan-700 hover:underline disabled:opacity-40">Crédito</button>
                                  <div className="relative">
                                    <button type="button" title="Mais ações"
                                      onClick={(e) => { const rc = e.currentTarget.getBoundingClientRect(); const below = window.innerHeight - rc.bottom - 12; setDMenuPos(below >= 160 ? { top: rc.bottom + 4, right: window.innerWidth - rc.right } : { bottom: window.innerHeight - rc.top + 4, right: window.innerWidth - rc.right }); setDMenuId((v) => (v === s.id ? null : s.id)); }}
                                      className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                                    </button>
                                    {dMenuId === s.id ? (
                                      <>
                                        <div className="fixed inset-0 z-40" onClick={() => setDMenuId(null)} onWheel={() => setDMenuId(null)} />
                                        <div className="fixed z-50 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl" style={{ top: dMenuPos.top, bottom: dMenuPos.bottom, right: dMenuPos.right }}>
                                          <button type="button" onClick={() => { setDMenuId(null); dEdit(s); }} className="block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50">Ver / editar cadastro</button>
                                          <button type="button" onClick={() => { setDMenuId(null); openCredit(s); }} className="block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 hover:bg-slate-50">Lançar crédito</button>
                                          <button type="button" disabled={working} onClick={() => { setDMenuId(null); toggleActive(s); }}
                                            className={["block w-full px-4 py-2.5 text-left text-[15px] hover:bg-slate-50 disabled:opacity-40", isActive ? "text-amber-700" : "text-emerald-700"].join(" ")}>
                                            {isActive ? "Desativar loja" : "Ativar loja"}
                                          </button>
                                        </div>
                                      </>
                                    ) : null}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* paginação */}
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <div className="text-[15px] text-slate-600">
                      Exibindo {Math.min((dPageSafe - 1) * D_PAGE_SIZE + 1, dList.length)}–{Math.min(dPageSafe * D_PAGE_SIZE, dList.length)} de {dList.length} {dList.length === 1 ? "loja" : "lojas"}
                    </div>
                    {dPages > 1 ? (
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setDPage(Math.max(1, dPageSafe - 1))} disabled={dPageSafe === 1}
                          className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">‹</button>
                        {Array.from({ length: dPages }, (_, i) => i + 1)
                          .filter((n) => n === 1 || n === dPages || Math.abs(n - dPageSafe) <= 1)
                          .map((n, i, arr) => (
                            <span key={n} className="flex items-center gap-2">
                              {i > 0 && n - arr[i - 1] > 1 ? <span className="text-slate-400">…</span> : null}
                              <button type="button" onClick={() => setDPage(n)}
                                className={["grid h-10 min-w-10 place-items-center rounded-xl border px-2 text-[15px] font-semibold", n === dPageSafe ? "border-cyan-600 bg-cyan-600 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"].join(" ")}>{n}</button>
                            </span>
                          ))}
                        <button type="button" onClick={() => setDPage(Math.min(dPages, dPageSafe + 1))} disabled={dPageSafe >= dPages}
                          className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">›</button>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="mt-3 text-[13px] text-slate-500">Clique na loja para consultar o cadastro completo.</div>
        </>
      ) : (
        <>
          {/* ===== cadastro / edição em etapas ===== */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-slate-900">{editingId ? "Editar loja" : "Cadastrar nova loja"}</h1>
              <div className="text-[16px] text-slate-500">{editingId ? `${name || "Loja"} · ajuste os dados por etapa.` : "Organize os dados da unidade em poucas etapas."}</div>
            </div>
            <button type="button" onClick={dBack} className="mt-2 flex items-center gap-2 text-[16px] font-semibold text-cyan-700 hover:underline">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></svg>
              Voltar para lojas
            </button>
          </div>

          {/* etapas */}
          <div className="mt-6 flex items-center gap-3">
            {D_STEPS.map((st, i) => {
              const n = i + 1;
              const on = dStep === n;
              return (
                <div key={st.title} className="flex min-w-0 flex-1 items-center gap-3 last:flex-none">
                  <button type="button" onClick={() => setDStep(n)}
                    className={["flex shrink-0 items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 text-[16px] transition", on ? "bg-cyan-50 font-semibold text-cyan-800" : "text-slate-700 hover:bg-slate-50"].join(" ")}>
                    <span className={["grid h-9 w-9 place-items-center rounded-full text-[15px] font-bold", on ? "bg-cyan-700 text-white" : dStep > n ? "bg-cyan-100 text-cyan-800" : "border border-slate-300 bg-white text-slate-600"].join(" ")}>{dStep > n ? "✓" : n}</span>
                    {st.title}
                  </button>
                  {n < D_STEPS.length ? <span className="h-px min-w-6 flex-1 bg-slate-200" /> : null}
                </div>
              );
            })}
          </div>

          {msg ? <div className="mt-5 whitespace-pre-wrap rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[15px] text-amber-800">{msg}</div> : null}

          <div className="mt-6 grid grid-cols-[minmax(0,1fr)_320px] items-start gap-6 pb-28">
            <div className="min-w-0 space-y-6">
              {dStep === 1 ? (
                <>
                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Consulta por CNPJ</div>
                    <div className="text-[16px] text-slate-500">Preencha os dados automaticamente e revise antes de continuar.</div>
                    <div className="mt-4 text-[15px] font-semibold text-slate-900">CNPJ <span className="text-red-500">*</span></div>
                    <div className="mt-1.5 flex gap-3">
                      <input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" className={[dInputCls, "flex-1"].join(" ")} />
                      <button type="button" onClick={fillFromCNPJ} disabled={fillingCnpj || working}
                        className="h-12 w-[220px] shrink-0 rounded-xl bg-cyan-700 text-[17px] font-semibold text-white hover:bg-cyan-800 disabled:opacity-50">
                        {fillingCnpj ? "Consultando…" : "Consultar CNPJ"}
                      </button>
                    </div>
                    <button type="button" onClick={() => document.getElementById("d-store-name")?.focus()} className="mt-3 text-[15px] font-medium text-cyan-700 underline">Preencher manualmente</button>
                  </div>

                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Identificação da loja</div>
                    <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                      <DField label="Nome da loja" req><input id="d-store-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: American Burger · Nova Lima" className={dInputCls} /></DField>
                      <DField label="Razão social" req><input value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Razão social da empresa" className={dInputCls} /></DField>
                      <DField label="Status da loja">
                        <select value={active ? "true" : "false"} onChange={(e) => setActive(e.target.value === "true")} className={dInputCls}>
                          <option value="true">Ativa</option>
                          <option value="false">Inativa</option>
                        </select>
                      </DField>
                      <DField label="Nome fantasia (consulta)"><div className={[dInputCls, "flex items-center bg-slate-50 text-slate-600"].join(" ")}>{tradeName || "—"}</div></DField>
                    </div>

                    <div className="mt-5 space-y-3">
                      <DCollapse open={dOpenCnpj} onToggle={() => setDOpenCnpj((v) => !v)} title="Dados complementares do CNPJ" sub="Situação cadastral, CNAEs e enquadramento">
                        <div className="grid grid-cols-2 gap-3">
                          <ReadOnlyField label="Situação cadastral" value={companyStatus || "-"} />
                          <ReadOnlyField label="Abertura" value={companyFounded || "-"} />
                          <ReadOnlyField label="Porte" value={companySize || "-"} />
                          <ReadOnlyField label="Natureza jurídica" value={companyNature || "-"} />
                          <ReadOnlyField label="Capital social" value={companyEquity || "-"} />
                          <ReadOnlyField label="Simples / enquadramento" value={simplesText || "-"} />
                          <div className="col-span-2"><ReadOnlyField label="CNAE principal" value={mainCnae || "-"} /></div>
                          <div className="col-span-2"><ReadOnlyField label="CNAEs secundários" value={secondaryCnaes || "-"} /></div>
                          <div className="col-span-2"><ReadOnlyField label="Inscrições estaduais encontradas" value={registrationsText || "-"} /></div>
                        </div>
                      </DCollapse>
                      <DCollapse open={dOpenInt} onToggle={() => setDOpenInt((v) => !v)} title="Integrações" sub="Asaas e código da loja no sistema Eclética">
                        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                          <DField label="Asaas customer id"><input value={asaasCustomerId} onChange={(e) => setAsaasCustomerId(e.target.value)} placeholder="Preenchido pelo sistema quando existir" className={dInputCls} /></DField>
                          <DField label="Código Eclética (cod_loja)"><input value={ecleticaCodLoja} onChange={(e) => setEcleticaCodLoja(e.target.value)} placeholder="Ex.: 3" className={dInputCls} /></DField>
                        </div>
                      </DCollapse>
                    </div>
                  </div>
                </>
              ) : null}

              {dStep === 2 ? (
                <>
                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Endereço</div>
                    <div className="text-[16px] text-slate-500">Endereço fiscal e de entrega da loja.</div>
                    <div className="mt-4 grid grid-cols-6 gap-x-6 gap-y-4">
                      <div className="col-span-2"><DField label="CEP" req><input value={zip} onChange={(e) => setZip(e.target.value)} placeholder="00000-000" className={dInputCls} /></DField></div>
                      <div className="col-span-4"><DField label="Logradouro" req><input value={street} onChange={(e) => setStreet(e.target.value)} placeholder="Rua / Avenida" className={dInputCls} /></DField></div>
                      <div className="col-span-2"><DField label="Número" req><input value={numberAddr} onChange={(e) => setNumberAddr(e.target.value)} placeholder="123" className={dInputCls} /></DField></div>
                      <div className="col-span-4"><DField label="Complemento"><input value={complement} onChange={(e) => setComplement(e.target.value)} placeholder="Opcional" className={dInputCls} /></DField></div>
                      <div className="col-span-2"><DField label="Bairro" req><input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Centro" className={dInputCls} /></DField></div>
                      <div className="col-span-3"><DField label="Cidade" req><input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Belo Horizonte" className={dInputCls} /></DField></div>
                      <div className="col-span-1"><DField label="UF" req><input value={stateUf} onChange={(e) => setStateUf(e.target.value.toUpperCase())} maxLength={2} placeholder="MG" className={dInputCls} /></DField></div>
                    </div>
                  </div>
                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Dados fiscais</div>
                    <div className="text-[16px] text-slate-500">Usados na emissão da nota fiscal.</div>
                    <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                      <DField label="CNPJ" req><input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="Somente números" className={dInputCls} /></DField>
                      <DField label="Inscrição estadual"><input value={ie} onChange={(e) => setIe(e.target.value)} placeholder="IE ou ISENTO" className={dInputCls} /></DField>
                      <DField label="E-mail NF-e"><input value={emailNf} onChange={(e) => setEmailNf(e.target.value)} inputMode="email" placeholder="financeiro@loja.com" className={dInputCls} /></DField>
                      <DField label="Telefone NF-e"><input value={phoneNf} onChange={(e) => setPhoneNf(e.target.value)} placeholder="(xx) xxxxx-xxxx" className={dInputCls} /></DField>
                    </div>
                  </div>
                </>
              ) : null}

              {dStep === 3 ? (
                <>
                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Cobrança</div>
                    <div className="text-[16px] text-slate-500">Contatos do financeiro, frete e prazos.</div>
                    <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                      <DField label="E-mail de cobrança"><input value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} inputMode="email" placeholder="financeiro@loja.com" className={dInputCls} /></DField>
                      <DField label="Telefone de cobrança"><input value={billingPhone} onChange={(e) => setBillingPhone(e.target.value)} placeholder="(xx) xxxxx-xxxx" className={dInputCls} /></DField>
                      <DField label="Frete padrão (R$)"><input value={freightFee} onChange={(e) => setFreightFee(e.target.value)} placeholder="Ex.: 65,00" className={dInputCls} /></DField>
                      <DField label="Prazo de pagamento padrão (dias)"><input type="number" value={defaultPaymentDays} onChange={(e) => setDefaultPaymentDays(e.target.value)} placeholder="Ex.: 7" className={dInputCls} /></DField>
                      <DField label="Forma de pagamento padrão (legado)">
                        <select value={defaultPaymentMethod} onChange={(e) => setDefaultPaymentMethod(e.target.value as any)} className={dInputCls}>
                          <option value="">Nenhuma</option>
                          <option value="PIX">Pix</option>
                          <option value="CARTAO">Cartão</option>
                          <option value="BOLETO">Boleto</option>
                        </select>
                      </DField>
                    </div>
                  </div>
                  <div className={dCardCls}>
                    <div className="text-[23px] font-bold text-slate-900">Formas de pagamento aceitas</div>
                    <div className="text-[16px] text-slate-500">O que a loja pode usar ao fechar um pedido. O acréscimo é aplicado sobre o total.</div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {STORE_PM_OPTIONS.map((opt) => {
                        const checked = storePaymentMethods.has(opt.value);
                        return (
                          <label key={opt.value}
                            className={["flex cursor-pointer select-none items-center gap-3 rounded-xl border px-4 py-3.5 transition", checked ? "border-cyan-300 bg-cyan-50" : "border-slate-200 bg-white hover:bg-slate-50"].join(" ")}>
                            <input type="checkbox" checked={checked}
                              onChange={(e) => {
                                setStorePaymentMethods((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(opt.value);
                                  else next.delete(opt.value);
                                  return next;
                                });
                              }}
                              className="h-5 w-5 shrink-0 rounded border-slate-300 accent-cyan-600" />
                            <span className={["flex-1 text-[16px] font-semibold", checked ? "text-cyan-800" : "text-slate-900"].join(" ")}>{opt.label}</span>
                            {opt.feePercent > 0 ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[13px] font-semibold text-amber-700">+{opt.feePercent}%</span> : null}
                          </label>
                        );
                      })}
                    </div>
                    {storePaymentMethods.has("CREDIT_CARD_ONLINE") ? (
                      <div className="mt-4 grid grid-cols-2 items-end gap-x-6 gap-y-3">
                        <DField label="Provedor do cartão de crédito online">
                          <select value={creditCardProvider} onChange={(e) => setCreditCardProvider(e.target.value as "ASAAS" | "MERCADOPAGO")} className={dInputCls}>
                            <option value="ASAAS">Asaas</option>
                            <option value="MERCADOPAGO">Mercado Pago</option>
                          </select>
                        </DField>
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
                          Cartão online: <b>+4,25%</b> sobre o total, mostrado ao franqueado na confirmação do pedido.
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}

              {dStep === 4 ? (
                <div className={dCardCls}>
                  <div className="text-[23px] font-bold text-slate-900">Revisão</div>
                  <div className="text-[16px] text-slate-500">Confira os dados antes de {editingId ? "salvar" : "cadastrar"}.</div>
                  <div className="mt-4 space-y-4">
                    {[
                      { step: 1, title: "Identificação", rows: [["Nome da loja", name], ["Razão social", legalName], ["CNPJ", formatCNPJ(cnpj)], ["Status", active ? "Ativa" : "Inativa"], ["Código Eclética", ecleticaCodLoja], ["Asaas customer id", asaasCustomerId]] },
                      { step: 2, title: "Endereço e fiscal", rows: [["Endereço", [street, numberAddr, complement].filter(Boolean).join(", ")], ["Bairro", neighborhood], ["Cidade / UF", [city, stateUf].filter(Boolean).join(" / ")], ["CEP", formatCEP(zip)], ["Inscrição estadual", ie], ["E-mail NF-e", emailNf], ["Telefone NF-e", phoneNf]] },
                      { step: 3, title: "Cobrança e pagamentos", rows: [["E-mail de cobrança", billingEmail], ["Telefone de cobrança", billingPhone], ["Frete padrão", freightFee ? `R$ ${freightFee}` : ""], ["Prazo padrão", defaultPaymentDays ? `${defaultPaymentDays} dias` : ""], ["Formas aceitas", STORE_PM_OPTIONS.filter((o) => storePaymentMethods.has(o.value)).map((o) => o.label).join(" · ")], ...(storePaymentMethods.has("CREDIT_CARD_ONLINE") ? [["Provedor do cartão", creditCardProvider === "MERCADOPAGO" ? "Mercado Pago" : "Asaas"]] : [])] },
                    ].map((sec) => (
                      <div key={sec.title} className="rounded-xl border border-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                          <div className="text-[17px] font-bold text-slate-900">{sec.title}</div>
                          <button type="button" onClick={() => setDStep(sec.step)} className="text-[15px] font-semibold text-cyan-700 hover:underline">Editar</button>
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-2 px-4 py-3 text-[15px]">
                          {sec.rows.map(([k, v]) => (
                            <div key={k} className="flex gap-2">
                              <span className="w-40 shrink-0 text-slate-500">{k}</span>
                              <span className={["min-w-0 break-words", v && v !== "-" ? "text-slate-900" : "text-slate-400"].join(" ")}>{v && v !== "-" ? v : "—"}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    {editingId ? <div className="text-[12px] text-slate-400">ID da loja: <span className="font-mono">{editingId}</span></div> : null}
                  </div>
                </div>
              ) : null}
            </div>

            {/* lateral */}
            <div className="space-y-6">
              <div className={dCardCls}>
                <div className="text-[21px] font-bold text-slate-900">Etapas do cadastro</div>
                <div className="mt-3 space-y-1">
                  {D_STEPS.map((st, i) => {
                    const n = i + 1;
                    const on = dStep === n;
                    return (
                      <button key={st.title} type="button" onClick={() => setDStep(n)}
                        className={["flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition", on ? "bg-cyan-50" : "hover:bg-slate-50"].join(" ")}>
                        <span className={["grid h-11 w-11 shrink-0 place-items-center rounded-full", on ? "text-cyan-700" : "bg-slate-50 text-slate-600"].join(" ")}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">{st.icon}</svg>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[16px] font-bold text-slate-900">{st.title}</span>
                          <span className="block text-[14px] text-slate-500">{st.sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="rounded-2xl border border-cyan-100 bg-cyan-50/70 p-5">
                <div className="flex items-start gap-3">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-7 w-7 shrink-0 text-cyan-700"><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" /></svg>
                  <div>
                    <div className="text-[19px] font-bold text-slate-900">Cadastro mais rápido</div>
                    <div className="mt-1 text-[15px] text-slate-700">Consulte o CNPJ para reduzir a digitação. Revise os dados retornados.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* barra de ações fixa */}
          <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-[272px]">
            <div className="flex items-center justify-between gap-3 py-3 pl-8 pr-24">
              <div className="text-[15px] text-slate-600"><span className="text-red-500">*</span> Campos obrigatórios</div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={dBack} disabled={working}
                  className="h-12 rounded-xl border-2 border-cyan-600 bg-white px-6 text-[16px] font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-40">Cancelar</button>
                {dStep > 1 ? (
                  <button type="button" onClick={() => setDStep(dStep - 1)} disabled={working}
                    className="h-12 rounded-xl border border-slate-300 bg-white px-5 text-[16px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Voltar</button>
                ) : null}
                {editingId && dStep < 4 ? (
                  <button type="button" onClick={dSave} disabled={working || fillingCnpj}
                    className="h-12 rounded-xl border border-slate-300 bg-white px-5 text-[16px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40">{working ? "Salvando…" : "Salvar alterações"}</button>
                ) : null}
                {dStep < 4 ? (
                  <button type="button" onClick={() => setDStep(dStep + 1)} disabled={working}
                    className="flex h-12 items-center gap-2 rounded-xl bg-cyan-600 px-6 text-[16px] font-semibold text-white hover:bg-cyan-700 disabled:opacity-40">
                    Continuar
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
                  </button>
                ) : (
                  <button type="button" onClick={dSave} disabled={working || fillingCnpj}
                    className="flex h-12 items-center gap-2 rounded-xl bg-cyan-600 px-6 text-[16px] font-semibold text-white hover:bg-cyan-700 disabled:opacity-40">
                    {working ? "Salvando…" : editingId ? "Salvar alterações" : "Cadastrar loja"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>

      {creditStoreId ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
          onClick={closeCredit}
        >
          <div
            className="w-full max-w-xl rounded-[30px] border border-slate-200 bg-white p-5 shadow-2xl md:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <SectionTitle
              title="Crédito pré-pago"
              subtitle={`Loja: ${creditStore?.name ?? creditStoreId}`}
              right={
                <SecondaryActionButton onClick={closeCredit} disabled={working}>
                  Fechar
                </SecondaryActionButton>
              }
            />

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <StatCard label="Saldo atual" value={money(creditBalance)} />
              <StatCard
                label="Operação"
                value={creditMode === "ADD" ? "Adicionar" : "Remover"}
              />
              <StatCard label="Saldo após" value={money(previewAfter)} />
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <PrimaryActionButton
                onClick={() => setCreditMode("ADD")}
                disabled={working || creditMode === "ADD"}
              >
                Adicionar
              </PrimaryActionButton>

              <SecondaryActionButton
                onClick={() => setCreditMode("REMOVE")}
                disabled={working || creditMode === "REMOVE"}
              >
                Remover
              </SecondaryActionButton>
            </div>

            <div className="mt-6 grid gap-4">
              <Input
                label="Valor (R$)"
                value={creditAmount}
                onChange={setCreditAmount}
                placeholder="Ex.: 1.000,00"
              />

              <Input
                label="Observação"
                value={creditNote}
                onChange={setCreditNote}
                placeholder={
                  creditMode === "ADD"
                    ? "Ex.: Crédito antecipado do mês"
                    : "Ex.: Ajuste / Estorno"
                }
              />
            </div>

            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <SecondaryActionButton onClick={closeCredit} disabled={working} fullWidth>
                Cancelar
              </SecondaryActionButton>

              <PrimaryActionButton onClick={applyCredit} disabled={working} fullWidth>
                {working ? "Salvando..." : creditMode === "ADD" ? "Adicionar crédito" : "Remover crédito"}
              </PrimaryActionButton>
            </div>

            <div className="mt-4 rounded-[18px] border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
              Se <b>ADD</b> falhar e <b>REMOVE</b> funcionar, normalmente é função inexistente, sem permissão ou bloqueio por RLS.
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}