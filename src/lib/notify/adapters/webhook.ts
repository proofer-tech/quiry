import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { safeUrl } from "../../favicon";
import { DEFAULT_LOCALE, isLocale, t, type Locale } from "../../i18n";
import type { Adapter, NotificationRow } from "../types";

export const signWebhook = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");

export const PRESETS = ["custom", "slack", "discord", "teams", "google_chat"] as const;
export const METHODS = ["POST", "PUT", "PATCH", "GET"] as const;
export const CONTACT_EVENTS = ["conversation.opened", "message.from_contact"] as const;
// 설문 변경: 화면에서는 '설문 변경' 선택지 하나로 여섯 이벤트를 함께 켜고 끈다(기본 꺼짐)
export const FORM_EVENTS = ["form.created", "form.updated", "form.status_changed", "form.deleted", "form.locked", "form.unlocked"] as const;
// quiry link 고객 연결: 링크로 들어온 방문자가 고객으로 이어지면(설문 제출, 대화 시작, identify) 한 번씩(기본 꺼짐)
export const LINK_EVENTS = ["contact.attributed"] as const;
// quiry 센드: 발송 결과(보냄 끝), 고객의 발송 받기 변경. 센드를 켠 워크스페이스에서만 화면에 보인다(기본 꺼짐)
export const SEND_EVENTS = ["send.sent", "contact.send_pref_changed"] as const;
export const EVENTS = [...CONTACT_EVENTS, ...FORM_EVENTS, ...LINK_EVENTS, ...SEND_EVENTS] as const;
const kv = z.object({ key: z.string().max(200), value: z.string().max(4000), enabled: z.boolean() });
const noBreak = (s: string) => !/[\r\n]/.test(s);

export const webhookConfigSchema = z.object({
  preset: z.enum(PRESETS).default("custom"),
  events: z.array(z.enum(EVENTS)).default([...CONTACT_EVENTS]),
  include_contact: z.boolean().default(false),
  method: z.enum(METHODS).default("POST"),
  url: z.string().url().max(2000),
  query: z.array(kv).max(50).default([]),
  headers: z.array(kv.refine((h) => noBreak(h.key) && noBreak(h.value), "header_newline")).max(50).default([]),
  body: z.object({
    type: z.enum(["none", "form", "json", "raw"]).default("json"),
    form: z.array(kv).max(50).default([]),
    json: z.string().max(20000).default(""),
    raw: z.string().max(20000).default(""),
    content_type: z.string().max(200).refine(noBreak).default("text/plain"),
  }).default({ type: "json", form: [], json: "", raw: "", content_type: "text/plain" }),
  secret: z.string().min(16),
});
export type WebhookConfig = z.infer<typeof webhookConfigSchema>;

export type Vars = Record<string, string>;
export type BuiltRequest = { method: string; url: string; headers: Record<string, string>; body: string | null };

export function varsFor(n: NotificationRow, extra: { widget?: string; contact?: { name?: string; email?: string } | null; includeContact: boolean; now?: Date }): Vars {
  const c = extra.includeContact ? extra.contact : null;
  const L: Locale = isLocale(n.payload.locale) ? n.payload.locale : DEFAULT_LOCALE; // 기본 프리셋 문구는 워크스페이스 소유자 언어
  return {
    event: n.type, title: n.payload.title, lines: n.payload.lines.join("\n"), url: n.payload.url,
    "conversation.id": n.conversation_id ?? "",
    // 새 문의가 설문으로 시작했을 때만 채운다. 설문 변경 이벤트에서는 form 변수가 그 설문이다
    started_via: String(n.payload.started_via ?? ""), "form.id": String(n.payload.form_id ?? ""), "form.name": String(n.payload.form_name ?? ""), "widget.name": extra.widget ?? "", sent_at: (extra.now ?? new Date()).toISOString(),
    "contact.name": c?.name ?? "", "contact.email": c?.email ?? "",
    // Slack 프리셋 전용(사용자 템플릿에도 쓸 수 있다). 이름은 이메일을 쓰지 않는 표시용
    "workspace.name": n.payload.workspace_name ?? "", page_url: String(n.payload.page_url ?? ""), page: siteAndPath(String(n.payload.page_url ?? "")),
    "display.name": (extra.contact?.name || (extra.includeContact ? extra.contact?.email : "") || (extra.includeContact ? t(L, "notify.contact.unnamed") : t(L, "mail.member.customerFallback"))),
    locale: L, "form.status": String(n.payload.status ?? ""),
    ts: String(Math.floor(new Date(String(n.payload.last_at ?? "") || (extra.now ?? new Date())).getTime() / 1000) || Math.floor(Date.now() / 1000)),
  };
}

const fill = (s: string, v: Vars, esc: (x: string) => string) => s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (k in v ? esc(v[k]) : m));
const jsonEsc = (x: string) => JSON.stringify(x).slice(1, -1);
const enabled = <T extends { enabled: boolean; key: string }>(l: T[]) => l.filter((x) => x.enabled && x.key.trim());
const formEnc = (l: { key: string; value: string }[], v: Vars) => l.map((p) => `${encodeURIComponent(fill(p.key, v, (x) => x))}=${encodeURIComponent(fill(p.value, v, (x) => x))}`).join("&");

const slackEsc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// 시작 경로: 사이트(host) 와 경로만, 쿼리 문자열은 뺀다
export function siteAndPath(pageUrl: string) {
  try { const u = new URL(pageUrl); return `${u.host} · ${u.pathname}`; } catch { return ""; }
}
// 채널톡 Slack 알림 모양. 수신 웹훅으로는 스레드 댓글을 못 달아 후속 메시지도 새 메시지로 보낸다
export function slackBody(v: Vars) {
  const name = v["display.name"], ws = v["workspace.name"];
  const foot = siteAndPath(v.page_url);
  return {
    text: slackEsc(`${t(isLocale(v.locale) ? v.locale : DEFAULT_LOCALE, v.event === "conversation.opened" ? "mail.memberNewConversation.title" : "mail.memberNewMessage.title", { name })}${ws ? ` (${ws})` : ""}`),
    attachments: [{
      color: "#344FE0", title: slackEsc(name), title_link: v.url, text: slackEsc(v.lines.slice(0, 3000)),
      ...(foot ? { footer: slackEsc(foot) } : {}), ts: Number(v.ts), mrkdwn_in: ["text"],
    }],
  };
}

// 설문 변경 한 줄(예: 설문 '다목적 문의'를 보관했어요). 이벤트마다 문구 키가 하나다
export const formEventKey = (event: string, status?: string) => event === "form.status_changed" ? `webhook.form.status.${status || "closed"}` : `webhook.form.${event.slice(5)}`;
// 한국어 조사: 이름 끝 글자에 받침이 있으면 을과 이, 없으면 를과 가(영어 문구는 쓰지 않는다)
const josa = (name: string) => { const c = name.trim().charCodeAt(name.trim().length - 1) - 0xac00; const has = c >= 0 && c <= 11171 ? c % 28 !== 0 : false; return has ? { eul: "을", i: "이" } : { eul: "를", i: "가" }; };
export const formMessage = (L: Locale, event: string, status: string | undefined, name: string) => t(L, formEventKey(event, status), { name, ...josa(name) });
function formPresetBody(preset: string, v: Vars): unknown {
  const L = isLocale(v.locale) ? v.locale : DEFAULT_LOCALE;
  const msg = formMessage(L, v.event, v["form.status"], v["form.name"]);
  if (preset === "slack") return { text: slackEsc(msg), attachments: [{ color: "#344FE0", title: slackEsc(v["form.name"]), title_link: v.url, ...(v["workspace.name"] ? { footer: slackEsc(v["workspace.name"]) } : {}), ts: Number(v.ts), mrkdwn_in: ["text"] }] };
  if (preset === "discord") return { content: `**${msg}**\n${v.url}` };
  if (preset === "teams") return { text: `**${msg}**\n\n[${t(L, "webhook.teams.openLink")}](${v.url})` };
  return { text: `${msg}\n${v.url}` };
}

function presetBody(preset: string, v: Vars): unknown {
  if (v.event.startsWith("form.")) return formPresetBody(preset, v);
  const text = `${v.title}\n${v.lines}\n${v.url}`;
  if (preset === "slack") return slackBody(v);
  if (preset === "discord") return { content: `**${v.title}**\n${v.lines}\n${v.url}` };
  if (preset === "teams") return { text: `**${v.title}**\n\n${v.lines}\n\n[${t(isLocale(v.locale) ? v.locale : DEFAULT_LOCALE, "webhook.teams.openLink")}](${v.url})` };
  return { text };
}

// 보낼 요청을 만든다. 만들 수 없으면(JSON 깨짐 등) Error 를 던진다.
export function buildRequest(cfg: WebhookConfig, v: Vars, notificationId: string): BuiltRequest {
  let method: string = cfg.method;
  let body: string | null = null;
  let ctype = "application/json";
  const url = new URL(cfg.url);
  const headers: Record<string, string> = {};
  if (cfg.preset !== "custom") {
    method = "POST";
    body = JSON.stringify(presetBody(cfg.preset, v));
  } else {
    for (const q of enabled(cfg.query)) url.searchParams.append(fill(q.key, v, (x) => x), fill(q.value, v, (x) => x));
    for (const h of enabled(cfg.headers)) {
      const k = fill(h.key, v, (x) => x), val = fill(h.value, v, (x) => x);
      if (!noBreak(k) || !noBreak(val)) throw new Error("header_newline");
      headers[k] = val;
    }
    const b = cfg.body;
    if (method !== "GET" && b.type !== "none") {
      if (b.type === "form") { body = formEnc(enabled(b.form), v); ctype = "application/x-www-form-urlencoded"; }
      else if (b.type === "json") {
        body = fill(b.json, v, jsonEsc);
        try { JSON.parse(body); } catch { throw new Error("invalid_json"); }
      } else { body = fill(b.raw, v, (x) => x); ctype = b.content_type || "text/plain"; }
    }
  }
  if (method === "GET") body = null;
  // 우리 헤더가 이긴다(대소문자 무시로 사용자 값을 지운다)
  for (const k of Object.keys(headers)) if (["content-type", "x-quiry-signature", "x-quiry-notification"].includes(k.toLowerCase())) delete headers[k];
  if (body !== null) headers["Content-Type"] = ctype;
  headers["x-quiry-signature"] = signWebhook(cfg.secret, body ?? "");
  headers["x-quiry-notification"] = notificationId;
  return { method, url: url.toString(), headers, body };
}

const SENSITIVE = /^(authorization|proxy-authorization|cookie|x-api-key|x-auth-token)$/i;
// 미리 보기용: 서명은 앞뒤 4자만, 민감 헤더는 가린다
export function maskRequest(r: BuiltRequest): BuiltRequest {
  const headers = { ...r.headers };
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === "x-quiry-signature" && headers[k].length > 8) headers[k] = `${headers[k].slice(0, 4)}…${headers[k].slice(-4)}`;
    else if (SENSITIVE.test(k) || /token|secret|key/i.test(k)) headers[k] = "••••";
  }
  return { ...r, headers };
}

export type SendDeps = { fetch: typeof fetch; safeUrl: (u: string) => Promise<URL> };
const realDeps: SendDeps = { fetch: (...a) => fetch(...a), safeUrl };

export async function sendRequest(r: BuiltRequest, deps: SendDeps = realDeps) {
  const t0 = Date.now();
  try {
    const u = await deps.safeUrl(r.url);
    const res = await deps.fetch(u, { method: r.method, headers: r.headers, body: r.body ?? undefined, redirect: "manual", signal: AbortSignal.timeout(8000) });
    void res.body?.cancel().catch(() => {});
    const ok = res.ok;
    return { status: ok ? ("sent" as const) : ("failed" as const), error: ok ? undefined : `http_${res.status}`, response_status: res.status, duration_ms: Date.now() - t0 };
  } catch (e) {
    return { status: "failed" as const, error: String((e as Error).message).slice(0, 300), response_status: null, duration_ms: Date.now() - t0 };
  }
}

// 웹훅 어댑터. 받는 쪽 검증: hex(HMAC-SHA256(secret, 원문 body)) == 헤더 x-quiry-signature
// 옛 설정(url, secret 만 있음)은 custom + 고정 JSON 본문으로 읽어 그대로 나간다.
export const webhookAdapter: Adapter = {
  kind: "webhook",
  label: t(DEFAULT_LOCALE, "notify.adapter.webhook"),
  configSchema: z.object({ url: z.string().url(), secret: z.string().min(16) }).passthrough(),
  targetSchema: z.object({ url: z.string().url().optional() }).passthrough(),
  async send(n, target, config) {
    const url = String(target.url ?? config.url ?? "");
    if (!url) return { status: "skipped", error: "no_url" };
    // body 가 없는 옛 설정은 예전 고정 JSON 으로 보낸다(마이그레이션 뒤에도 같은 모양)
    const legacy = !config.body && (config.preset ?? "custom") === "custom";
    const parsed = webhookConfigSchema.safeParse({ ...config, url, ...(legacy ? { body: { type: "none" } } : {}) });
    if (!parsed.success) return { status: "failed", error: "invalid_config" };
    const cfg = parsed.data;
    try {
      const v = varsFor(n, { widget: String(n.payload.widget_name ?? ""), contact: { name: String(n.payload.contact_label ?? ""), email: String(n.payload.contact_email ?? "") }, includeContact: cfg.include_contact });
      const req = buildRequest(cfg, v, n.id);
      if (legacy) {
        req.body = JSON.stringify({ id: n.id, type: n.type, audience: n.audience, workspace_id: n.workspace_id, conversation_id: n.conversation_id, title: n.payload.title, lines: n.payload.lines, url: n.payload.url, sent_at: v.sent_at });
        req.headers["Content-Type"] = "application/json";
        req.headers["x-quiry-signature"] = signWebhook(cfg.secret, req.body);
      }
      const r = await sendRequest(req);
      return r;
    } catch (e) {
      return { status: "failed", error: String((e as Error).message).slice(0, 300) };
    }
  },
};
