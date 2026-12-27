import "server-only";
import { loadPlanTable } from "./plan-load";
import { randomBytes } from "node:crypto";
import { db, must, rpc, readAll, readIn } from "./db";
import { fetchSiteMeta, toMailPng } from "./favicon";
import { shortUrl } from "./base-url";
import { skipScreenDenied } from "./brand";
import { normTarget, normValue, validate, withRequired, isUtm, type Pair, type PairError } from "./link-utm";

// quiry link 링크 데이터. 콘솔(link.quiry.me), MCP, quiry.me 연동(고객 활동 카드, 설문 공유 짧은 링크)이 같은 함수를 쓴다.
// 쓰기는 cmd_link_* 로만 한다(이벤트 link.created, link.updated, link.deleted 가 함께 남는다). 읽기는 모두 workspace_id 로 묶는다.

export type LinkActor = { type: "operator"; id: string } | { type: "token"; id: string; via?: string } | { type: "system" };
export type LinkRow = {
  id: string; workspace_id: string; hash: string; name: string; target_url: string; params: Pair[]; qr_logo: "workspace" | "none";
  status: "active" | "paused"; skip_screen: boolean; form_id: string | null; site_name: string | null; favicon: string | null; meta_fetched_at: string | null;
  created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};
export const LINK_COLS = "id,workspace_id,hash,name,target_url,params,qr_logo,status,skip_screen,form_id,site_name,favicon,meta_fetched_at,created_by,created_at,updated_at,deleted_at";

const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function randomId(n: number): string {
  const b = randomBytes(n * 2);
  let s = "";
  for (let i = 0; s.length < n && i < b.length; i++) if (b[i] < 248) s += B62[b[i] % 62]; // 248 = 62*4, 치우침 없이
  return s.length === n ? s : randomId(n);
}
export const newHash = () => randomId(6);
export const newClickId = () => randomId(12);

export class LinkInputError extends Error {
  constructor(public code: "target" | "name" | "params", public errors: PairError[] = []) { super(`link_input_${code}`); }
}
// 이동 화면 끄기(skip_screen)는 Business 만 된다. 콘솔과 MCP 가 같은 뜻으로 멈춘다
export class LinkPlanError extends Error {
  constructor() { super("skip_screen_partner_only"); }
}
async function assertSkipScreen(wsId: string, skip: boolean | undefined) {
  if (skip !== true) return;
  await loadPlanTable();
  const ws = must(await db().from("workspaces").select("plan,plan_override,workspace_app_packs(pack)").eq("id", wsId).maybeSingle()) as { plan: string; plan_override: unknown } | null;
  if (skipScreenDenied(ws, skip)) throw new LinkPlanError();
}

// 입력 정리와 검사. 줄일 주소의 ? 뒤 키·값은 params 로 옮긴다(링크 값이 이긴다)
export function cleanInput(input: { name?: string; target_url?: string; params?: Pair[] }, partial = false) {
  const out: { name?: string; target_url?: string; params?: Pair[] } = {};
  let fromUrl: Pair[] = [];
  if (input.target_url !== undefined || !partial) {
    const t = normTarget(String(input.target_url ?? ""));
    if (!t) throw new LinkInputError("target");
    out.target_url = t.url; fromUrl = t.pairs;
  }
  if (input.name !== undefined || !partial) {
    const n = String(input.name ?? "").trim().slice(0, 200);
    if (!n) throw new LinkInputError("name");
    out.name = n;
  }
  if (input.params !== undefined || !partial || fromUrl.length) {
    const given = (input.params ?? []).map(([k, v]) => [String(k).trim(), normValue(String(k).trim(), String(v ?? ""))] as Pair);
    const merged = [...fromUrl.filter(([k]) => !given.some((g) => g[0] === k)).map(([k, v]) => [k, normValue(k, v)] as Pair), ...given];
    const params = withRequired(merged);
    const errs = validate(params);
    if (errs.length) throw new LinkInputError("params", errs);
    out.params = params;
  }
  return out;
}

export async function getLink(wsId: string, id: string, withDeleted = false) {
  let q = db().from("links").select(LINK_COLS).eq("workspace_id", wsId).eq("id", id);
  if (!withDeleted) q = q.is("deleted_at", null);
  return must(await q.maybeSingle()) as LinkRow | null;
}

export async function linkByHash(hash: string) {
  if (!/^[A-Za-z0-9]{6,12}$/.test(hash)) return null;
  return must(await db().from("links").select(LINK_COLS).eq("hash", hash).maybeSingle()) as LinkRow | null;
}

export async function createLink(wsId: string, actor: LinkActor, input: { name: string; target_url: string; params: Pair[]; qr_logo?: "workspace" | "none"; form_id?: string | null; skip_screen?: boolean }) {
  const c = cleanInput(input);
  await assertSkipScreen(wsId, input.skip_screen);
  for (let i = 0; i < 5; i++) {
    const hash = newHash();
    const r = await db().rpc("cmd_link_create", {
      p_ws: wsId, p_actor: actor, p_hash: hash, p_name: c.name, p_target: c.target_url, p_params: c.params,
      p_qr_logo: input.qr_logo ?? "workspace", p_form: input.form_id ?? null, p_skip_screen: input.skip_screen === true,
    });
    if (r.error?.code === "23505" && /hash/.test(r.error.message)) continue; // 해시가 겹쳤다
    const id = must(r) as unknown as string;
    const link = (await getLink(wsId, id))!;
    void refreshLinkMeta(link);
    return link;
  }
  throw new Error("link_hash_exhausted");
}

export async function updateLink(wsId: string, actor: LinkActor, id: string, patch: { name?: string; target_url?: string; params?: Pair[]; qr_logo?: "workspace" | "none"; status?: "active" | "paused"; skip_screen?: boolean }) {
  const c = cleanInput(patch, true);
  await assertSkipScreen(wsId, patch.skip_screen);
  const p: Record<string, unknown> = { ...c };
  if (patch.qr_logo) p.qr_logo = patch.qr_logo === "none" ? "none" : "workspace";
  if (patch.status) p.status = patch.status === "paused" ? "paused" : "active";
  if (typeof patch.skip_screen === "boolean") p.skip_screen = patch.skip_screen;
  await rpc("cmd_link_update", { p_ws: wsId, p_actor: actor, p_link: id, p_patch: p });
  forgetLink(id);
  const link = await getLink(wsId, id);
  if (link && !link.meta_fetched_at) void refreshLinkMeta(link);
  return link;
}

export async function deleteLink(wsId: string, actor: LinkActor, id: string) {
  await rpc("cmd_link_delete", { p_ws: wsId, p_actor: actor, p_link: id });
  forgetLink(id);
}

// 도착 페이지의 파비콘과 og:site_name 을 받아 둔다(7일, 실패는 6시간 뒤 다시)
const META_STALE = 7 * 24 * 3600 * 1000, META_RETRY = 6 * 3600 * 1000;
const inflight = new Set<string>();
export async function refreshLinkMeta(l: Pick<LinkRow, "id" | "target_url" | "favicon" | "meta_fetched_at">, force = false) {
  const at = l.meta_fetched_at ? Date.parse(l.meta_fetched_at) : 0;
  if (!force && at && Date.now() - at < (l.favicon ? META_STALE : META_RETRY)) return;
  if (inflight.has(l.id)) return;
  inflight.add(l.id);
  try {
    const m = await fetchSiteMeta(l.target_url);
    const icon = m.icon ? await toMailPng(m.icon) : null; // 작은 PNG 로 맞춰 둔다(목록, 이동 화면, 카드에 같이 쓴다)
    await db().from("links").update({ meta_fetched_at: new Date().toISOString(), site_name: m.siteName, ...(icon ? { favicon: icon } : {}) }).eq("id", l.id);
    forgetLink(l.id);
  } catch (e) {
    console.error("link meta", l.id, (e as Error).message);
  } finally {
    inflight.delete(l.id);
  }
}

// ---- 목록 ----
export type LinkListQuery = { q?: string; from?: "all" | "manual" | "form"; period?: "7" | "30" | "90" | "all"; sort?: "recent" | "clicks" | "contacts" };
export type LinkListItem = LinkRow & { short: string; clicks: number; visitors: number; contacts: number };
export async function listLinks(wsId: string, f: LinkListQuery = {}) {
  const rows = await readAll<LinkRow>(() => db().from("links").select(LINK_COLS).eq("workspace_id", wsId).is("deleted_at", null).order("created_at", { ascending: false }), ["id"]);
  const days = f.period === "all" ? null : Number(f.period ?? "30");
  const since = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
  const stats = await readAll<{ link_id: string; clicks: number; visitors: number; contacts: number }>(() => db().rpc("link_stats", { p_ws: wsId, p_since: since }), ["link_id"]);
  const by = new Map(stats.map((s) => [s.link_id, s]));
  const q = (f.q ?? "").trim().toLowerCase();
  let items: LinkListItem[] = rows.map((r) => ({ ...r, short: shortUrl(r.hash), clicks: Number(by.get(r.id)?.clicks ?? 0), visitors: Number(by.get(r.id)?.visitors ?? 0), contacts: Number(by.get(r.id)?.contacts ?? 0) }));
  if (f.from === "manual") items = items.filter((i) => !i.form_id);
  if (f.from === "form") items = items.filter((i) => !!i.form_id);
  if (q) items = items.filter((i) => [i.name, i.target_url, i.hash, ...i.params.map((p) => p[1])].some((s) => s.toLowerCase().includes(q)));
  if (f.sort === "clicks") items.sort((a, b) => b.clicks - a.clicks);
  if (f.sort === "contacts") items.sort((a, b) => b.contacts - a.contacts);
  // 목록이 열릴 때 오래된 사이트 정보는 뒤에서 다시 받는다
  for (const i of items.slice(0, 20)) void refreshLinkMeta(i);
  return items;
}

// 새 링크 창의 값 추천: 이 워크스페이스 링크에서 키마다 자주 쓴 값 5개
export async function valueSuggestions(wsId: string) {
  const rows = must(await db().from("links").select("params").eq("workspace_id", wsId).order("created_at", { ascending: false }).limit(500)) as { params: Pair[] }[];
  const count = new Map<string, Map<string, number>>();
  for (const r of rows) for (const [k, v] of r.params ?? []) {
    if (!isUtm(k) || !v) continue;
    const m = count.get(k) ?? new Map<string, number>();
    m.set(v, (m.get(v) ?? 0) + 1); count.set(k, m);
  }
  const out: Record<string, string[]> = {};
  for (const [k, m] of count) out[k] = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => e[0]);
  return out;
}

// ---- 상세 ----
export type LinkStats = {
  clicks: number; clicks_7d: number; visitors: number; contacts: number; conversations: number; forms: number;
  daily: { day: string; n: number }[]; top: Record<"ref" | "utm" | "device" | "browser" | "city" | "country", { v: string; n: number }[]>;
};
export async function linkStats(linkId: string, tz = "Asia/Seoul") {
  const s = (await rpc<LinkStats>("link_detail_stats", { p_link: linkId, p_tz: tz }));
  const empty: LinkStats["top"] = { ref: [], utm: [], device: [], browser: [], city: [], country: [] };
  const top = Object.assign(empty, s.top ?? {});
  return { ...s, top };
}

export type ClickRow = {
  id: string; at: string; utm: Record<string, string>; referrer_domain: string | null; device: string | null; os: string | null; browser: string | null;
  country: string | null; region: string | null; qr: boolean; contact_id: string | null; attributed_via: string | null;
};
export async function recentClicks(wsId: string, linkId: string, limit = 50) {
  return must(await db().from("link_clicks").select("id,at,utm,referrer_domain,device,os,browser,country,region,qr,contact_id,attributed_via")
    .eq("workspace_id", wsId).eq("link_id", linkId).order("at", { ascending: false }).limit(limit)) as ClickRow[];
}

// MCP 클릭 조회: 기간과 개수로 자른다
export async function clicksOf(wsId: string, linkId: string, opts: { since?: string; limit?: number } = {}) {
  let q = db().from("link_clicks").select("id,at,utm,click_ids,referrer_domain,device,os,browser,country,region,qr,contact_id,attributed_via")
    .eq("workspace_id", wsId).eq("link_id", linkId).order("at", { ascending: false }).limit(Math.min(Math.max(opts.limit ?? 100, 1), 1000));
  if (opts.since) q = q.gte("at", opts.since);
  return must(await q) as (ClickRow & { click_ids: Record<string, string> })[];
}

// ---- quiry.me 쪽 읽기(링크를 복사해 두지 않고 link_id 로 그때그때 읽는다) ----
// 같은 인스턴스 안에서 60초 캐시. link.updated, link.deleted 이벤트 소비자(handlers/link.ts)와 이 파일의 쓰기가 지운다.
// ponytail: 캐시는 인스턴스마다 따로라 다른 인스턴스에는 최대 60초 늦게 닿는다
export type LinkCard = { id: string; hash: string; short: string; name: string; target_url: string; params: Pair[]; favicon: string | null; deleted: boolean; clicks: number; form_id: string | null };
const cache = new Map<string, { at: number; v: LinkCard | null }>();
export function forgetLink(id: string) { cache.delete(id); }
export async function readLinkCards(wsId: string, ids: string[]): Promise<Map<string, LinkCard>> {
  const out = new Map<string, LinkCard>();
  const miss: string[] = [];
  for (const id of new Set(ids)) {
    const c = cache.get(id);
    if (c && Date.now() - c.at < 60000) { if (c.v) out.set(id, c.v); } else miss.push(id);
  }
  if (miss.length) {
    const rows = await readIn<{ id: string; hash: string; name: string; target_url: string; params: Pair[]; favicon: string | null; deleted_at: string | null; form_id: string | null }>(miss,
      (p) => db().from("links").select("id,hash,name,target_url,params,favicon,deleted_at,form_id").eq("workspace_id", wsId).in("id", p), ["id"]);
    const stats = rows.length ? must(await db().rpc("link_stats", { p_ws: wsId, p_since: null })) as { link_id: string; clicks: number }[] : [];
    for (const id of miss) {
      const r = rows.find((x) => x.id === id);
      const v: LinkCard | null = r ? { id: r.id, hash: r.hash, short: shortUrl(r.hash), name: r.name, target_url: r.target_url, params: r.params, favicon: r.favicon, deleted: !!r.deleted_at, clicks: Number(stats.find((s) => s.link_id === r.id)?.clicks ?? 0), form_id: r.form_id } : null;
      cache.set(id, { at: Date.now(), v });
      if (v) out.set(id, v);
    }
  }
  return out;
}

// 설문 공유의 짧은 링크: 그 설문의 링크가 없으면 만든다(도착은 설문 단독 주소). 지운 링크는 새로 만든다
export async function formShortLink(wsId: string, actor: LinkActor, form: { id: string; title: string; url: string }) {
  const found = must(await db().from("links").select(LINK_COLS).eq("workspace_id", wsId).eq("form_id", form.id).is("deleted_at", null).maybeSingle()) as LinkRow | null;
  if (found) return found;
  try {
    return await createLink(wsId, actor, {
      name: form.title || "form", target_url: form.url, form_id: form.id,
      params: [["utm_source", "quiry"], ["utm_medium", "form_share"], ["utm_campaign", "form"]],
    });
  } catch (e) {
    // 두 요청이 함께 만들면 한쪽이 unique(form_id) 에 걸린다
    const again = must(await db().from("links").select(LINK_COLS).eq("workspace_id", wsId).eq("form_id", form.id).is("deleted_at", null).maybeSingle()) as LinkRow | null;
    if (again) return again;
    throw e;
  }
}

// 리퍼러 도메인의 파비콘(링크 상세 '들어온 곳', 시안 메모 n-link). 저장된 값만 바로 돌려주고, 없거나 7일 지난 도메인은
// 응답 뒤(defer)에 받아 link_ref_icons 에 넣는다. 다음에 볼 때부터 보이고 그 전에는 회색 지구다
const REF_TTL = 7 * 86400_000, REF_RETRY = 6 * 3600_000;
export async function refIcons(domains: string[], defer: (p: () => Promise<unknown>) => void): Promise<Map<string, string>> {
  const ds = [...new Set(domains.filter((d) => /^[a-z0-9.-]{1,200}$/.test(d)))].slice(0, 20);
  const out = new Map<string, string>();
  if (!ds.length) return out;
  const rows = must(await db().from("link_ref_icons").select("domain,icon,fetched_at").in("domain", ds)) as { domain: string; icon: string | null; fetched_at: string }[];
  const seen = new Map(rows.map((r) => [r.domain, r]));
  for (const r of rows) if (r.icon) out.set(r.domain, r.icon);
  const stale = ds.filter((d) => { const r = seen.get(d); return !r || Date.now() - Date.parse(r.fetched_at) > (r.icon ? REF_TTL : REF_RETRY); });
  if (stale.length) defer(async () => {
    for (const d of stale.slice(0, 6)) {
      let icon: string | null = null;
      try { const m = await fetchSiteMeta(`https://${d}/`); icon = m.icon ? await toMailPng(m.icon) : null; } catch { icon = null; }
      await db().from("link_ref_icons").upsert({ domain: d, icon, fetched_at: new Date().toISOString() }, { onConflict: "domain" });
    }
  });
  return out;
}
