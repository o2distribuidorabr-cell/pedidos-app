"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import type { AdminPermissions } from "@/lib/adminPermissions";

/* ------------------------------------------------------------------ */
/* Ícones (traço simples, herdam a cor do texto)                       */
/* ------------------------------------------------------------------ */

type IconName =
  | "home"
  | "cart"
  | "plus"
  | "truck"
  | "receipt"
  | "wallet"
  | "box"
  | "folder"
  | "search"
  | "chevron";

function Icon({ name, className = "h-[18px] w-[18px]" }: { name: IconName; className?: string }) {
  const p = {
    home: <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" />,
    cart: (
      <>
        <path d="M3 4h2l2.4 11.2a1 1 0 001 .8h9.2a1 1 0 001-.8L20 8H6.2" />
        <circle cx="9" cy="20" r="1.3" />
        <circle cx="17" cy="20" r="1.3" />
      </>
    ),
    plus: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <path d="M12 8v8M8 12h8" />
      </>
    ),
    truck: (
      <>
        <path d="M2 6h11v10H2zM13 10h4l4 4v2h-8" />
        <circle cx="6" cy="18" r="1.8" />
        <circle cx="17" cy="18" r="1.8" />
      </>
    ),
    receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />,
    wallet: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10h18M16 14.5h2" />
      </>
    ),
    box: <path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9" />,
    folder: <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </>
    ),
    chevron: <path d="M9 6l6 6-6 6" />,
  }[name];

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {p}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Estrutura do menu                                                   */
/* ------------------------------------------------------------------ */

type Item = {
  label: string;
  href: string;
  exact?: boolean;
  allowed?: (p: AdminPermissions) => boolean;
};

type Group = {
  id: string;
  label: string;
  icon: IconName;
  items: Item[];
};

const ADMIN_GROUPS: Group[] = [
  {
    id: "inicio",
    label: "Dashboard",
    icon: "home",
    items: [{ label: "Dashboard", href: "/adm/dashboard", allowed: (p) => p.can_dashboard }],
  },
  {
    id: "pedidos",
    label: "Pedidos e entregas",
    icon: "truck",
    items: [
      { label: "Pedidos", href: "/adm/pedidos", allowed: (p) => p.can_orders },
      { label: "Logística", href: "/adm/logistica", allowed: (p) => p.can_expedition },
      { label: "Expedição", href: "/adm/expedicao", exact: true, allowed: (p) => p.can_expedition },
      { label: "Mapa de separação", href: "/adm/expedicao/mapa-separacao", allowed: (p) => p.can_separation_map },
    ],
  },
  {
    id: "fiscal",
    label: "Fiscal",
    icon: "receipt",
    items: [
      { label: "Emissão fiscal", href: "/adm/emissao-fiscal", allowed: (p) => p.can_fiscal_issue },
      { label: "Importar XML compra", href: "/adm/importar-xml", allowed: (p) => p.can_fiscal_issue },
      { label: "Fiscal de produtos", href: "/adm/fiscal-produtos", allowed: (p) => p.can_fiscal_products },
      { label: "Regras fiscais", href: "/adm/regras-fiscais", allowed: (p) => p.can_fiscal_rules },
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    icon: "wallet",
    items: [
      { label: "Financeiro", href: "/adm/financeiro", allowed: (p) => p.can_financial },
      { label: "Extrato de crédito", href: "/adm/credito", exact: true, allowed: (p) => p.can_credit },
      { label: "Estorno de crédito", href: "/adm/credito/estorno", allowed: (p) => p.can_credit },
    ],
  },
  {
    id: "estoque",
    label: "Estoque",
    icon: "box",
    items: [
      { label: "Visão geral", href: "/adm/estoque", exact: true, allowed: (p) => p.can_stock },
      { label: "Entrada de estoque", href: "/adm/estoque/entrada", allowed: (p) => p.can_stock },
      { label: "Inventário", href: "/adm/estoque/inventario", allowed: (p) => p.can_stock },
      { label: "Movimentação", href: "/adm/estoque/movimentacao", allowed: (p) => p.can_stock },
      { label: "Planejamento de compras", href: "/adm/estoque/compras", allowed: (p) => p.can_stock },
      { label: "Relatório de margem", href: "/adm/estoque/relatorio", allowed: (p) => p.can_stock },
      { label: "Gerar XML de pedidos", href: "/adm/estoque/xml-pedido", allowed: (p) => p.can_stock },
      { label: "Baixa retroativa", href: "/adm/estoque/baixa-retroativa", allowed: (p) => p.can_stock },
    ],
  },
  {
    id: "cadastros",
    label: "Cadastros",
    icon: "folder",
    items: [
      { label: "Cadastros", href: "/adm/cadastros", allowed: (p) => p.can_registrations },
      { label: "Produtos", href: "/adm/produtos", allowed: (p) => p.can_products },
      { label: "Lojas", href: "/adm/lojas", allowed: (p) => p.can_stores },
      { label: "Usuários", href: "/adm/usuarios", allowed: (p) => p.can_users },
      { label: "Emitentes", href: "/adm/emitentes", allowed: (p) => p.can_emitters },
    ],
  },
];

const FRANCHISEE_ITEMS: (Item & { icon: IconName })[] = [
  { label: "Dashboard", href: "/dashboard", icon: "home" },
  { label: "Novo pedido", href: "/pedido", icon: "plus" },
  { label: "Pedidos e entregas", href: "/pedidos", icon: "cart" },
  { label: "Financeiro", href: "/financeiro", icon: "wallet" },
  { label: "Extrato de crédito", href: "/extrato", icon: "receipt" },
];

function normalize(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function isActive(pathname: string, it: Item) {
  return it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
}

/* ------------------------------------------------------------------ */
/* Peças visuais                                                       */
/* ------------------------------------------------------------------ */

function TopLink({
  href,
  label,
  icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: IconName;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={[
        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
        active ? "bg-cyan-600 text-white shadow-[0_10px_24px_rgba(8,145,178,0.22)]" : "text-slate-700 hover:bg-slate-100",
      ].join(" ")}
    >
      <span className={active ? "text-white" : "text-slate-400"}>
        <Icon name={icon} />
      </span>
      {label}
    </Link>
  );
}

function SubLink({ href, label, active, onNavigate }: { href: string; label: string; active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={[
        "relative block rounded-lg py-2 pl-4 pr-3 text-[13px] transition",
        active ? "bg-cyan-50 font-semibold text-cyan-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      ].join(" ")}
    >
      {active ? <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-cyan-600" /> : null}
      {label}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

export default function SideMenu({
  isAdmin,
  permissions,
  onNavigate,
}: {
  isAdmin: boolean;
  permissions: AdminPermissions;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // só os grupos/itens que o usuário pode ver
  const groups = useMemo(
    () =>
      ADMIN_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => !it.allowed || it.allowed(permissions)) })).filter(
        (g) => g.items.length > 0
      ),
    [permissions]
  );

  // o grupo da página atual começa aberto; o resto, fechado (até o usuário clicar)
  const activeGroupId = groups.find((g) => g.items.some((it) => isActive(pathname, it)))?.id;
  const isGroupOpen = (id: string) => open[id] ?? id === activeGroupId;

  function toggle(id: string) {
    setOpen((o) => ({ ...o, [id]: !isGroupOpen(id) }));
  }

  if (!isAdmin) {
    return (
      <nav className="space-y-1">
        {FRANCHISEE_ITEMS.map((it) => (
          <TopLink
            key={it.href}
            href={it.href}
            label={it.label}
            icon={it.icon}
            active={isActive(pathname, it)}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
    );
  }

  const q = normalize(query.trim());
  const results = q
    ? groups.flatMap((g) =>
        g.items
          .filter((it) => normalize(it.label).includes(q) || normalize(g.label).includes(q))
          .map((it) => ({ ...it, group: g.label }))
      )
    : [];

  return (
    <div>
      <label className="relative mb-4 block">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
          <Icon name="search" className="h-4 w-4" />
        </span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar no menu..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white"
        />
      </label>

      {q ? (
        <nav className="space-y-0.5">
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-slate-400">Nada encontrado</div>
          ) : (
            results.map((it) => (
              <Link
                key={it.href}
                href={it.href}
                onClick={onNavigate}
                className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
              >
                <span className="font-semibold">{it.label}</span>
                <span className="ml-2 text-xs text-slate-400">{it.group}</span>
              </Link>
            ))
          )}
        </nav>
      ) : (
        <nav className="space-y-1">
          {groups.map((g) => {
            // grupo com um item só vira link direto
            if (g.items.length === 1) {
              const it = g.items[0];
              return (
                <TopLink
                  key={g.id}
                  href={it.href}
                  label={it.label}
                  icon={g.icon}
                  active={isActive(pathname, it)}
                  onNavigate={onNavigate}
                />
              );
            }

            const isOpen = isGroupOpen(g.id);
            const hasActive = g.id === activeGroupId;

            return (
              <div key={g.id}>
                <button
                  type="button"
                  onClick={() => toggle(g.id)}
                  aria-expanded={isOpen}
                  className={[
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-slate-100",
                    hasActive ? "text-cyan-700" : "text-slate-700",
                  ].join(" ")}
                >
                  <span className={hasActive ? "text-cyan-600" : "text-slate-400"}>
                    <Icon name={g.icon} />
                  </span>
                  <span className="flex-1">{g.label}</span>
                  <span className="text-[11px] font-medium text-slate-400">{g.items.length}</span>
                  <span className={["text-slate-400 transition-transform duration-200", isOpen ? "rotate-90" : ""].join(" ")}>
                    <Icon name="chevron" className="h-4 w-4" />
                  </span>
                </button>

                <div
                  className={[
                    "grid transition-[grid-template-rows] duration-200 ease-out",
                    isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  ].join(" ")}
                >
                  <div className="overflow-hidden">
                    <div className="mb-1 ml-[21px] mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
                      {g.items.map((it) => (
                        <SubLink
                          key={it.href}
                          href={it.href}
                          label={it.label}
                          active={isActive(pathname, it)}
                          onNavigate={onNavigate}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/** Nome curto da tela atual (usado no topo do app no celular). */
export function pageTitleFor(pathname: string): string | null {
  let best: { label: string; len: number } | null = null;
  for (const g of ADMIN_GROUPS) {
    for (const it of g.items) {
      if (pathname === it.href || pathname.startsWith(it.href + "/")) {
        if (!best || it.href.length > best.len) {
          best = { label: it.href === "/adm/estoque" ? "Estoque" : it.label, len: it.href.length };
        }
      }
    }
  }
  return best?.label ?? null;
}
