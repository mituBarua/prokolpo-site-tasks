// Prokolpo Site Tasks: web push notifications.
// Keeps the VAPID key pair in public.push_config (no API access), so no secret is
// ever copied by hand. Called by the app server with the logged-in user's token.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: "Not logged in" }, 401);
  const { data: me } = await admin.from("profiles").select("role, active").eq("id", caller.user.id).single();
  if (!me?.active) return json({ error: "No access" }, 403);
  const staff = me.role === "admin" || me.role === "manager";

  // VAPID keys: create once, then reuse.
  let { data: cfg } = await admin.from("push_config").select("public_key, private_key").eq("id", 1).maybeSingle();
  if (!cfg) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("push_config").insert({ id: 1, public_key: k.publicKey, private_key: k.privateKey });
    ({ data: cfg } = await admin.from("push_config").select("public_key, private_key").eq("id", 1).maybeSingle());
  }
  webpush.setVapidDetails("mailto:mitubarua766@gmail.com", cfg!.public_key, cfg!.private_key);

  const body = await req.json().catch(() => ({}));

  async function sendTo(userId: string, payload: { title: string; body: string; url: string; tag?: string }) {
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
    let sent = 0;
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id); // phone unsubscribed
      }
    }
    return sent;
  }

  switch (body.action) {
    case "init":
      return json({ ok: true });

    case "test":
      return json({ sent: await sendTo(caller.user.id, { title: "Prokolpo", body: "Notifications are working.", url: "/e", tag: "test" }) });

    case "tasks_assigned": {
      if (!staff) return json({ error: "Not allowed" }, 403);
      const { data: p } = await admin.from("projects").select("name, engineer_id").eq("id", body.project_id).maybeSingle();
      if (!p?.engineer_id) return json({ sent: 0 });
      const titles: string[] = Array.isArray(body.titles) ? body.titles : [];
      const text = titles.length === 1 ? titles[0] : `${titles.length} new tasks: ${titles.slice(0, 3).join(", ")}${titles.length > 3 ? "…" : ""}`;
      return json({ sent: await sendTo(p.engineer_id, { title: `New task · ${p.name}`, body: text, url: `/e?site=${body.project_id}`, tag: `tasks-${body.project_id}` }) });
    }

    case "comment": {
      if (!staff) return json({ error: "Not allowed" }, 403);
      const { data: r } = await admin.from("daily_reports").select("engineer_id, project_id").eq("id", body.report_id).maybeSingle();
      if (!r) return json({ sent: 0 });
      const { data: p } = await admin.from("projects").select("name").eq("id", r.project_id).maybeSingle();
      const note = String(body.body ?? "").slice(0, 140);
      return json({ sent: await sendTo(r.engineer_id, { title: `Note from office · ${p?.name ?? ""}`, body: note, url: `/e?site=${r.project_id}` }) });
    }

    default:
      return json({ error: "Unknown action" }, 400);
  }
});
