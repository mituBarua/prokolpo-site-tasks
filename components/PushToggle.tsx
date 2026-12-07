"use client";
import { useEffect, useState } from "react";
import { getVapidPublicKey, removePushSubscription, savePushSubscription, sendTestPush } from "@/app/push/actions";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "working";

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setState("working"); setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const key = await getVapidPublicKey();
      if (!key) throw new Error("no key");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
      const ok = await savePushSubscription(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } });
      if (!ok) throw new Error("save failed");
      setState("on");
      setMsg("Notifications are on. Sending a test…");
      setMsg((await sendTestPush()) ? "Notifications are on. You should get a test notification." : "Notifications are on.");
    } catch {
      setState("off");
      setMsg("Could not turn on notifications. Try again.");
    }
  }

  async function turnOff() {
    setState("working");
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe(); }
    setState("off"); setMsg(null);
  }

  if (state === "loading" || state === "unsupported") return null;
  const box = "card p-3.5 flex items-center gap-3 text-sm";
  if (state === "ios-install") {
    return <div className={box}><p>To get notifications on iPhone: tap <b>Share</b> → <b>Add to Home Screen</b>, then open the app from the home screen.</p></div>;
  }
  if (state === "denied") {
    return <div className={box}><p className="text-warn">Notifications are blocked for this site. Allow them in your phone&apos;s browser settings to get new tasks.</p></div>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className={box}>
        <p className="flex-1">{state === "on" ? "Notifications on: you'll know when a new task or note comes." : "Get a notification when a new task or a note from the office comes."}</p>
        {state === "on"
          ? <button onClick={turnOff} className="btn btn-plain text-[13px] px-3">Turn off</button>
          : <button onClick={turnOn} disabled={state === "working"} className="btn text-[13px] px-3">{state === "working" ? "…" : "Turn on"}</button>}
      </div>
      {msg && <p className="text-xs text-ok px-1">{msg}</p>}
    </div>
  );
}
