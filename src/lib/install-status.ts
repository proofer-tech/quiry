import "server-only";
import { db, must, rpc } from "./db";
import { originAllowed } from "./favicon";
import type { ConsoleCtx } from "./console-auth";
import { formSites, whenKo } from "./forms-data";

const NAME = /^[a-z][a-z0-9_-]{0,31}$/;

// 코어가 보고한 modules({ "<이름>": "<버전>" })를 거른다. 모양이 틀린 항목은 버리고 없거나 틀리면 빈 목록이다(기존 보고와 같다)
export function parseModules(raw: unknown): { name: string; version: string }[] {
  let o: unknown = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch { return []; } }
  if (!o || typeof o !== "object" || Array.isArray(o)) return [];
  return Object.entries(o as Record<string, unknown>).filter(([k, v]) => NAME.test(k) && typeof v === "string").slice(0, 16).map(([name, v]) => ({ name, version: (v as string).slice(0, 32) }));
}

// data-ref(설치 출처, 예: llms-chat, docs-lovable): 소문자 슬러그 1~32자만 받고 나머지는 없는 것으로 본다
export function parseRef(v: unknown): string | null { return typeof v == "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(v) ? v : null; }

// 설치 확인 보고: 코어를 본 때는 항상, 모듈은 보고된 것만 갱신한다
export async function reportInstall(widgetId: string, modules: unknown) {
  const now = new Date().toISOString();
  must(await db().from("widgets").update({ core_seen_at: now }).eq("id", widgetId));
  const rows = parseModules(modules).map((m) => ({ widget_id: widgetId, name: m.name, version: m.version, seen_at: now }));
  if (rows.length) must(await db().from("widget_modules").upsert(rows, { onConflict: "widget_id,name" }));
}

// 모듈이 보낸 sendBeacon 보고(POST /api/widget/seen). Origin(없으면 Referer)이 이 사이트의 허용 도메인이나 파비콘 출처와 맞을 때만 쓴다
// 같은 모듈은 1분에 한 번만 쓰고, 처음 보인 모듈은 site.module_seen 을 남긴다
// ponytail: 읽고 쓰는 사이에 두 요청이 겹치면 이벤트가 두 번 남을 수 있다. 문제가 되면 DB 쪽 insert-on-conflict 로 옮긴다
export async function reportSeen(w: { id: string; allowed_origins?: string[] | null; favicon_origin?: string | null }, workspaceId: string, req: Request, raw: unknown, ref?: unknown) {
  let origin: string | null = null;
  try { const h = req.headers.get("origin") ?? req.headers.get("referer"); origin = h ? new URL(h).origin : null; } catch { origin = null; }
  if (!origin || !originAllowed(origin, [...(w.allowed_origins ?? []), ...(w.favicon_origin ? [w.favicon_origin] : [])])) return;
  const r = parseRef(ref);
  // 첫 ref 만 남긴다: install_ref 가 비어 있을 때만 쓴다(이미 있으면 0행)
  if (r) await db().from("widgets").update({ install_ref: r, install_ref_at: new Date().toISOString() }).eq("id", w.id).is("install_ref", null).then(() => null, () => null);
  const mods = parseModules(raw);
  if (!mods.length) return;
  const now = Date.now();
  const have = (must(await db().from("widget_modules").select("name,seen_at").eq("widget_id", w.id).in("name", mods.map((m) => m.name))) as { name: string; seen_at: string }[]);
  const seen = new Map(have.map((x) => [x.name, Date.parse(x.seen_at)]));
  const fresh = mods.filter((m) => !(now - (seen.get(m.name) ?? 0) < 60_000));
  if (!fresh.length) return;
  await reportInstall(w.id, Object.fromEntries(fresh.map((m) => [m.name, m.version])));
  for (const m of fresh.filter((m) => !seen.has(m.name))) {
    await rpc("emit_event", { p_ws: workspaceId, p_type: "site.module_seen", p_agg_type: "site", p_agg_id: w.id, p_actor: { type: "system", id: "widget" }, p_payload: { name: m.name, version: m.version, visibility: "internal" } }).catch(() => null);
  }
}

// 콘솔과 MCP 가 읽는다. 이 워크스페이스의 사이트만 답한다(다른 워크스페이스 사이트는 null)
export async function siteInstallStatus(ctx: ConsoleCtx, siteId: string) {
  const w = must(await db().from("widgets").select("id,core_seen_at").eq("workspace_id", ctx.workspace.id).eq("id", siteId).maybeSingle()) as { id: string; core_seen_at: string | null } | null;
  if (!w) return null;
  const m = must(await db().from("widget_modules").select("name,seen_at").eq("widget_id", w.id).order("name")) as { name: string; seen_at: string }[];
  return { core: { seen_at: w.core_seen_at }, modules: m.map((x) => ({ name: x.name, seen_at: x.seen_at })) };
}

// 설문 화면용 요약: 코어와 설문 모듈(form)을 마지막으로 본 때(없으면 null)와 사이트 도메인. 때는 한국 시각 기준 문구로 만든다
export async function formInstall(ctx: ConsoleCtx, siteId: string) {
  const st = await siteInstallStatus(ctx, siteId);
  const site = (await formSites(ctx)).find((s) => s.id === siteId);
  const at = (iso?: string | null) => (iso ? (ctx.locale === "en" ? whenEn(iso) : whenKo(iso, new Date(), true)) : null);
  return { href: site ? `/console/${ctx.workspace.slug}/${site.key}/install` : null, domain: site?.domain ?? site?.name ?? "", core: at(st?.core.seen_at), form: at(st?.modules.find((m) => m.name === "form")?.seen_at) };
}

export function whenEn(iso: string) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", ...o });
  const same = (a: Date, b: Date) => f({ dateStyle: "short" }).format(a) === f({ dateStyle: "short" }).format(b);
  const d = new Date(iso), n = new Date();
  const time = f({ hour: "numeric", minute: "2-digit" }).format(d);
  if (same(d, n)) return `today ${time}`;
  if (same(d, new Date(n.getTime() - 86_400_000))) return `yesterday ${time}`;
  return f({ month: "short", day: "numeric" }).format(d);
}
