"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import SideMenu, { pageTitleFor } from "./SideMenu";
import WhatsNewModal from "./WhatsNewModal";
import { supabase } from "@/lib/supabaseClient";
import {
  clonePermissions,
  EMPTY_ADMIN_PERMISSIONS,
  FULL_ADMIN_PERMISSIONS,
  type AdminPermissions,
} from "@/lib/adminPermissions";

type Mode = "franchisee" | "admin" | null;

type RoutePermissionRule = {
  prefix: string;
  permission: keyof AdminPermissions;
};

function initialsFrom(s: string) {
  const v = (s || "").trim();
  if (!v) return "U";
  const parts = v.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2">
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2">
      <path d="M6 6l12 12M18 6l-12 12" strokeLinecap="round" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="2">
      <path d="M15 3h3a2 2 0 012 2v14a2 2 0 01-2 2h-3" strokeLinecap="round" />
      <path d="M10 17l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 12H3" strokeLinecap="round" />
    </svg>
  );
}

type TabIconName = "home" | "orders" | "chart" | "more";

function TabIcon({ name }: { name: TabIconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-[26px] w-[26px]" aria-hidden>
      {name === "home" ? <path d="M4 10.5L12 4l8 6.5V20a1 1 0 01-1 1h-4.5v-6h-5v6H5a1 1 0 01-1-1z" /> : null}
      {name === "orders" ? (
        <>
          <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
          <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9M7.8 5.3l8.5 4.5" />
        </>
      ) : null}
      {name === "chart" ? <path d="M5 20V13M10 20V9M15 20V5M20 20V11M3 20.5h18" /> : null}
      {name === "more" ? (
        <>
          <circle cx="5" cy="12" r="1.4" fill="currentColor" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
          <circle cx="19" cy="12" r="1.4" fill="currentColor" />
        </>
      ) : null}
    </svg>
  );
}

function TopButton({
  children,
  onClick,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="inline-flex h-11 items-center justify-center rounded-[18px] border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition hover:bg-slate-50"
      type="button"
    >
      {children}
    </button>
  );
}

const routePermissionMap: RoutePermissionRule[] = [
  { prefix: "/adm/usuarios", permission: "can_users" },
  { prefix: "/adm/expedicao/mapa-separacao", permission: "can_separation_map" },
  { prefix: "/adm/expedicao", permission: "can_expedition" },
  { prefix: "/adm/logistica", permission: "can_expedition" },
  { prefix: "/adm/emissao-fiscal", permission: "can_fiscal_issue" },
  { prefix: "/adm/importar-xml", permission: "can_fiscal_issue" },
  { prefix: "/adm/fiscal-produtos", permission: "can_fiscal_products" },
  { prefix: "/adm/regras-fiscais", permission: "can_fiscal_rules" },
  { prefix: "/adm/cadastros", permission: "can_registrations" },
  { prefix: "/adm/lojas", permission: "can_stores" },
  { prefix: "/adm/produtos", permission: "can_products" },
  { prefix: "/adm/emitentes", permission: "can_emitters" },
  { prefix: "/adm/financeiro", permission: "can_financial" },
  { prefix: "/adm/credito", permission: "can_credit" },
  { prefix: "/adm/estoque/movimentacao", permission: "can_stock" },
  { prefix: "/adm/estoque", permission: "can_stock" },
  { prefix: "/adm/pedidos", permission: "can_orders" },
  { prefix: "/adm/dashboard", permission: "can_dashboard" },
];

function getRequiredPermission(pathname: string): keyof AdminPermissions | null {
  if (!pathname.startsWith("/adm")) return null;
  if (pathname === "/adm") return "can_dashboard";
  if (pathname === "/adm/sem-acesso") return null;

  for (const rule of routePermissionMap) {
    if (pathname === rule.prefix || pathname.startsWith(rule.prefix + "/")) {
      return rule.permission;
    }
  }

  return null;
}

export default function PortalShell({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [mode, setMode] = useState<Mode>(null);
  const [userEmail, setUserEmail] = useState<string>("-");
  const [storeName, setStoreName] = useState<string>("-");
  const [loading, setLoading] = useState(true);

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [adminPermissions, setAdminPermissions] = useState<AdminPermissions>(
    clonePermissions(EMPTY_ADMIN_PERMISSIONS)
  );
  const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
  const [permissionReady, setPermissionReady] = useState(false);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!userMenuRef.current) return;
      if (!userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    }

    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setUserMenuOpen(false);
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);

    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  useEffect(() => {
    const stored = (localStorage.getItem("portal_mode") as Mode) ?? null;
    const inferred: Mode = pathname.startsWith("/adm") ? "admin" : "franchisee";
    const m: Mode = stored ?? inferred;

    try {
      localStorage.setItem("portal_mode", m);
    } catch {}

    setMode(m);

    (async () => {
      setLoading(true);
      setPermissionReady(false);
      setIsVerifiedAdmin(false);

      const { data: auth } = await supabase.auth.getUser();
      const user = auth?.user;

      if (!user) {
        setUserEmail("-");
        setStoreName("-");
        setAdminPermissions(clonePermissions(EMPTY_ADMIN_PERMISSIONS));
        setLoading(false);
        setPermissionReady(true);
        return;
      }

      setUserEmail(user.email ?? "-");

      if (m === "admin") {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("id,is_admin")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError || !profile?.is_admin) {
          setAdminPermissions(clonePermissions(EMPTY_ADMIN_PERMISSIONS));
          setIsVerifiedAdmin(false);
          setStoreName("-");
          setLoading(false);
          setPermissionReady(true);

          if (pathname.startsWith("/adm")) {
            router.replace("/login");
          }
          return;
        }

        setIsVerifiedAdmin(true);

        const { data: permissionsData, error: permissionsError } = await supabase
          .from("admin_permissions")
          .select(`
            can_dashboard,
            can_orders,
            can_expedition,
            can_separation_map,
            can_fiscal_issue,
            can_fiscal_products,
            can_fiscal_rules,
            can_registrations,
            can_users,
            can_stores,
            can_products,
            can_emitters,
            can_financial,
            can_credit,
            can_stock
          `)
          .eq("user_id", user.id)
          .maybeSingle();

        if (permissionsError) {
          console.error("Erro ao carregar admin_permissions:", permissionsError);
          setAdminPermissions(clonePermissions(FULL_ADMIN_PERMISSIONS));
        } else if (permissionsData) {
          setAdminPermissions(clonePermissions(permissionsData));
        } else {
          setAdminPermissions(clonePermissions(FULL_ADMIN_PERMISSIONS));
        }

        setStoreName("-");
      } else {
        const { data: profile } = await supabase
          .from("profiles")
          .select("store_id")
          .eq("id", user.id)
          .maybeSingle();

        const storeId = (profile?.store_id as string | null) ?? null;

        if (!storeId) {
          setStoreName("-");
          setLoading(false);
          setPermissionReady(true);
          return;
        }

        const { data: store } = await supabase
          .from("stores")
          .select("name")
          .eq("id", storeId)
          .maybeSingle();

        setStoreName((store?.name as string) ?? "-");
      }

      setLoading(false);
      setPermissionReady(true);
    })();

    setUserMenuOpen(false);
    setMenuOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!permissionReady) return;
    if (!pathname.startsWith("/adm")) return;
    if (pathname === "/adm/sem-acesso") return;
    if (mode !== "admin") return;
    if (!isVerifiedAdmin) return;

    const requiredPermission = getRequiredPermission(pathname);
    if (!requiredPermission) return;

    const allowed = !!adminPermissions[requiredPermission];
    if (!allowed) {
      router.replace("/adm/sem-acesso");
    }
  }, [permissionReady, pathname, mode, isVerifiedAdmin, adminPermissions, router]);

  useEffect(() => {
    if (!menuOpen) {
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
      return;
    }

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
    };
  }, [menuOpen]);

  const isAdminMode = mode === "admin";
  const badge = useMemo(() => initialsFrom(userEmail === "-" ? "U" : userEmail), [userEmail]);

  async function onLogout() {
    localStorage.removeItem("portal_mode");
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // telas que no celular têm topo e barra de ação próprios
  const ownMobileChrome =
    pathname.startsWith("/adm/pedidos/") && pathname.split("/").filter(Boolean).length === 3;

  const pageTitle = (isAdminMode ? pageTitleFor(pathname) : null) ?? title;

  // telas já redesenhadas para o computador: sem a moldura branca em volta do conteúdo
  const bareDesktop = pathname === "/adm/financeiro" || pathname === "/adm/pedidos" || pathname === "/adm/lojas" || ownMobileChrome;

  const bottomTabs: { label: string; href: string; icon: TabIconName }[] = isAdminMode
    ? [
        ...(adminPermissions.can_dashboard ? [{ label: "Início", href: "/adm/dashboard", icon: "home" as const }] : []),
        ...(adminPermissions.can_orders ? [{ label: "Pedidos", href: "/adm/pedidos", icon: "orders" as const }] : []),
        ...(adminPermissions.can_financial ? [{ label: "Financeiro", href: "/adm/financeiro", icon: "chart" as const }] : []),
      ]
    : [
        { label: "Início", href: "/dashboard", icon: "home" },
        { label: "Pedidos", href: "/pedidos", icon: "orders" },
        { label: "Financeiro", href: "/financeiro", icon: "chart" },
      ];

  if (!mode) return <div className="min-h-screen bg-slate-50" />;

  return (
    <div className="min-h-screen bg-white overflow-x-hidden md:bg-slate-50">
      {/* Modal de novidades — apenas para franqueados, não aparece no admin */}
      {!isAdminMode && !loading ? <WhatsNewModal /> : null}

      {menuOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/30"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        className={[
          "fixed inset-y-0 left-0 z-50 w-80 max-w-[88vw] border-r border-slate-200 bg-white transition-transform duration-200 lg:z-30 lg:border-[#0f1e36] lg:bg-[#0f1e36] lg:w-[272px] lg:translate-x-0 lg:pointer-events-auto",
          menuOpen ? "translate-x-0 pointer-events-auto" : "-translate-x-full pointer-events-none",
        ].join(" ")}
        aria-hidden={!menuOpen}
      >
        <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain px-3 py-5 [-webkit-overflow-scrolling:touch] touch-pan-y">
          <div className="flex items-center justify-between px-3 lg:px-3">
            <Link href={isAdminMode ? "/adm/dashboard" : "/dashboard"} onClick={() => setMenuOpen(false)} className="text-[52px] font-extrabold leading-none tracking-[-0.06em] text-cyan-600 lg:text-cyan-400" title="O2 Distribuidora">O2</Link>
            <div className="lg:hidden">
              <TopButton onClick={() => setMenuOpen(false)} title="Fechar">
                <CloseIcon />
              </TopButton>
            </div>
          </div>

          <div className="mt-8 shrink-0">
            <SideMenu
              isAdmin={isAdminMode}
              permissions={adminPermissions}
              onNavigate={() => setMenuOpen(false)}
            />
          </div>

          <div className="mt-auto shrink-0 pt-6">
            {settingsOpen ? (
              <div className="mb-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 lg:border-white/10 lg:bg-white/5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Logado como</div>
                <div className="mt-1 truncate text-sm font-semibold text-slate-900 lg:text-white">{loading ? "..." : userEmail}</div>
                <div className="mt-0.5 truncate text-xs text-slate-500 lg:text-slate-400">
                  {isAdminMode ? "Portal administrativo" : `Loja: ${loading ? "..." : storeName}`}
                </div>
                <button
                  onClick={onLogout}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-100"
                  type="button"
                >
                  <LogoutIcon />
                  Sair
                </button>
              </div>
            ) : null}
            <div className="border-t border-slate-200 pt-3 lg:border-white/15">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                className={["flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[16px] transition", settingsOpen ? "bg-cyan-50 font-semibold text-cyan-700 lg:bg-cyan-100 lg:text-slate-900" : "font-medium text-slate-800 hover:bg-slate-50 lg:text-white lg:hover:bg-white/10"].join(" ")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]" aria-hidden>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
                </svg>
                Configurações
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-[272px]">
        <header className={`${ownMobileChrome ? "hidden md:block " : ""}sticky top-0 z-30 border-b border-transparent bg-white/95 backdrop-blur md:border-slate-200 md:bg-white/85`}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-8 md:py-4 lg:py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              {/* celular: ícone simples */}
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                title="Abrir menu"
                className="-ml-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-800 transition active:bg-slate-100 md:hidden"
              >
                <MenuIcon />
              </button>
              <div className="hidden md:block lg:hidden">
                <TopButton onClick={() => setMenuOpen(true)} title="Abrir menu">
                  <MenuIcon />
                </TopButton>
              </div>

              {/* celular: logo O2 | título da tela */}
              <div className="flex min-w-0 items-center gap-3 md:hidden">
                <span className="shrink-0 text-[34px] font-extrabold leading-none tracking-[-0.06em] text-cyan-600">O2</span>
                <span className="h-7 w-px shrink-0 bg-slate-200" />
                <span className="truncate text-[24px] font-bold tracking-[-0.03em] text-slate-900">{pageTitle}</span>
              </div>

              {/* computador (tela larga): caminho da página */}
              <div className="hidden min-w-0 items-center gap-2 text-[15px] lg:flex">
                {isAdminMode && ownMobileChrome ? (
                  <>
                    <Link href="/adm/pedidos" className="font-medium text-cyan-700 hover:underline">Pedidos</Link>
                    <span className="text-slate-300">/</span>
                    <span className="truncate font-semibold text-slate-900">Detalhes do pedido</span>
                  </>
                ) : (
                  <>
                    <span className="text-slate-500">{isAdminMode ? "Gestão" : "Portal"}</span>
                    <span className="text-slate-300">/</span>
                    <span className="truncate font-semibold text-slate-900">{pageTitle}</span>
                  </>
                )}
              </div>

              <div className="hidden min-w-0 md:block lg:hidden">
                <div className="truncate text-[26px] font-semibold tracking-[-0.04em] text-slate-900">
                  {title}
                </div>
                <div className="mt-1 truncate text-sm text-slate-500">
                  {subtitle ?? (isAdminMode ? "Administrativo" : "Cliente")}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-3 xl:flex lg:!hidden">
                <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-[0_6px_18px_rgba(15,23,42,0.05)]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Usuário</div>
                  <div className="mt-1 max-w-[220px] truncate text-sm font-semibold text-slate-900">
                    {loading ? "..." : userEmail}
                  </div>
                </div>

                {!isAdminMode ? (
                  <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-[0_6px_18px_rgba(15,23,42,0.05)]">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Loja</div>
                    <div className="mt-1 max-w-[220px] truncate text-sm font-semibold text-slate-900">
                      {loading ? "..." : storeName}
                    </div>
                  </div>
                ) : null}
              </div>

              <div ref={userMenuRef} className="relative">
                {/* celular: só o avatar */}
                <button
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="grid h-11 w-11 place-items-center rounded-full bg-cyan-100/70 text-[15px] font-bold text-cyan-800 transition active:bg-cyan-100 md:hidden lg:grid lg:h-10 lg:w-10 lg:bg-cyan-600 lg:text-[14px] lg:text-white lg:hover:bg-cyan-700"
                  type="button"
                  title="Minha conta"
                >
                  {loading ? "…" : badge}
                </button>

                <button
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="hidden items-center gap-3 rounded-[20px] border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 md:flex lg:hidden"
                  type="button"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-[16px] bg-cyan-600 text-xs font-semibold text-white shadow-[0_10px_24px_rgba(8,145,178,0.28)]">
                    {loading ? "…" : badge}
                  </span>
                  <span className="hidden sm:block max-w-[180px] truncate font-semibold">
                    {loading ? "Carregando…" : userEmail}
                  </span>
                  <span className="text-slate-400">▾</span>
                </button>

                {userMenuOpen ? (
                  <div className="absolute right-0 z-40 mt-2 w-72 overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-[0_18px_40px_rgba(15,23,42,0.10)]">
                    <div className="px-4 py-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Logado como</div>
                      <div className="mt-2 text-sm font-semibold text-slate-900 truncate">
                        {loading ? "..." : userEmail}
                      </div>

                      {!isAdminMode ? (
                        <div className="mt-2 text-xs text-slate-500 truncate">
                          Loja: {loading ? "..." : storeName}
                        </div>
                      ) : null}

                      <div className="mt-1 text-xs text-slate-500">
                        Portal: {isAdminMode ? "Administrador" : "Cliente"}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 p-3">
                      <button
                        onClick={onLogout}
                        className="flex w-full items-center justify-center gap-2 rounded-[18px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-100"
                        type="button"
                      >
                        <LogoutIcon />
                        Sair
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="pb-[calc(84px+env(safe-area-inset-bottom))] md:px-8 md:py-8">
          <div className={bareDesktop ? "bg-white md:bg-transparent" : "bg-white md:overflow-hidden md:rounded-[30px] md:border md:border-slate-200 md:shadow-sm"}>
            <div className={bareDesktop ? "px-4 py-4 md:p-0" : "px-4 py-4 md:p-6"}>{children}</div>
          </div>
        </main>
      </div>

      {/* celular: barra de navegação fixa embaixo */}
      {ownMobileChrome ? null : (
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${bottomTabs.length + 1}, minmax(0, 1fr))` }}>
          {bottomTabs.map((t) => {
            const active = pathname === t.href || pathname.startsWith(t.href + "/");
            return (
              <Link
                key={t.href}
                href={t.href}
                className={[
                  "flex flex-col items-center gap-1 pb-2 pt-2.5 text-[12px] font-medium transition",
                  active ? "text-cyan-600 font-semibold" : "text-slate-500",
                ].join(" ")}
              >
                <TabIcon name={t.icon} />
                {t.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex flex-col items-center gap-1 pb-2 pt-2.5 text-[12px] font-medium text-slate-500"
          >
            <TabIcon name="more" />
            Mais
          </button>
        </div>
      </nav>
      )}
    </div>
  );
}