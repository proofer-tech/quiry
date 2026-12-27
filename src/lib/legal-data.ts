import "server-only";
import { db, must } from "./db";
import { eventTimes } from "./contact-consent";
import { legalNow } from "./legal-data-public";
import { TEXT_COLS } from "./term-public";
import type { LegalText } from "./legal-edition";

// 공개 약관 페이지와 판 조회 API 가 쓰는 배포 버전 읽기. deploy_note 는 읽지 않는다(TEXT_COLS)
export async function loadLegalTexts(itemId: string): Promise<LegalText[]> {
  return must(await db().from("consent_texts").select(`${TEXT_COLS},posted_on`).eq("item_id", itemId).not("published_at", "is", null)) as LegalText[];
}

import { QUIRY_LEGAL_ITEMS, QUIRY_LEGAL_SITE } from "./legal";
import { dbDeps, runCollect, type CollectDeps } from "./collect";
import { baseUrl } from "./base-url";
import { createHmac } from "node:crypto";

// 약관 동의는 고객사와 같은 공개 수집 경로(runCollect, 서명한 회원 id)로 사이트 quiry 의 항목에 남긴다. 회원 id 는 계정 id 다.
// 옛 기록(terms_acceptances)은 이력으로 읽기만 하고, 새 동의는 거기에 쓰지 않는다. 읽기는 오류를 비어 있음으로 본다.
const DOCS = ["terms", "dpa"] as const;
type Doc = (typeof DOCS)[number];

type Site = { workspace_id: string; identity_secret: string };
const site = async () => must(await db().from("widgets").select("workspace_id,identity_secret").eq("id", QUIRY_LEGAL_SITE).maybeSingle()) as Site | null;

/** 계정을 사이트 quiry 의 고객(external_id = 계정 id, 이메일)으로 알리고 docs 에 동의를 남긴다. 출처는 서비스 주소(baseUrl).
 *  runCollect 가 false 면 계정 id 와 단계만 오류 로그로 남긴다(이메일은 남기지 않는다). 가입을 막지 않고, 빠진 동의는 다음 콘솔 방문의 LegalNotice 가 다시 받는다 */
export async function sendGrant(deps: CollectDeps, s: Site, accountId: string, a: { email: string | null; name: string | null } | null, docs: readonly Doc[], log: (...x: unknown[]) => void = console.error) {
  const origin = new URL(baseUrl()).origin;
  const ctx = { wsId: s.workspace_id, secret: s.identity_secret, allowed: [origin] };
  const user = { id: accountId, hash: createHmac("sha256", s.identity_secret).update(accountId).digest("hex") };
  const v = `acct-${accountId}`;
  const fail = (step: string) => log("signup_consent_failed", { accountId, step });
  if (!(await runCollect(deps, ctx, origin, { v, t: "identify", user: { ...user, email: a?.email ?? undefined, name: a?.name ?? undefined } }))) fail("identify");
  for (const d of docs) if (!(await runCollect(deps, ctx, origin, { v, t: "consent", item: QUIRY_LEGAL_ITEMS[d], on: true, s: "api", user }))) fail(d);
}

async function grant(accountId: string) {
  const [now, s, acc] = await Promise.all([legalNow(), site(), db().from("accounts").select("email,name").eq("id", accountId).maybeSingle()]);
  const docs = DOCS.filter((d) => now[d]);
  if (!s || !docs.length) return;
  await sendGrant(dbDeps(s.workspace_id, "quiry-server", QUIRY_LEGAL_SITE), s, accountId, acc.data as { email: string | null; name: string | null } | null, docs);
}

/** 가입(처음 로그인) 때 이용약관과 처리위탁 약관의 현재 버전을 기록한다. 시행 중인 버전이 없으면 그 문서는 기록하지 않는다.
 *  기록이 던져도 가입은 막지 않는다(계정 id 만 로그에 남기고, 다음 콘솔 방문의 LegalNotice 가 다시 받는다) */
export async function recordSignupConsent(accountId: string) {
  try { await grant(accountId); } catch { console.error("signup_consent_failed", { accountId, step: "throw" }); }
}

/** 한 번도 동의하지 않은 계정에 안내를 띄울지. 버전이 바뀌어도 이미 동의한 계정에는 다시 묻지 않는다(변경은 알림으로 한다) */
export async function needsConsentNotice(accountId: string): Promise<boolean> {
  const now = await legalNow();
  const need = DOCS.filter((d) => now[d]);
  if (!need.length) return false;
  const r = await db().from("terms_acceptances").select("doc,edition").eq("account_id", accountId);
  if (r.error) return false;
  const s = await site();
  const c = s ? await db().from("contacts").select("id").eq("workspace_id", s.workspace_id).eq("external_id", accountId).is("deleted_at", null).limit(1) : null;
  const k = c?.data?.[0] ? await db().from("consents").select("item_id").eq("contact_id", c.data[0].id as string).eq("status", "granted") : null;
  const done = new Set((k?.data ?? []).map((x) => x.item_id as string));
  return need.some((d) => !(r.data ?? []).some((x) => x.doc === d) && !done.has(QUIRY_LEGAL_ITEMS[d]));
}

export async function acceptConsent(accountId: string, _workspaceId: string) {
  await grant(accountId);
}

/** 고객들 가운데 이 문구에 가장 최근 동의한 사람. 시각은 상태를 만든 이벤트의 occurred_at 이다 */
export async function latestGrant(contactIds: string[], itemId: string, textId: string): Promise<{ contact_id: string; at: string } | null> {
  if (!contactIds.length) return null;
  const k = await db().from("consents").select("contact_id,event_id").in("contact_id", contactIds).eq("item_id", itemId).eq("text_id", textId).eq("status", "granted");
  const rows = (k.data ?? []) as { contact_id: string; event_id: number }[];
  const at = await eventTimes(rows.map((r) => r.event_id));
  return rows.map((r) => ({ contact_id: r.contact_id, at: at.get(r.event_id)! })).sort((a, b) => (a.at < b.at ? 1 : -1))[0] ?? null;
}

/** 이 워크스페이스 멤버 중 현재 버전 처리위탁 약관에 가장 최근 동의한 사람 */
export async function latestAcceptance(workspaceId: string, ownerId: string | null): Promise<{ name: string; at: string } | null> {
  const dpa = (await legalNow()).dpa;
  if (!dpa) return null;
  const m = await db().from("memberships").select("account_id").eq("workspace_id", workspaceId).eq("status", "active");
  const ids = [...new Set([...(m.data ?? []).map((x) => x.account_id as string), ...(ownerId ? [ownerId] : [])])];
  if (!ids.length) return null;
  const r = await db().from("terms_acceptances").select("account_id,accepted_at").in("account_id", ids).eq("doc", "dpa").eq("text_id", dpa.text.id).order("accepted_at", { ascending: false }).limit(1);
  let row = r.data?.[0] as { account_id: string; accepted_at: string } | undefined;
  if (r.error) return null;
  // 새 동의는 사이트 quiry 의 고객(회원 id = 계정 id)에 남는다
  const s = await site();
  const cs = s ? await db().from("contacts").select("id,external_id").eq("workspace_id", s.workspace_id).in("external_id", ids) : null;
  const byId = new Map((cs?.data ?? []).map((c) => [c.id as string, c.external_id as string]));
  const n = await latestGrant([...byId.keys()], QUIRY_LEGAL_ITEMS.dpa, dpa.text.id);
  if (n && (!row || n.at > row.accepted_at)) row = { account_id: byId.get(n.contact_id)!, accepted_at: n.at };
  if (!row) return null;
  const a = await db().from("accounts").select("name,email").eq("id", row.account_id).maybeSingle();
  const acc = a.data as { name: string | null; email: string } | null;
  return { name: acc?.name || acc?.email || "", at: row.accepted_at };
}

export async function readPrivacyUrl(workspaceId: string): Promise<string | null> {
  const r = await db().from("workspaces").select("privacy_url").eq("id", workspaceId).maybeSingle();
  return r.error ? null : ((r.data as { privacy_url: string | null } | null)?.privacy_url ?? null);
}

/** https 주소만 받는다. 비우면 null */
export function parsePrivacyUrl(raw: string): string | null | "invalid" {
  const v = raw.trim();
  if (!v) return null;
  if (v.length > 500) return "invalid";
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password ? u.toString() : "invalid"; } catch { return "invalid"; }
}
