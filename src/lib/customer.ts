import "server-only";
import { db, must, rpc } from "./db";
import { normEmail } from "./identity";
import { sendMail, mailLayout, esc } from "./mail";
import { t } from "./i18n";
import { anonLocale } from "./locale";
import { HttpError, loadWidget } from "./widget";
import {
  CODES_PER_HOUR, CODE_MAX_ATTEMPTS, HANDOFF_TTL_MS, exchangeHandoff, hashHandoff, newHandoffCode, COOKIE, SESSION_DAYS, hashCode, hashToken, judgeCode, newCode, newToken, pickMergeable, readCookie, type CodeRow,
} from "./customer-core";

const secret = () => process.env.QUIRY_LINK_SECRET || process.env.CRON_SECRET || "";
export type Purpose = "login" | "add";
export type DeviceRef = { ws: string; w: string; token: string };

// 코드 메일. 확인 코드 메일 문구는 위젯 것을 쓰고 보낸 이름만 quiry 로 한다
export async function sendCode(email: string, purpose: Purpose, accountId: string | null, lang: string | null) {
  const to = normEmail(email);
  if (!to) throw new HttpError(400, "invalid_email");
  if (purpose === "add") {
    const taken = must(await db().from("customer_emails").select("account_id").eq("email", to).maybeSingle()) as { account_id: string } | null;
    if (taken) throw new HttpError(409, taken.account_id === accountId ? "email_already_added" : "email_taken");
  }
  const since = new Date(Date.now() - 3600_000).toISOString();
  const sent = await db().from("customer_codes").select("id", { count: "exact", head: true }).eq("email", to).gte("created_at", since);
  if ((sent.count ?? 0) >= CODES_PER_HOUR) throw new HttpError(429, "too_many_codes");
  // 다시 받기: 이전 코드는 쓸 수 없게 한다
  await db().from("customer_codes").update({ consumed_at: new Date().toISOString() }).eq("email", to).eq("purpose", purpose).is("consumed_at", null);
  const code = newCode();
  must(await db().from("customer_codes").insert({ email: to, purpose, account_id: purpose === "add" ? accountId : null, code_hash: hashCode(code, secret()) }).select("id").single());
  const L = anonLocale(lang);
  const digits = [...code].map((d) => `<td width="52" height="64" align="center" valign="middle" style="width:52px;height:64px;border-radius:10px;border:1px solid #E9EBF2;background:#F6F7FA;color:#0B1020;font-size:28px;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace">${esc(d)}</td><td width="8"></td>`).join("");
  await sendMail({
    to, locale: L, subject: t(L, "mail.verifyCode.subject", { workspace: "quiry", code }),
    text: `${t(L, "mail.verifyCode.textCode", { code })}\n${t(L, "mail.verifyCode.instruction")}\n${t(L, "mail.verifyCode.footNote")}`,
    html: mailLayout({
      brand: { name: "quiry", logo: null }, preheader: t(L, "mail.verifyCode.preheader"), title: t(L, "mail.verifyCode.title"),
      body: `<table role="presentation" cellpadding="0" cellspacing="0" aria-label="${esc(t(L, "mail.verifyCode.ariaLabel", { code }))}" style="margin:0 0 16px"><tr>${digits}</tr></table><p style="margin:0;color:#5B6172">${esc(t(L, "mail.verifyCode.instruction"))}</p>`,
      footNote: t(L, "mail.verifyCode.footNote"), sentBy: false,
    }, L),
  });
}

// 코드 확인. 성공하면 사용 처리한다. 틀리면 시도 횟수를 올린다
async function consumeCode(email: string, purpose: Purpose, accountId: string | null, code: string) {
  const to = normEmail(email);
  if (!to) throw new HttpError(400, "invalid_email");
  let q = db().from("customer_codes").select("id,code_hash,attempts,expires_at,consumed_at").eq("email", to).eq("purpose", purpose).is("consumed_at", null);
  if (purpose === "add") q = q.eq("account_id", accountId!);
  const row = must(await q.order("created_at", { ascending: false }).limit(1).maybeSingle()) as (CodeRow & { id: string }) | null;
  // 시도 횟수를 먼저 올려 두면 동시에 여러 번 맞춰 봐도 5회를 넘지 못한다
  if (row && row.attempts < CODE_MAX_ATTEMPTS) await db().from("customer_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id).eq("attempts", row.attempts);
  const r = judgeCode(row, code, secret());
  if (r !== "ok") throw new HttpError(r === "too_many_attempts" ? 429 : 400, r);
  await db().from("customer_codes").update({ consumed_at: new Date().toISOString() }).eq("id", row!.id);
  return to;
}

// 이 기기(위젯 방문자 토큰들)의 연락처 중 연락처 이메일이 이 이메일과 같은 것만 계정에 합친다
async function mergeDevice(accountId: string, email: string, devices: DeviceRef[]) {
  const ids: string[] = [];
  for (const d of devices.slice(0, 20)) {
    try {
      const ctx = await loadWidget(d.ws, d.w);
      const { data } = await db().auth.getUser(d.token);
      if (!data.user) continue;
      const r = await rpc<{ contact_id: string }>("ensure_device", { p_ws: ctx.workspace.id, p_auth_user: data.user.id, p_user_agent: "" });
      ids.push(r.contact_id);
    } catch { /* 이 사이트 토큰만 건너뛴다 */ }
  }
  if (!ids.length) return 0;
  const idents = must(await db().from("contact_identities").select("contact_id,kind,value").in("contact_id", ids).eq("kind", "email").eq("value", email)) as { contact_id: string; kind: string; value: string }[];
  const pick = pickMergeable(ids, idents, email);
  if (pick.length) await db().from("customer_contacts").upsert(pick.map((contact_id) => ({ account_id: accountId, contact_id })), { onConflict: "account_id,contact_id", ignoreDuplicates: true });
  return pick.length;
}

export async function verifyLogin(email: string, code: string, devices: DeviceRef[]) {
  const to = await consumeCode(email, "login", null, code);
  let acc = must(await db().from("customer_emails").select("account_id").eq("email", to).maybeSingle()) as { account_id: string } | null;
  if (!acc) {
    const a = must(await db().from("customer_accounts").insert({}).select("id").single()) as { id: string };
    const ins = await db().from("customer_emails").insert({ account_id: a.id, email: to });
    if (ins.error) { // 동시에 같은 이메일로 가입한 경우: 먼저 된 계정을 쓴다
      await db().from("customer_accounts").delete().eq("id", a.id);
      acc = must(await db().from("customer_emails").select("account_id").eq("email", to).single()) as { account_id: string };
    } else acc = { account_id: a.id };
  }
  const token = newToken();
  must(await db().from("customer_sessions").insert({ account_id: acc.account_id, token_hash: hashToken(token), expires_at: new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString() }).select("id").single());
  const merged = await mergeDevice(acc.account_id, to, devices);
  return { token, accountId: acc.account_id, merged };
}

export type CustomerSession = { id: string; accountId: string };
export async function authCustomer(req: Request): Promise<CustomerSession> {
  const tok = readCookie(req.headers.get("cookie"), COOKIE);
  if (!tok) throw new HttpError(401, "unauthorized");
  const s = must(await db().from("customer_sessions").select("id,account_id,expires_at").eq("token_hash", hashToken(tok)).maybeSingle()) as { id: string; account_id: string; expires_at: string } | null;
  if (!s || Date.parse(s.expires_at) <= Date.now()) throw new HttpError(401, "invalid_session");
  return { id: s.id, accountId: s.account_id };
}

export async function addEmail(s: CustomerSession, email: string, code: string, devices: DeviceRef[]) {
  const to = await consumeCode(email, "add", s.accountId, code);
  const r = await db().from("customer_emails").insert({ account_id: s.accountId, email: to });
  if (r.error) throw new HttpError(409, "email_taken");
  const merged = await mergeDevice(s.accountId, to, devices);
  return { email: to, merged };
}

// 내 정보: 이메일 알림 스위치와 이 기기의 앱 알림 구독
export async function myPrefs(s: CustomerSession) {
  const a = must(await db().from("customer_accounts").select("email_notify").eq("id", s.accountId).maybeSingle()) as { email_notify: boolean } | null;
  return { email_notify: a?.email_notify ?? true };
}
export async function setEmailNotify(s: CustomerSession, on: boolean) {
  must(await db().from("customer_accounts").update({ email_notify: on }).eq("id", s.accountId));
}
export async function savePush(s: CustomerSession, sub: { endpoint?: unknown; keys?: unknown }) {
  const k = (sub.keys ?? {}) as { p256dh?: unknown; auth?: unknown };
  if (typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) || typeof k.p256dh !== "string" || typeof k.auth !== "string") throw new HttpError(400, "invalid_subscription");
  must(await db().from("customer_push_subs").upsert({ account_id: s.accountId, session_id: s.id, endpoint: sub.endpoint, subscription: { endpoint: sub.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } } }, { onConflict: "endpoint" }));
}
export async function hasPush(s: CustomerSession) {
  const r = await db().from("customer_push_subs").select("id").eq("session_id", s.id).limit(1);
  return (r.data?.length ?? 0) > 0;
}
export async function dropPush(s: CustomerSession) {
  await db().from("customer_push_subs").delete().eq("session_id", s.id);
}

export async function myEmails(s: CustomerSession) {
  return must(await db().from("customer_emails").select("email,verified_at").eq("account_id", s.accountId).order("created_at")) as { email: string; verified_at: string }[];
}

// 로그아웃: 이 기기의 앱 알림 구독과 세션을 지운다
export async function logout(s: CustomerSession) {
  await db().from("customer_push_subs").delete().eq("session_id", s.id);
  await db().from("customer_sessions").delete().eq("id", s.id);
}

// 위젯 방문자 -> /c/. 발급은 위젯 인증을 통과한 방문자의 연락처에 묶고, 교환은 코드를 지우며(한 번만) 그 연락처의 계정 세션을 만든다
export async function issueHandoff(workspaceId: string, contactId: string) {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const sent = await db().from("customer_handoffs").select("id", { count: "exact", head: true }).eq("contact_id", contactId).gte("created_at", since);
  if ((sent.count ?? 0) >= 30) throw new HttpError(429, "too_many_codes");
  const code = newHandoffCode();
  must(await db().from("customer_handoffs").insert({ workspace_id: workspaceId, contact_id: contactId, code_hash: hashHandoff(code, secret()), expires_at: new Date(Date.now() + HANDOFF_TTL_MS).toISOString() }).select("id").single());
  return code;
}

export async function redeemHandoff(code: string, ws: string | null) {
  // delete ... returning 이라 동시에 두 번 보내도 한 쪽만 행을 받는다
  const store = { take: async (hash: string) => (must(await db().from("customer_handoffs").delete().eq("code_hash", hash).select("workspace_id,contact_id,expires_at").maybeSingle()) as { workspace_id: string; contact_id: string; expires_at: string } | null) };
  let row;
  try { row = await exchangeHandoff(store, code, secret(), ws); } catch (e) { if ((e as Error).message === "handoff_invalid") throw new HttpError(400, "handoff_invalid"); throw e; }
  // 이 연락처가 이미 계정에 묶여 있으면 그 계정을 쓴다. 없으면 이메일 없는 계정을 새로 만든다
  let link = must(await db().from("customer_contacts").select("account_id").eq("contact_id", row.contact_id).limit(1).maybeSingle()) as { account_id: string } | null;
  if (!link) {
    const a = must(await db().from("customer_accounts").insert({}).select("id").single()) as { id: string };
    must(await db().from("customer_contacts").insert({ account_id: a.id, contact_id: row.contact_id }));
    link = { account_id: a.id };
  }
  const token = newToken();
  must(await db().from("customer_sessions").insert({ account_id: link.account_id, token_hash: hashToken(token), expires_at: new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString() }).select("id").single());
  return { token, accountId: link.account_id };
}
