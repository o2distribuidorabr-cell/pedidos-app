import { supabase } from "@/lib/supabaseClient";

/** Navegador: chama uma rota /api/adm/* com o login de quem está na tela. */
export async function adminApi<T = any>(path: string, init?: { method?: string; body?: unknown }): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { ok: false, message: "Sessão expirada. Entre novamente." };

  try {
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return { ok: false, message: data.message || `Erro ${res.status}.` };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, message: "Falha de conexão. Tente novamente." };
  }
}
