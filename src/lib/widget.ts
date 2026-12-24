import "server-only";
import { claimedSlug } from "./claimable";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { selectMsgs } from "@/lib/chat/server";
import { db, must, rpc } from "./db";
import { noteWho } from "./access-log";
import { resolveLinkKey } from "./linkkey";
import { mergeTheme, type Theme } from "./theme";
import { sendMail, mailLayout, esc } from "./mail";
import type { AvatarFields } from "./avatar";
import { customerView } from "./agent-display";
import { signAvatar } from "./avatar-sign";
import { t } from "./i18n";
import { widgetLocale } from "./locale";
import { signedView } from "./reply";
import { agentSubject, effectiveSite, mailFrom, siteSettings, type SiteRow } from "./site-view";
import { hideBrandOf } from "@/lib/brand";
import { loadPlanTable } from "./plan-load";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type WidgetCtx = {
  workspace: { id: string; slug: string; name: string; plan?: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; hide_brand?: boolean; theme: Theme; settings: Record<string, unknown> };
  widget: SiteRow & {
    id: string; key: string; name: string; theme_override: Theme; settings: Record<string, unknown>; identity_secret: string;
    allowed_origins: string[]; page_slug: string | null; favicon_origin: string | null; favicon_fetched_at: string | null; faq: { q: string; a: string }[];
  };
};

const cache = new Map<string, { at: number; v: WidgetCtx }>();
import { claimableState } from "./claimable-limits";
export async function loadWidget(wsSlug: string, widgetKey: string): Promise<WidgetCtx> {
  const k = `${wsSlug}/${widgetKey}`;
  const hit = cache.get(k);
  await loadPlanTable();
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const ws = must(await db().from("workspaces").select("*,workspace_app_packs(pack)").eq("slug", wsSlug).maybeSingle()) as (WidgetCtx["workspace"] & { deleted_at?: string | null; locked_at?: string | null }) | null;
  if (!ws || ws.deleted_at || ws.locked_at) throw new HttpError(404, "workspace_not_found"); // 삭제 예약되거나 잠긴(Free 1개만 남김) 워크스페이스는 위젯을 닫는다
  let w = must(await db().from("widgets").select("id,key,name,theme_override,settings,identity_secret,allowed_origins,page_slug,favicon_origin,favicon_fetched_at,faq,overrides,display_name,favicon_url,agent_source,agent_display,agent_avatar,widget_locale,business_hours,privacy_url,intro_title,intro_body,contact_required,notify_operator,notify_contact,mail_from_name,mail_reply_to").eq("workspace_id", ws.id).eq("key", widgetKey).maybeSingle()) as WidgetCtx["widget"] | null;
  if (!w && wsSlug.startsWith("tmp-")) { // 연결된 임시 주소: 설치 코드는 그대로 두고 고른 워크스페이스의 사이트로 이어 준다
    const to = await claimedSlug(wsSlug);
    if (to) { const v = await loadWidget(to, widgetKey); cache.set(k, { at: Date.now(), v }); return v; }
  }
  if (!w) throw new HttpError(404, "widget_not_found");
  if ((await claimableState(ws)) === "expired") throw new HttpError(404, "workspace_not_found"); // 기한이 지난 임시 워크스페이스는 조용히 닫는다
  const v = { workspace: ws, widget: effectiveSite(ws as never, w) }; // 이 뒤로는 합친 값만 쓴다
  cache.set(k, { at: Date.now(), v });
  return v;
}

// 저장 직후 호출: 이 인스턴스의 메모리 캐시와 CDN 의 config 응답을 비운다. key 가 없으면 워크스페이스의 모든 사이트.
// 다른 인스턴스의 메모리 캐시(최대 60초)와 브라우저 캐시(30초)는 비울 수 없다. 오류는 삼키고 로그만 남긴다(저장은 성공해야 한다)
const tagPart = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");
export const widgetCacheTags = (wsSlug: string, widgetKey: string) => `qw-${tagPart(wsSlug)},qw-${tagPart(wsSlug)}-${tagPart(widgetKey)}`;
export function forgetWidget(wsSlug: string, widgetKey?: string) {
  for (const k of [...cache.keys()]) if (widgetKey === undefined ? k.startsWith(`${wsSlug}/`) : k === `${wsSlug}/${widgetKey}`) cache.delete(k);
}
export async function purgeWidgetConfig(wsSlug: string, widgetKey?: string) {
  try {
    forgetWidget(wsSlug, widgetKey);
    // 개발 환경과 자체 호스팅에는 CDN 이 없다
    if (process.env.VERCEL) await dangerouslyDeleteByTag(widgetKey === undefined ? `qw-${tagPart(wsSlug)}` : `qw-${tagPart(wsSlug)}-${tagPart(widgetKey)}`);
  } catch (e) { console.error("widget_purge_failed", e); }
}

// 이 사이트의 값을 담은 settings(언어, 운영 시간, 응대 표시). 두 사이트의 값은 섞이지 않는다
export const siteOf = (c: WidgetCtx) => siteSettings(c.workspace.settings, c.widget);
// 고객에게 보일 응대 주체(사이트 이름과 파비콘, 또는 워크스페이스 이름과 로고)
export const subjectOf = (c: WidgetCtx) => agentSubject({ ...c.workspace }, c.widget);
// 이름과 로고는 응대 주체를 따른다(사이트면 사이트 이름과 파비콘, 워크스페이스면 워크스페이스 이름과 로고)
export const widgetTheme = (c: WidgetCtx): Theme => {
  const t = mergeTheme(c.workspace.theme, c.widget.theme_override), s = subjectOf(c);
  return { ...t, name: s.theme.name, logo: { ...t.logo, light: s.theme.logo.light as string | null } };
};

// 위젯 요청 인증: 익명 로그인 토큰 -> 기기와 고객
export type Visitor = WidgetCtx & { authUserId: string; deviceId: string; contactId: string };
export async function authVisitor(req: Request): Promise<Visitor> {
  const u = new URL(req.url);
  const ws = req.headers.get("x-quiry-workspace") ?? u.searchParams.get("ws");
  const wk = req.headers.get("x-quiry-widget") ?? u.searchParams.get("w");
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!ws || !wk || !token) throw new HttpError(401, "unauthorized");
  const ctx = await loadWidget(ws, wk);
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "invalid_session");
  const r = await rpc<{ device_id: string; contact_id: string }>("ensure_device", {
    p_ws: ctx.workspace.id, p_auth_user: data.user.id, p_user_agent: req.headers.get("user-agent") ?? "",
  });
  noteWho({ workspaceId: ctx.workspace.id, visitorId: r.contact_id });
  return { ...ctx, authUserId: data.user.id, deviceId: r.device_id, contactId: r.contact_id };
}

export function fail(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  const msg = (e as Error).message ?? "error";
  if (status === 500) console.error(e);
  const known = /^(conversation_not_found|device_not_found|forbidden)/.test(msg);
  return Response.json({ error: status === 500 && !known ? "server_error" : msg }, { status: known && status === 500 ? 400 : status });
}

// 로그인 사이트가 넘긴 사용자 서명 확인: hex(HMAC-SHA256(identity_secret, id))
export function verifyIdentityHash(secret: string, id: string, hash: string) {
  const exp = createHmac("sha256", secret).update(id).digest("hex");
  const a = Buffer.from(exp), b = Buffer.from(hash ?? "");
  return a.length === b.length && timingSafeEqual(a, b);
}

// 확인 코드
// 서버 비밀값을 쓰는 HMAC. 6자리 코드는 salt 없는 해시면 DB 유출 시 바로 역산되므로 비밀값이 필요하다.
// 10분 만료(expires_at)와 5회 시도 제한은 checkVerification 이 강제한다. 비밀값은 출력하지 않는다.
const hashCode = (code: string) => {
  const s = process.env.QUIRY_LINK_SECRET || process.env.CRON_SECRET;
  if (!s) throw new Error("link_secret_missing");
  return createHmac("sha256", s).update(`verify:${code}`).digest("hex");
};
// lang: 요청의 Accept-Language. 위젯 언어가 auto 일 때 방문자 브라우저 언어로 코드 메일의 언어를 고른다
export async function startVerification(v: Visitor, kind: "email" | "phone", value: string, lang?: string | null) {
  if (kind === "phone") throw new HttpError(400, "phone_verification_unavailable");
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const sent = await db().from("verification_codes").select("id", { count: "exact", head: true })
    .eq("workspace_id", v.workspace.id).eq("value", value).gte("created_at", since);
  if ((sent.count ?? 0) >= 5) throw new HttpError(429, "too_many_codes");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  must(await db().from("verification_codes").insert({
    workspace_id: v.workspace.id, device_id: v.deviceId, kind, value, code_hash: hashCode(code),
  }).select("id").single());
  const L = widgetLocale(siteOf(v), lang);
  const subj = subjectOf(v);
  const brand = subj.theme.name;
  const logo = (subj.theme.logo.light as string | null) ?? null;
  const addr = (process.env.MAIL_FROM ?? "").match(/<([^>]+)>/)?.[1] ?? "noreply@no-reply.proofer.tech";
  const digits = [...code].map((d) => `<td width="52" height="64" align="center" valign="middle" style="width:52px;height:64px;border-radius:10px;border:1px solid #E9EBF2;background:#F6F7FA;color:#0B1020;font-size:28px;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace">${esc(d)}</td><td width="8"></td>`).join("");
  await sendMail({
    to: value, workspaceId: v.workspace.id,
    from: mailFrom(v.widget, addr) ?? `${brand.replace(/[<>"\\\r\n,;:@]/g, " ").replace(/\s+/g, " ").trim() || "quiry"} <${addr}>`,
    replyTo: v.widget.mail_reply_to ?? undefined,
    subject: t(L, "mail.verifyCode.subject", { workspace: brand, code }),
    locale: L,
    text: `${t(L, "mail.verifyCode.textCode", { code })}\n${t(L, "mail.verifyCode.instruction")}\n${t(L, "mail.verifyCode.footNote")}`,
    html: mailLayout({
      brand: { name: brand, logo }, preheader: t(L, "mail.verifyCode.preheader"), title: t(L, "mail.verifyCode.title"),
      body: `<table role="presentation" cellpadding="0" cellspacing="0" aria-label="${esc(t(L, "mail.verifyCode.ariaLabel", { code }))}" style="margin:0 0 16px"><tr>${digits}</tr></table><p style="margin:0;color:#5B6172">${esc(t(L, "mail.verifyCode.instruction"))}</p>`,
      footNote: t(L, "mail.verifyCode.footNote"), sentBy: true, hideBrand: hideBrandOf(v.workspace, "chat"),
    }, L),
  });
}

export async function checkVerification(v: Visitor, kind: string, value: string, code: string) {
  const row = must(await db().from("verification_codes").select("*").eq("device_id", v.deviceId).eq("kind", kind).eq("value", value)
    .is("consumed_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle()) as
    { id: string; code_hash: string; attempts: number } | null;
  if (!row) throw new HttpError(400, "code_expired");
  if (row.attempts >= 5) throw new HttpError(429, "too_many_attempts");
  await db().from("verification_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
  const ok = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(code.trim())));
  if (!ok) throw new HttpError(400, "code_mismatch");
  await db().from("verification_codes").update({ consumed_at: new Date().toISOString() }).eq("id", row.id);
}

// 고객에게 보이는 대화와 메시지(내부 메모 제외)
export async function listMyConversations(v: Visitor) {
  return must(await db().from("conversations")
    .select("id,status,last_message_at,last_message_preview,last_message_sender,contact_unread_count,created_at,widget_id")
    .eq("workspace_id", v.workspace.id).eq("contact_id", v.contactId)
    .order("last_message_at", { ascending: false }).limit(50)) as Record<string, unknown>[];
}

export async function myConversation(v: Visitor, id: string) {
  // uuid 가 아닌 값도 없는 문의와 같은 응답(DB 오류로 다른 응답이 나가면 문의 id 의 모양이 드러난다)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(404, "conversation_not_found");
  const c = must(await db().from("conversations").select("id,status,contact_id,created_at,contact_last_read_at,has_full_history,import_id,notify_declined_at,form_id")
    .eq("id", id).maybeSingle()) as { contact_id: string; form_id: string | null } | null;
  if (!c || c.contact_id !== v.contactId) throw new HttpError(404, "conversation_not_found");
  const msgs = await selectMsgs<{ sender_type: string; sender_account_id: string | null; ai?: boolean; sender_view?: unknown }>("id,sender_type,body,attachments,created_at,sender_account_id,ai,sender_view",
    (cols) => db().from("messages").select(cols).eq("conversation_id", id).eq("kind", "message").order("created_at"));
  const ids = [...new Set(msgs.filter((m) => !m.sender_view).map((m) => m.sender_account_id).filter(Boolean))] as string[];
  const accs = ids.length ? (must(await db().from("accounts").select("id,name,avatar_url,avatar_animal,avatar_color").in("id", ids)) as ({ id: string; name: string | null } & AvatarFields)[]) : [];
  // 위젯에는 설정한 방식으로 바꾼 이름과 그림만 내린다(실명과 멤버 사진 주소는 방식에 따라 빠진다)
  const ops: { id: string; name: string; avatar_url: string | null; avatar_bg: string | null; avatar_letter: string | null; ai?: boolean }[] =
    (await Promise.all(accs.map((a) => signAvatar(a)))).map((a) => { const x = customerView(subjectOf(v), a); return { id: a.id, name: x.name, avatar_url: x.avatar, avatar_bg: x.bg, avatar_letter: x.letter }; });
  // 보낸 때 이름을 저장해 둔 메시지는 저장된 값으로 그린다. 같은 값끼리 묶어 sender_account_id 자리에 묶음 키를 넣으면 화면은 그대로 같은 사람 묶음으로 센다
  const keyOf = new Map<string, string>();
  for (const m of msgs) {
    const sv = m.sender_type === "operator" ? await signedView(m.sender_view) : null;
    delete m.sender_view;
    if (!sv) continue;
    const k = `v:${sv.name}|${sv.avatar ?? ""}|${sv.bg ?? ""}|${m.ai ? 1 : 0}`;
    if (!keyOf.has(k)) { keyOf.set(k, `v${keyOf.size}`); ops.push({ id: `v${keyOf.size - 1}`, name: sv.name, avatar_url: sv.avatar, avatar_bg: sv.bg, avatar_letter: sv.letter, ai: !!m.ai }); }
    m.sender_account_id = keyOf.get(k)!;
  }
  return { conversation: c, messages: msgs, operators: ops, formCard: await customerFormCard(c.form_id, id, msgs[0]) };
}

// 설문으로 시작한 대화의 카드: 고객이 보낸 보이는 질문과 답 전체(숨긴 질문은 뺀다). 첫 메시지 대신 이 카드를 그린다.
// 보이는 질문만, 답이 있는 것만 질문 순서대로. 숨긴 질문은 어떤 경우에도 넣지 않는다
export function cardRows(questions: { key: string; label: string; hidden: boolean }[], answers: Record<string, unknown> | null | undefined) {
  const val = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));
  return questions.filter((q) => !q.hidden).map((q) => ({ label: q.label || q.key, value: val(answers?.[q.key]) })).filter((x) => x.value);
}
export type CustomerFormCard = { title: string; at: string; message_id: string; rows: { label: string; value: string }[] };
async function customerFormCard(formId: string | null, convId: string, first?: { id?: string; sender_type: string; created_at?: string }): Promise<CustomerFormCard | null> {
  if (!formId || !first?.id || first.sender_type !== "contact") return null;
  const [form, qs, res] = await Promise.all([
    db().from("forms").select("title").eq("id", formId).maybeSingle(),
    db().from("form_questions").select("key,label,hidden,position").eq("form_id", formId).eq("hidden", false).order("position"),
    db().from("form_responses").select("answers,created_at").eq("form_id", formId).eq("conversation_id", convId).eq("draft", false).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const f = must(form) as { title: string } | null, r = must(res) as { answers: Record<string, unknown>; created_at: string } | null;
  if (!f || !r) return null;
  const rows = cardRows(must(qs) as { key: string; label: string; hidden: boolean }[], r.answers);
  return { title: f.title, at: first.created_at ?? r.created_at, message_id: first.id, rows };
}

export async function myIdentities(v: Visitor) {
  return must(await db().from("contact_identities").select("kind,value,verified_at,notify").eq("contact_id", v.contactId)) as
    { kind: string; value: string; verified_at: string | null; notify: boolean }[];
}

// 알림 링크 열쇠 확인. 서명 불량, 다른 워크스페이스나 문의, 연락처 불일치, 식별자 삭제는 모두 invalid(위젯 홈).
// 만료면 expired + 이메일을 돌려 확인 화면을 채운다. 맞으면 이 기기를 그 연락처에 붙인다(이메일 확인을 마친 것과 같은 효과).
export async function openByLinkKey(v: Visitor, convId: string, key: string) {
  const k = await resolveLinkKey(key);
  if (!k || k.ws !== v.workspace.id || k.conv !== convId) return { status: "invalid" as const };
  const conv = must(await db().from("conversations").select("contact_id,workspace_id").eq("id", convId).maybeSingle()) as { contact_id: string; workspace_id: string } | null;
  if (!conv || conv.workspace_id !== k.ws || conv.contact_id !== k.contact) return { status: "invalid" as const };
  const ident = must(await db().from("contact_identities").select("kind").eq("contact_id", k.contact).eq("kind", k.kind).eq("value", k.value).maybeSingle());
  if (!ident) return { status: "invalid" as const };
  if (Date.now() >= k.exp) return { status: "expired" as const, kind: k.kind, value: k.value };
  if (v.contactId !== k.contact) {
    // 이 기기가 이미 확인된 이메일이나 전화번호를 가진 다른 고객이면 합치지 않는다(합치면 두 고객이 한 연락처가 된다)
    const own = must(await db().from("contact_identities").select("kind").eq("contact_id", v.contactId).not("verified_at", "is", null).limit(1)) as unknown[];
    if (own.length) return { status: "invalid" as const };
    const r = await rpc<{ contact_id: string }>("cmd_contact_verified", { p_device: v.deviceId, p_kind: k.kind, p_value: k.value, p_via: "link" });
    v.contactId = r.contact_id;
  }
  await rpc("emit_event", {
    p_ws: k.ws, p_type: "contact.device_linked_by_link", p_agg_type: "contact", p_agg_id: v.contactId,
    p_actor: { type: "contact", id: v.contactId }, p_payload: { contact_id: v.contactId, conversation_id: convId, device_id: v.deviceId, visibility: "internal" },
  });
  return { status: "opened" as const };
}
