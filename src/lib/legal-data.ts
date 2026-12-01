import "server-only";
import { db } from "./db";
import { CONSENT_DOCS, EDITION, termsOn, type LegalDoc } from "./legal";

const editionOf = (doc: LegalDoc) => EDITION[doc];

// 약관 동의 기록(terms_acceptances)과 고객사 처리방침 주소(workspaces.privacy_url).
// 테이블과 컬럼은 마이그레이션 20261129050000_legal.sql 이 만든다. 운영에 적용되기 전에도 화면이 죽지 않도록 읽기는 오류를 비어 있음으로 본다.

/** 가입(처음 로그인) 때 이용약관과 처리위탁 약관의 현재 판을 기록한다. 초안 상태면 아무것도 하지 않는다 */
export async function recordSignupConsent(accountId: string) {
  if (!termsOn()) return;
  await db().from("terms_acceptances").upsert(
    CONSENT_DOCS.map((doc) => ({ account_id: accountId, workspace_id: null, doc, edition: editionOf(doc) })),
    { onConflict: "account_id,doc,edition", ignoreDuplicates: true },
  );
}

/** 한 번도 동의하지 않은 계정에 안내를 띄울지. 판이 바뀌어도 이미 동의한 계정에는 다시 묻지 않는다(처리방침 판 변경과 같게, 변경은 알림으로 한다) */
export async function needsConsentNotice(accountId: string): Promise<boolean> {
  if (!termsOn()) return false;
  const r = await db().from("terms_acceptances").select("doc,edition").eq("account_id", accountId);
  if (r.error) return false;
  return CONSENT_DOCS.some((d) => !(r.data ?? []).some((x) => x.doc === d));
}

export async function acceptConsent(accountId: string, workspaceId: string) {
  await db().from("terms_acceptances").upsert(
    CONSENT_DOCS.map((doc) => ({ account_id: accountId, workspace_id: workspaceId, doc, edition: editionOf(doc) })),
    { onConflict: "account_id,doc,edition", ignoreDuplicates: true },
  ).throwOnError();
}

/** 이 워크스페이스 멤버 중 현재 판 처리위탁 약관에 가장 최근 동의한 사람 */
export async function latestAcceptance(workspaceId: string, ownerId: string | null): Promise<{ name: string; at: string } | null> {
  const m = await db().from("memberships").select("account_id").eq("workspace_id", workspaceId).eq("status", "active");
  const ids = [...new Set([...(m.data ?? []).map((x) => x.account_id as string), ...(ownerId ? [ownerId] : [])])];
  if (!ids.length) return null;
  const r = await db().from("terms_acceptances").select("account_id,accepted_at").in("account_id", ids).eq("doc", "dpa").eq("edition", EDITION.dpa).order("accepted_at", { ascending: false }).limit(1);
  const row = r.data?.[0] as { account_id: string; accepted_at: string } | undefined;
  if (r.error || !row) return null;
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
