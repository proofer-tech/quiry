// 웹훅이 고를 수 있는 일(이벤트)을 앱별로 묶는다. 시안 SettingsWebhook: 켜 둔 앱의 일만 보이고, 링크는 이벤트가 정해지지 않아 없다.
// 문의와 폼은 사이트로 거를 수 있고(siteScoped) 고객과 센드는 워크스페이스 전체다.
import { servicesOn } from "./services-on";

export type WebhookApp = "inquiry" | "lead" | "form" | "send";
export type AppEvent = { key: string; label: string; also?: string[] };
// 폼은 설문 변경 한 항목이 여러 이벤트를 함께 켠다(also)
export const FORM_EVENTS = ["form.created", "form.updated", "form.status_changed", "form.deleted", "form.locked", "form.unlocked"];
export const WEBHOOK_APPS: { app: WebhookApp; label: string; color: string; siteScoped: boolean; events: AppEvent[] }[] = [
  { app: "inquiry", label: "settings.webhooks.app.inquiry", color: "#344FE0", siteScoped: true, events: [
    { key: "conversation.opened", label: "settings.notifications.type.conversationOpened" },
    { key: "message.from_contact", label: "settings.webhook.eventMessage" },
  ] },
  { app: "lead", label: "settings.webhooks.app.lead", color: "#6D28D9", siteScoped: false, events: [
    { key: "contact.attributed", label: "settings.webhook.eventAttributed" },
    { key: "contact.updated", label: "settings.webhook.eventContactUpdated" },
  ] },
  { app: "form", label: "settings.webhooks.app.form", color: "#0E7581", siteScoped: true, events: [
    { key: "form.created", label: "settings.webhook.eventForm", also: FORM_EVENTS },
  ] },
  { app: "send", label: "settings.webhooks.app.send", color: "#C2410C", siteScoped: false, events: [
    { key: "send.sent", label: "settings.webhook.eventSendSent" },
    { key: "contact.send_pref_changed", label: "settings.webhook.eventSendPref" },
  ] },
];

const appOn = (app: WebhookApp, s: Record<string, unknown> | null | undefined) => {
  const on = servicesOn(s);
  return app === "form" ? on.form : app === "send" ? on.send : true;
};
/** 켜 둔 앱만 */
export const visibleWebhookApps = (settings: Record<string, unknown> | null | undefined) => WEBHOOK_APPS.filter((a) => appOn(a.app, settings));
/** 앱 하나가 소유한 이벤트 키 전부 */
export const appEventKeys = (app: WebhookApp) => WEBHOOK_APPS.find((a) => a.app === app)!.events.flatMap((e) => e.also ?? [e.key]);
/** 어느 앱의 이벤트인지(모르는 이벤트는 null) */
export const appOfEvent = (key: string): WebhookApp | null => WEBHOOK_APPS.find((a) => appEventKeys(a.app).includes(key))?.app ?? null;
/** 목록 한 줄: 고른 이벤트를 앱별로 묶는다. 꺼 둔 앱의 이벤트도 이미 저장돼 있으면 그대로 보여 준다(데이터 유지) */
export function eventsByApp(events: readonly string[]) {
  return WEBHOOK_APPS.map((a) => ({ app: a.app, color: a.color, label: a.label, events: a.events.filter((e) => (e.also ?? [e.key]).some((k) => events.includes(k))) })).filter((g) => g.events.length);
}
/** 사이트 거름이 의미 있는 이벤트가 하나라도 있는지(화면이 사이트 선택을 보여 줄지) */
export const hasSiteScoped = (events: readonly string[]) => eventsByApp(events).some((g) => WEBHOOK_APPS.find((a) => a.app === g.app)!.siteScoped);
/** 앱 이벤트 하나를 켜거나 끈다. 폼처럼 묶음 이벤트는 함께 바꾼다 */
export function toggleEvent(events: readonly string[], ev: AppEvent, on: boolean) {
  const keys = ev.also ?? [ev.key];
  const rest = events.filter((k) => !keys.includes(k));
  return on ? [...rest, ...keys] : rest;
}
