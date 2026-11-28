"use client";

import { useEffect, useState } from "react";
import { t, type Locale } from "@/lib/i18n";

// 이 브라우저에서 운영자 웹 푸시를 받도록 구독한다. 서비스 워커는 /quiry-sw.js
const b64ToBytes = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export default function PushSubscribeButton({ ws, vapidPublicKey, locale }: { ws: string; vapidPublicKey: string | null; locale: Locale }) {
  const T = (key: string) => t(locale, key);
  const [state, setState] = useState<"checking" | "unsupported" | "denied" | "off" | "on" | "busy">("checking");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!vapidPublicKey || !("serviceWorker" in navigator) || !("PushManager" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/quiry-sw.js");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [vapidPublicKey]);

  async function subscribe() {
    setState("busy"); setErr(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/quiry-sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidPublicKey!) }));
      const r = await fetch(`/api/console/${ws}/notifications/push`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), label: navigator.userAgent.slice(0, 120) }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? T("settings.notifications.push.enableFailed"));
      setState("on");
    } catch (e) {
      setErr((e as Error).message === "web_push_adapter_missing" ? T("settings.notifications.push.adapterMissing") : T("settings.notifications.push.enableFailed")); setState("off");
    }
  }

  async function unsubscribe() {
    setState("busy"); setErr(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/quiry-sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch(`/api/console/${ws}/notifications/push`, {
          method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setErr(T("settings.notifications.push.disableFailed")); setState("on");
    }
  }

  const label = {
    checking: T("settings.notifications.push.checking"), unsupported: T("settings.notifications.push.unsupported"), denied: T("settings.notifications.push.denied"),
    off: T("settings.notifications.push.turnOn"), on: T("settings.notifications.push.turnOff"), busy: T("settings.notifications.push.busy"),
  }[state];
  const clickable = state === "off" || state === "on";
  return (
    <div>
      <button type="button" className="q-btn outline xs" disabled={!clickable} onClick={state === "on" ? unsubscribe : subscribe}>{label}</button>
      {err && <p className="q-err" role="alert">{err}</p>}
    </div>
  );
}
