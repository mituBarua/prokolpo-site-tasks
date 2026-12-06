import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { Role } from "./util";

export type Me = { id: string; full_name: string; role: Role };

export async function getMe(): Promise<Me | null> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from("profiles").select("id, full_name, role, active").eq("id", user.id).single();
  if (!data || !data.active) return null;
  return { id: data.id, full_name: data.full_name, role: data.role };
}

export async function requireMe(): Promise<Me> {
  const me = await getMe();
  if (!me) redirect("/login");
  return me;
}

export async function requireStaff(): Promise<Me> {
  const me = await requireMe();
  if (me.role === "engineer") redirect("/e");
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireStaff();
  if (me.role !== "admin") redirect("/dashboard");
  return me;
}

export async function requireEngineer(): Promise<Me> {
  const me = await requireMe();
  if (me.role !== "engineer") redirect("/dashboard");
  return me;
}
