// Prokolpo Site Tasks: admin-only login management.
// Only admins (Pratik, Mitu) can create logins, reset passwords and turn access on/off.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const digits = (s: string) => String(s ?? "").replace(/\D/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: "Not logged in" }, 401);
  const { data: me } = await admin.from("profiles").select("role, active").eq("id", caller.user.id).single();
  if (!me || me.role !== "admin" || !me.active) return json({ error: "Only admins can do this" }, 403);

  const body = await req.json();
  switch (body.action) {
    case "create": {
      const full_name = String(body.full_name ?? "").trim();
      const phone = digits(body.phone);
      const role = String(body.role);
      const password = String(body.password ?? "");
      if (!full_name || phone.length < 10 || password.length < 6 || !["engineer", "manager", "admin"].includes(role)) {
        return json({ error: "Name, phone, role and a password of at least 6 characters are needed" }, 400);
      }
      const { data: taken } = await admin.from("profiles").select("id").eq("phone", phone).maybeSingle();
      if (taken) return json({ error: "This phone number already has a login." }, 400);
      const { data, error } = await admin.auth.admin.createUser({ email: `${phone}@prokolpo.app`, password, email_confirm: true });
      if (error || !data.user) return json({ error: error?.message ?? "Could not create the login." }, 400);
      const { error: pErr } = await admin.from("profiles").insert({ id: data.user.id, full_name, phone, role });
      if (pErr) {
        await admin.auth.admin.deleteUser(data.user.id);
        return json({ error: "Could not save the person." }, 400);
      }
      return json({ id: data.user.id });
    }
    case "reset_password": {
      if (String(body.password ?? "").length < 6) return json({ error: "Password must be at least 6 characters." }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: body.password });
      return error ? json({ error: "Could not reset the password." }, 400) : json({ ok: true });
    }
    case "set_active": {
      if (body.user_id === caller.user.id) return json({ error: "You can't turn off your own access." }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.active ? "none" : "876000h" });
      if (error) return json({ error: "Could not change access." }, 400);
      await admin.from("profiles").update({ active: !!body.active }).eq("id", body.user_id);
      return json({ ok: true });
    }
    default:
      return json({ error: "Unknown action" }, 400);
  }
});
