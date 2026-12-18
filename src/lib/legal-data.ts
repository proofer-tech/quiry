import "server-only";
import { db } from "./db";
import { legalNow } from "./legal-data-public";

// 약관 동의 기록(terms_acceptances)과 고객사 처리방침 주소(workspaces.privacy_url).
// edition 에는 지금 시행 버전의 이름, text_id 에는 그 consent_texts id 를 남긴다. 읽기는 오류를 비어 있음으로 본다.
const DOCS = ["terms", "dpa"] as const;

async function rows(accountId: string, workspaceId: string | null) {
  const now = await legalNow();
  return DOCS.flatMap((doc) => now[doc] ? [{ account_id: accountId, workspace_id: workspaceId, doc, edition: now[doc]!.text.version, text_id: now[doc]!.text.id }] : []);
}

/** 가입(처음 로그인) 때 이용약관과 처리위탁 약관의 현재 버전을 기록한다. 시행 중인 버전이 없으면 그 문서는 기록하지 않는다 */
export async function recordSignupConsent(accountId: string) {
  const r = await rows(accountId, null);
  if (r.length) await db().from("terms_acceptances").upsert(r, { onConflict: "account_id,doc,edition", ignoreDuplicates: true });
}

/** 한 번도 동의하지 않은 계정에 안내를 띄울지. 버전이 바뀌어도 이미 동의한 계정에는 다시 묻지 않는다(변경은 알림으로 한다) */
export async function needsConsentNotice(accountId: string): Promise<boolean> {
  const now = await legalNow();
  const need = DOCS.filter((d) => now[d]);
  if (!need.length) return false;
  const r = await db().from("terms_acceptances").select("doc,edition").eq("account_id", accountId);
  if (r.error) return false;
  return need.some((d) => !(r.data ?? []).some((x) => x.doc === d));
}

export async function acceptConsent(accountId: string, workspaceId: string) {
  const r = await rows(accountId, workspaceId);
  if (r.length) await db().from("terms_acceptances").upsert(r, { onConflict: "account_id,doc,edition", ignoreDuplicates: true }).throwOnError();
}

/** 이 워크스페이스 멤버 중 현재 버전 처리위탁 약관에 가장 최근 동의한 사람 */
export async function latestAcceptance(workspaceId: string, ownerId: string | null): Promise<{ name: string; at: string } | null> {
  const dpa = (await legalNow()).dpa;
  if (!dpa) return null;
  const m = await db().from("memberships").select("account_id").eq("workspace_id", workspaceId).eq("status", "active");
  const ids = [...new Set([...(m.data ?? []).map((x) => x.account_id as string), ...(ownerId ? [ownerId] : [])])];
  if (!ids.length) return null;
  const r = await db().from("terms_acceptances").select("account_id,accepted_at").in("account_id", ids).eq("doc", "dpa").eq("text_id", dpa.text.id).order("accepted_at", { ascending: false }).limit(1);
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
