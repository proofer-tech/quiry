import "server-only";
import { db, must } from "./db";
import type { ConsoleCtx } from "./console-auth";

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

// 설문 화면용 요약: 코어를 본 적이 있는지, 설문 모듈(form)을 본 적이 있는지. 사이트를 못 찾으면 둘 다 false
export async function formInstall(ctx: ConsoleCtx, siteId: string) {
  const st = await siteInstallStatus(ctx, siteId);
  return { core: !!st?.core.seen_at, form: !!st?.modules.some((m) => m.name === "form") };
}
