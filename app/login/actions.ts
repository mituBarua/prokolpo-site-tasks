"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { phoneDigits, phoneToLogin } from "@/lib/util";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const phone = String(form.get("phone") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!phone || !password) return "Enter your phone number and password.";
  const sb = await supabaseServer();
  // Phone or email. A phone is looked up in profiles, so people who already have a
  // PMS login (email) can use their phone number with the same password.
  let email = phone.includes("@") ? phone.trim().toLowerCase() : phoneToLogin(phone);
  if (!phone.includes("@")) {
    const admin = supabaseAdmin();
    const { data: prof } = await admin.from("profiles").select("id").eq("phone", phoneDigits(phone)).maybeSingle();
    if (prof) {
      const { data } = await admin.auth.admin.getUserById(prof.id);
      if (data.user?.email) email = data.user.email;
    }
  }
  const { error } = await sb.auth.signInWithPassword({ email, password });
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
