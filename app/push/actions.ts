"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { requireMe } from "@/lib/auth";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

// Public VAPID key. The private key never leaves Supabase (push edge function).
export async function getVapidPublicKey(): Promise<string | null> {
  await requireMe();
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_vapid_public_key");
  if (data) return data as string;
  // First time: ask the push function to create the key pair.
  await invokePush({ action: "init" });
  const again = await sb.rpc("st_vapid_public_key");
  return (again.data as string) ?? null;
}

export async function savePushSubscription(sub: Sub): Promise<boolean> {
  const me = await requireMe();
  const sb = await supabaseServer();
  // One row per device: replace any old row for this endpoint.
  await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  const { error } = await sb.from("push_subscriptions").insert({
    user_id: me.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth,
  });
  return !error;
}

export async function removePushSubscription(endpoint: string) {
  await requireMe();
  const sb = await supabaseServer();
  await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

export async function sendTestPush(): Promise<boolean> {
  const me = await requireMe();
  return invokePush({ action: "test", user_id: me.id });
}

// Calls the `push` edge function as the logged-in user. Never throws: a failed
// notification must not stop the task or comment from saving.
export async function invokePush(body: Record<string, unknown>): Promise<boolean> {
  try {
    const sb = await supabaseServer();
    const { data: { session } } = await sb.auth.getSession();
    const { error } = await sb.functions.invoke("push", {
      body,
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    });
    return !error;
  } catch {
    return false;
  }
}
