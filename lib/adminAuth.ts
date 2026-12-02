import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type AdminUser = { id: string; email: string };

export async function getAdminUser(request: Request): Promise<AdminUser | null> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user || !data.user.email) return null;

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("role, approved, is_admin")
    .eq("id", data.user.id)
    .maybeSingle();

  const p = profile as { role?: string | null; approved?: boolean | null; is_admin?: boolean | null } | null;
  const isAdmin = !!p && (p.is_admin === true || (p.role === "admin" && p.approved === true));
  return isAdmin ? { id: data.user.id, email: data.user.email } : null;
}

/** Confere a senha de login sem mexer na sessão de ninguém (cliente descartável). */
export async function loginPasswordMatches(email: string, password: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase não configurado.");

  const checker = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await checker.auth.signInWithPassword({ email, password });
  return !error && !!data.session;
}
