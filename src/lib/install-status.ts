import "server-only";
import { db, must } from "./db";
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

// 설치 확인 보고: 코어를 본 때는 항상, 모듈은 보고된 것만 갱신한다
export async function reportInstall(widgetId: string, modules: unknown) {
  const now = new Date().toISOString();
  must(await db().from("widgets").update({ core_seen_at: now }).eq("id", widgetId));
  const rows = parseModules(modules).map((m) => ({ widget_id: widgetId, name: m.name, version: m.version, seen_at: now }));
  if (rows.length) must(await db().from("widget_modules").upsert(rows, { onConflict: "widget_id,name" }));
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
  return { href: site ? `/${ctx.workspace.slug}/${site.key}/install` : null, domain: site?.domain ?? site?.name ?? "", core: at(st?.core.seen_at), form: at(st?.modules.find((m) => m.name === "form")?.seen_at) };
}

function whenEn(iso: string) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", ...o });
  const same = (a: Date, b: Date) => f({ dateStyle: "short" }).format(a) === f({ dateStyle: "short" }).format(b);
  const d = new Date(iso), n = new Date();
  const time = f({ hour: "numeric", minute: "2-digit" }).format(d);
  if (same(d, n)) return `today ${time}`;
  if (same(d, new Date(n.getTime() - 86_400_000))) return `yesterday ${time}`;
  return f({ month: "short", day: "numeric" }).format(d);
}
