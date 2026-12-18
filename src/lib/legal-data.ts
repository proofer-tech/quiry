import "server-only";
import { db, must } from "./db";
import { legalNow } from "./legal-data-public";
import { TEXT_COLS } from "./term-public";
import type { LegalText } from "./legal-edition";

// 공개 약관 페이지와 판 조회 API 가 쓰는 배포 버전 읽기. deploy_note 는 읽지 않는다(TEXT_COLS)
export async function loadLegalTexts(itemId: string): Promise<LegalText[]> {
  return must(await db().from("consent_texts").select(`${TEXT_COLS},posted_on`).eq("item_id", itemId).not("published_at", "is", null)) as LegalText[];
}

import { QUIRY_LEGAL_ITEMS, QUIRY_LEGAL_SITE } from "./legal";
import { dbDeps, runCollect } from "./collect";
import { createHmac } from "node:crypto";

// 약관 동의는 고객사와 같은 공개 수집 경로(runCollect, 서명한 회원 id)로 사이트 quiry 의 항목에 남긴다. 회원 id 는 계정 id 다.
// 옛 기록(terms_acceptances)은 이력으로 읽기만 하고, 새 동의는 거기에 쓰지 않는다. 읽기는 오류를 비어 있음으로 본다.
const DOCS = ["terms", "dpa"] as const;

type Site = { workspace_id: string; identity_secret: string };
const site = async () => must(await db().from("widgets").select("workspace_id,identity_secret").eq("id", QUIRY_LEGAL_SITE).maybeSingle()) as Site | null;

async function grant(accountId: string) {
  const [now, s, acc] = await Promise.all([legalNow(), site(), db().from("accounts").select("email,name").eq("id", accountId).maybeSingle()]);
  const docs = DOCS.filter((d) => now[d]);
  if (!s || !docs.length) return;
  const origin = new URL(process.env.PUBLIC_BASE_URL || "https://quiry.app").origin;
  const ctx = { wsId: s.workspace_id, secret: s.identity_secret, allowed: [origin] };
  const deps = dbDeps(s.workspace_id, "quiry-server", QUIRY_LEGAL_SITE);
  const user = { id: accountId, hash: createHmac("sha256", s.identity_secret).update(accountId).digest("hex") };
  const v = `acct-${accountId}`;
  const a = acc.data as { email: string | null; name: string | null } | null;
  await runCollect(deps, ctx, origin, { v, t: "identify", user: { ...user, email: a?.email ?? undefined, name: a?.name ?? undefined } });
  for (const d of docs) await runCollect(deps, ctx, origin, { v, t: "consent", item: QUIRY_LEGAL_ITEMS[d], on: true, s: "api", user });
}

/** 가입(처음 로그인) 때 이용약관과 처리위탁 약관의 현재 버전을 기록한다. 시행 중인 버전이 없으면 그 문서는 기록하지 않는다 */
export async function recordSignupConsent(accountId: string) {
  await grant(accountId);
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
  const k = byId.size ? await db().from("consents").select("contact_id,updated_at").in("contact_id", [...byId.keys()]).eq("item_id", QUIRY_LEGAL_ITEMS.dpa).eq("text_id", dpa.text.id).eq("status", "granted").order("updated_at", { ascending: false }).limit(1) : null;
  const n = k?.data?.[0] as { contact_id: string; updated_at: string } | undefined;
  if (n && (!row || n.updated_at > row.accepted_at)) row = { account_id: byId.get(n.contact_id)!, accepted_at: n.updated_at };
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
