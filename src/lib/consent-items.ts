import "server-only";
import { db, must, rpc } from "@/lib/db";
import { supersededBy } from "./term-notice-rule";
import { versionName } from "@/lib/term-version";

// 약관과 동의 항목(term.quiry.me 목록). 읽기는 테이블에서, 쓰기는 cmd_consent 로만 한다(직접 쓰기 권한은 회수돼 있다).
export type TermSite = { id: string; key: string; name: string; domain: string | null; icon: string | null };
export type TermItem = {
  id: string; name: string; template_key: string | null; created_at: string;
  widget_id: string; // 항목이 속한 사이트(widgets.id)
  version: string | null; // 배포한 가장 새 문구의 버전 이름(YYYYMMDD-n)
  granted: number; // 지금 동의한 고객 수
};
export type CmdError = "invalid" | "fail";

type WidgetRow = { id: string; key: string; name: string | null; display_name: string | null; favicon_url: string | null; favicon_origin: string | null; allowed_origins: string[] | null };
const host = (u: string | null | undefined) => { try { return u ? new URL(u.includes("://") ? u : `https://${u}`).host : null; } catch { return null; } };

// 사이트마다 파비콘(없으면 /api/favicon), 이름, 도메인
export async function termSites(wsId: string): Promise<TermSite[]> {
  const rows = must(await db().from("widgets").select("id,key,name,display_name,favicon_url,favicon_origin,allowed_origins").eq("workspace_id", wsId).order("created_at", { ascending: true })) as WidgetRow[];
  return rows.map((w) => ({
    id: w.id, key: w.key, name: w.display_name || w.name || w.key,
    domain: host(w.favicon_origin) ?? host(w.allowed_origins?.[0]),
    icon: w.favicon_url || (w.favicon_origin ? `/api/favicon/${w.id}` : null),
  }));
}

// 항목 + 배포한 최신 버전 + 동의한 고객 수. 항목은 만든 순서.
// ponytail: 항목마다 세는 쿼리 2개. 항목은 많아야 수십 개라 한 번에 묶지 않는다
// siteId 를 주면 그 사이트 항목만. 항목은 모두 사이트 하나에 속한다.
export async function listItems(wsId: string, siteId?: string): Promise<TermItem[]> {
  let q = db().from("consent_items").select("id,name,template_key,created_at,widget_id").eq("workspace_id", wsId);
  if (siteId) q = q.eq("widget_id", siteId);
  const items = must(await q.order("created_at", { ascending: true }).order("id")) as Omit<TermItem, "version" | "granted">[];
  return Promise.all(items.map(async (it) => {
    const txt = must(await db().from("consent_texts").select("version,effective_on,seq").eq("item_id", it.id).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false }).limit(1)) as { version: string; effective_on: string; seq: number }[];
    const v = txt[0];
    return { ...it, version: v ? (v.version || versionName(v.effective_on, v.seq)) : null, granted: await grantedCount(wsId, it.id) };
  }));
}

// 지금 이 항목에 동의한 고객 수
export async function grantedCount(wsId: string, itemId: string): Promise<number> {
  const { count } = await db().from("consents").select("contact_id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("item_id", itemId).eq("status", "granted");
  return count ?? 0;
}

// 쓰기: cmd_consent 한 곳
export async function cmdConsent<T = Record<string, unknown>>(wsId: string, actor: string, action: "item_create" | "item_seed" | "text_create" | "text_update" | "text_publish" | "text_notify", args: Record<string, unknown>): Promise<T> {
  // item_create 는 args.site_id(widgets.id) 필수, item_seed 는 site_id 를 주면 그 사이트만 만든다.
  return rpc<T>("cmd_consent", { p_ws: wsId, p_actor: actor, p_action: action, p_args: args });
}

export type ImportErrorCode = "same_site" | "site_not_found" | "item_not_found" | "item_not_published" | "items_required";
export type ImportResult = { items: { from_item: string; item_id: string; text_id: string; status: "created" | "drafted" | "overwritten" | "skipped" }[] };
// 다른 사이트 항목의 최신 배포 문구를 대상 사이트 항목의 초안으로 가져온다. 사람 화면과 MCP 가 같이 쓴다(cmd_consent_import).
// overwriteIds 에 든 원본 항목만, 대상에 이미 있는 초안을 덮어쓴다. 오류 코드는 ImportErrorCode 가 예외 메시지에 담긴다.
export async function importConsentItems(wsId: string, actor: string, fromSite: string, toSite: string, itemIds: string[], overwriteIds: string[] = []): Promise<ImportResult> {
  return rpc<ImportResult>("cmd_consent_import", { p_ws: wsId, p_actor: actor, p_from: fromSite, p_to: toSite, p_items: itemIds, p_overwrite: overwriteIds });
}

export type TermVersion = { id: string; version: string; effective_on: string; deploy_note: string | null; body_sha256: string; published_at: string; granted: number; body: string; by: string | null; notified: boolean };
// 항목 하나와 배포한 버전들(새것이 앞). 다른 워크스페이스의 항목 id 면 null.
export async function getItem(wsId: string, id: string): Promise<{ item: Omit<TermItem, "version" | "granted">; versions: TermVersion[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const item = must(await db().from("consent_items").select("id,name,template_key,created_at,widget_id").eq("workspace_id", wsId).eq("id", id).limit(1)) as Omit<TermItem, "version" | "granted">[];
  if (!item[0]) return null;
  const rows = must(await db().from("consent_texts").select("id,version,effective_on,seq,deploy_note,body_sha256,published_at,body,published_by,notify_at").eq("workspace_id", wsId).eq("item_id", id).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false })) as (Omit<TermVersion, "granted" | "by" | "notified"> & { seq: number; published_by: string | null; notify_at: string | null })[];
  const ids = [...new Set(rows.map((r) => r.published_by).filter((x): x is string => !!x))];
  const names = new Map((ids.length ? must(await db().from("accounts").select("id,name,email").in("id", ids)) as { id: string; name: string | null; email: string }[] : []).map((a) => [a.id, a.name || a.email]));
  // ponytail: 버전마다 세는 쿼리 하나. 버전은 한 항목에 많아야 수십 개
  const versions = await Promise.all(rows.map(async (r) => {
    const { count } = await db().from("consents").select("contact_id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("item_id", id).eq("text_id", r.id).eq("status", "granted");
    return { id: r.id, version: r.version || versionName(r.effective_on, r.seq), effective_on: r.effective_on, deploy_note: r.deploy_note, body_sha256: r.body_sha256, published_at: r.published_at, granted: count ?? 0, body: r.body, by: r.published_by ? names.get(r.published_by) ?? null : null, notified: !!r.notify_at };
  }));
  return { item: item[0], versions };
}

// 고지를 붙이려는 판이 같은 시행일의 새 판에 대체됐으면 그 최신 판 이름, 아니면 null(초안이나 없는 판은 cmd_consent 가 거절한다).
// ponytail: 확인과 text_notify 사이에 새로 게시하는 경우는 막지 않는다. 문제가 되면 cmd_consent 안으로 옮긴다
export async function replacedBy(wsId: string, textId: string): Promise<string | null> {
  const x = must(await db().from("consent_texts").select("item_id").eq("workspace_id", wsId).eq("id", textId).maybeSingle()) as { item_id: string } | null;
  const versions = x ? (await getItem(wsId, x.item_id))?.versions ?? [] : [];
  const v = versions.find((o) => o.id === textId);
  return v ? supersededBy(v, versions)?.version ?? null : null;
}

// 배포 전 초안(가장 새 것). 배포 메모는 내부 화면 전용이라 여기서만 읽는다(D25).
export type TermDraft = { id: string; effective_on: string; version: string; body: string };
export async function getDraft(wsId: string, itemId: string): Promise<TermDraft | null> {
  const rows = must(await db().from("consent_texts").select("id,effective_on,seq,version,body").eq("workspace_id", wsId).eq("item_id", itemId).is("published_at", null).order("created_at", { ascending: false }).limit(1)) as (TermDraft & { seq: number })[];
  const r = rows[0];
  return r ? { id: r.id, effective_on: r.effective_on, body: r.body, version: versionName(r.effective_on, r.seq) } : null;
}

