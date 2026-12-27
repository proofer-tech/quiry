import { consentEvidence } from "@/lib/consent-evidence";
import "server-only";
import { isIP } from "node:net";
import { db, must, rpc } from "./db";
import { consentItemByKey, shownText } from "./collect";
import { kstToday } from "./term-public";
import { termSites } from "./consent-items";
import { contactConsent } from "./contact-consent";
import { versionName } from "./term-version";

// 공개 동의 API(/api/v1/consents)와 MCP 도구(get_consent_status, record_consent)의 공통 핵심. 인증과 권한은 호출하는 쪽이 하고,
// 여기는 워크스페이스 안에서만 고객/항목을 찾고 cmd_consent 로만 쓴다(이벤트는 cmd_consent 가 쓰기와 한 쌍으로 남긴다).
export type Ref = { contact_id?: unknown; external_id?: unknown };
export type WriteEntry = Ref & { item?: unknown; action?: unknown; occurred_at?: unknown; text_version?: unknown; source?: unknown; path?: unknown; evidence?: unknown; ip?: unknown };
export type WriteResult = { ok: true; contact_id: string; item: string; status: "granted" | "withdrawn"; event_id: number } | { ok: false; error: string; message: string };
export type StatusItem = { item_id: string; key: string | null; site: string; name: string; status: "granted" | "withdrawn" | "none"; at: string | null; version: string | null };

type SiteError = "site_required" | "site_not_found";
export const SITE_MESSAGE: Record<SiteError, string> = { site_required: 'This item key exists on more than one site. Add "site" (the site key), or use the item id.', site_not_found: "Site not found." };

export type ConsentApiDeps = {
  contact(ws: string, ref: { contact_id?: string; external_id?: string }): Promise<string | null>; // 이 워크스페이스, 토큰 범위 안의 고객만. 병합된 고객은 합쳐진 쪽
  item(ws: string, key: string): Promise<{ id: string } | { error: SiteError } | null>;
  site?(ws: string): Promise<string | null>; // 요청에 site 가 있을 때만. 그 사이트 id, 없는 키면 null
  text(ws: string, itemId: string, version: string | null, day: string): Promise<string | null | undefined>; // version 이 null 이면 day(한국 날짜)에 시행 중인 버전, 없으면 가장 빠른 시행 예정. undefined: 그 버전이 없음, null: 배포한 문구 없음
  write(ws: string, actor: string | null, action: "grant" | "withdraw", args: Record<string, unknown>): Promise<{ event_id: number }>;
};

// 토큰 확인. lookup 은 lookupToken(주입해서 DB 없이 시험한다). 성공이면 토큰 권한 키 집합과 워크스페이스를 돌려준다
export async function authorize<T extends { keys: Set<string> }>(lookup: (bearer: string) => Promise<T | null>, header: string | null, key: string): Promise<{ t: T } | { status: 401 | 403; error: string; message: string }> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
  const t = bearer ? await lookup(bearer) : null;
  if (!t) return { status: 401, error: "unauthorized", message: "Missing or invalid API token. Send it as Authorization: Bearer <token>." };
  if (!t.keys.has(key)) return { status: 403, error: "forbidden", message: `This token lacks the ${key} permission.` };
  return { t };
}

// 동의 기록과 조회는 연락처 1,000명 초과 잠금(contact_locked_at)에서도 열어 둔다. Free 1개 남기기 잠금(locked_at)만 막는다
export async function consentBlocked(wsId: string): Promise<boolean> {
  const w = must(await db().from("workspaces").select("locked_at").eq("id", wsId).maybeSingle()) as { locked_at: string | null } | null;
  return !w || !!w.locked_at;
}

export const MAX_ENTRIES = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKEW_MS = 60_000; // 서버와 기업 서버 시계 차이는 1분까지 봐 준다
const bad = (error: string, message: string): WriteResult => ({ ok: false, error, message });
const asStr = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export function parseRef(r: Ref): { contact_id?: string; external_id?: string } | null {
  const contact_id = asStr(r.contact_id), external_id = asStr(r.external_id);
  if (!contact_id === !external_id) return null; // 둘 중 정확히 하나
  if (contact_id) return UUID.test(contact_id) ? { contact_id } : null;
  return { external_id: external_id!.slice(0, 200) };
}

// 동의받은 경로, 증빙 설명, 동의한 사람의 IP. 비우면 저장하지 않는다. subject_ip 는 요청한 쪽의 ip(consentEvidence)와 섞지 않는다
function parseProof(e: WriteEntry): { meta: Record<string, string> } | { error: string } {
  const meta: Record<string, string> = {};
  for (const [field, key, max] of [["path", "path", 200], ["evidence", "evidence", 1000], ["ip", "subject_ip", 64]] as const) {
    const v = e[field];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string") return { error: `${field} must be a string.` };
    const s = v.trim();
    if (!s) continue;
    if (s.length > max) return { error: `${field} must be at most ${max} characters.` };
    if (field === "ip" && !isIP(s)) return { error: "ip must be an IPv4 or IPv6 address." };
    meta[key] = s;
  }
  return { meta };
}

export async function writeConsents(d: ConsentApiDeps, ws: string, actor: string | null, entries: unknown, meta: Record<string, unknown>, now = Date.now()): Promise<WriteResult[]> {
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES) throw new RangeError(`entries must be an array of 1 to ${MAX_ENTRIES} items.`);
  const out: WriteResult[] = [];
  for (const raw of entries) {
    const e = (raw && typeof raw === "object" ? raw : {}) as WriteEntry;
    const ref = parseRef(e), item = asStr(e.item);
    const action = e.action === "grant" || e.action === "granted" ? "grant" : e.action === "withdraw" || e.action === "withdrawn" ? "withdraw" : null;
    if (!ref) { out.push(bad("bad_request", "Give exactly one of contact_id (uuid) or external_id.")); continue; }
    if (!item || !action) { out.push(bad("bad_request", "item and action (grant or withdraw) are required.")); continue; }
    const source = e.source === undefined ? "api" : e.source;
    if (source !== "api" && source !== "import") { out.push(bad("bad_request", "source must be api or import.")); continue; }
    const proof = parseProof(e);
    if ("error" in proof) { out.push(bad("bad_request", proof.error)); continue; }
    let at: string | undefined;
    if (e.occurred_at !== undefined) {
      const ms = typeof e.occurred_at === "string" ? Date.parse(e.occurred_at) : NaN;
      if (!Number.isFinite(ms)) { out.push(bad("bad_request", "occurred_at must be an ISO 8601 timestamp.")); continue; }
      if (ms > now + SKEW_MS) { out.push(bad("future_time", "occurred_at must not be in the future.")); continue; }
      at = new Date(ms).toISOString();
    }
    const contactId = await d.contact(ws, ref);
    if (!contactId) { out.push(bad("contact_not_found", "Customer not found.")); continue; }
    const it = await d.item(ws, item);
    if (!it) { out.push(bad("item_not_found", "Consent item not found.")); continue; }
    if ("error" in it) { out.push(bad(it.error, SITE_MESSAGE[it.error])); continue; }
    const tv = e.text_version === undefined ? null : asStr(e.text_version);
    if (e.text_version !== undefined && !tv) { out.push(bad("bad_request", "text_version must be a non-empty string.")); continue; }
    const text = await d.text(ws, it.id, tv ?? null, kstToday(new Date(at ?? now)));
    if (text === undefined) { out.push(bad("version_not_found", "That text version is not published for this item.")); continue; }
    const r = await d.write(ws, actor, action, { contact_id: contactId, item_id: it.id, text_id: text, source, meta: { ...meta, ...proof.meta }, occurred_at: at });
    out.push({ ok: true, contact_id: contactId, item, status: action === "grant" ? "granted" : "withdrawn", event_id: r.event_id });
  }
  return out;
}

export async function consentStatus(d: Pick<ConsentApiDeps, "contact" | "item" | "site">, ws: string, ref: Ref, itemKey?: string): Promise<{ contact_id: string; items: StatusItem[] } | { error: "bad_request" | "contact_not_found" | "item_not_found" | SiteError }> {
  const r = parseRef(ref);
  if (!r) return { error: "bad_request" };
  const id = await d.contact(ws, r);
  if (!id) return { error: "contact_not_found" };
  const sid = d.site ? await d.site(ws) : undefined;
  if (sid === null) return { error: "site_not_found" };
  let only: string | null = null;
  if (itemKey) { const it = await d.item(ws, itemKey); if (!it) return { error: "item_not_found" }; if ("error" in it) return { error: it.error }; only = it.id; }
  const v = await contactConsent(ws, id);
  const items = v.items.filter((x) => (only ? x.id === only : !sid || x.widget_id === sid)).map((x): StatusItem => {
    const s = v.status.get(x.id);
    return { item_id: x.id, key: x.template_key, site: x.site, name: x.name, status: s?.status ?? "none", at: s?.at ?? null, version: s?.text_id ? v.versions.get(s.text_id) ?? null : null };
  });
  return { contact_id: id, items };
}

// 운영 연결. scope 는 토큰의 고객 범위 검사(contactInScope)를 받는다. siteKey 를 주면 항목 키를 그 사이트 안에서만 찾는다
export function dbDeps(scope: (contactId: string) => Promise<boolean>, siteKey?: string): ConsentApiDeps {
  let found: Promise<string | null> | undefined;
  const site = siteKey ? (ws: string) => (found ??= termSites(ws).then((s) => s.find((x) => x.key === siteKey)?.id ?? null)) : undefined;
  return {
    site,
    async contact(ws, ref) {
      let q = db().from("contacts").select("id,merged_into").eq("workspace_id", ws).is("deleted_at", null);
      q = ref.contact_id ? q.eq("id", ref.contact_id) : q.eq("external_id", ref.external_id!);
      const rows = must(await q.limit(1)) as { id: string; merged_into: string | null }[];
      const c = rows[0];
      if (!c) return null;
      const id = c.merged_into ?? c.id;
      return (await scope(id)) ? id : null;
    },
    // 항목 id 는 site 없이 된다. 항목 키(template_key)는 사이트마다 있으므로 site 가 없고 둘 이상이면 고르지 않는다
    async item(ws, key) {
      const k = key === "marketing" ? "marketing_email" : key;
      if (UUID.test(k)) return consentItemByKey(ws, k);
      if (site) { const sid = await site(ws); return sid ? consentItemByKey(ws, k, sid) : { error: "site_not_found" }; }
      const rows = must(await db().from("consent_items").select("id").eq("workspace_id", ws).eq("template_key", k).limit(2)) as { id: string }[];
      return rows.length > 1 ? { error: "site_required" } : rows[0] ?? null;
    },
    async text(ws, itemId, version, day) {
      if (!version) return (await shownText(itemId, day))?.id ?? null;
      const tx = must(await db().from("consent_texts").select("id,version,effective_on,seq").eq("workspace_id", ws).eq("item_id", itemId).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false })) as { id: string; version: string | null; effective_on: string; seq: number }[];
      return tx.find((x) => (x.version || versionName(x.effective_on, x.seq)) === version)?.id;
    },
    write: async (ws, actor, action, args) => rpc<{ event_id: number }>("cmd_consent", { p_ws: ws, p_actor: actor, p_action: action, p_args: { ...args, meta: { ...(args.meta as object), ...(await consentEvidence()) } } }),
  };
}
