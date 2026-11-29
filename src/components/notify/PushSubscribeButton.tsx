"use client";

import { usePushSubscribe } from "@/hooks/usePushSubscribe";
import { t, type Locale } from "@/lib/i18n";

export default function PushSubscribeButton({ ws, vapidPublicKey, locale }: { ws: string; vapidPublicKey: string | null; locale: Locale }) {
  const T = (key: string) => t(locale, key);
  const { state, err, subscribe, unsubscribe } = usePushSubscribe(ws, vapidPublicKey, locale);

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
