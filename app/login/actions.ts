"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { phoneToLogin } from "@/lib/util";

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const phone = String(form.get("phone") ?? "");
  const password = String(form.get("password") ?? "");
  if (!phone || !password) return "Enter your phone number and password.";
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: phoneToLogin(phone), password });
  if (error) return "Phone number or password is wrong. Call Pratik if you forgot it.";
  const { data: { user } } = await sb.auth.getUser();
  const { data: profile } = await sb.from("profiles").select("active").eq("id", user!.id).single();
  if (!profile?.active) {
    await sb.auth.signOut();
    return "Your access is turned off. Talk to Pratik.";
  }
  redirect("/");
}

export async function logout() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/login");
}
