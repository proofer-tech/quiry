import "server-only";
import { loadPlanTable } from "./plan-load";
import { db, must } from "./db";
import { applyTerm, termFromChosen, type TermPatch } from "./term-settings";
import { accountSiteIds, canSite } from "./site-scope";
import { termSites } from "./consent-items";
import { noticeFromSite } from "./send-data";
import type { ConsoleCtx } from "./console-auth";
import { enableNeeds, servicesOn } from "./services-on";

// 사이트별 보내는 주소를 보고 바꿀 수 있는 사이트의 권한. 콘솔 설정의 사이트 목록(visibleSites)과 같은 판정이다
const SITE_KEY = "site.settings.read";
export type TermFromSite = { id: string; key: string; name: string; term: boolean; address: string | null; ownAddress: string | null; noSender: boolean };
// 콘솔 통지 화면과 MCP get_term_notice 가 같이 읽는다. term 은 저장한 선택, address 는 지금 실제로 나가는 From 주소다. noSender 는 연결한 보내는 사람 없이 term 주소로 나가는 사이트다
// ponytail: 사이트마다 noticeFromSite 를 부른다. 사이트가 수십 개를 넘으면 한 번에 읽는다
export async function termFromSites(ctx: ConsoleCtx, settings: unknown): Promise<TermFromSite[]> {
  const [sites, ids] = await Promise.all([termSites(ctx.workspace.id), accountSiteIds(ctx, [SITE_KEY])]);
  const allowed = new Set(ids);
  return Promise.all(sites.filter((s) => allowed.has(s.id)).map(async (s) => {
    const f = await noticeFromSite(ctx.workspace.id, s.id);
    return { id: s.id, key: s.key, name: s.name, term: termFromChosen(settings, s.id), address: f.address, ownAddress: f.ownAddress, noSender: f.term && !f.linked };
  }));
}

// 약관 통지 설정 저장의 공용 명령. 콘솔 saveTermSettings 와 MCP update_term_notice 가 같이 쓴다(Free/Business 범위 D33, 발송 연동 D3).
// 이벤트는 호출한 쪽이 남긴다(콘솔은 emitSettingsUpdated, MCP 는 auditMcp 로 via 를 붙인다).
// ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 되돌아간다(saveFormDefaults 와 같다)
export async function saveTerm(wsId: string, actor: string, patch: TermPatch, withSend = false, ctx?: ConsoleCtx): Promise<{ ok: boolean; code?: "partner_only" | "needs_send" | "site_not_found" }> {
  const p: TermPatch = { showQuiry: typeof patch.showQuiry === "boolean" ? patch.showQuiry : undefined, autoNotice: typeof patch.autoNotice === "boolean" ? patch.autoNotice : undefined, reconfirm: typeof patch.reconfirm === "boolean" ? patch.reconfirm : undefined };
  if (typeof patch.from?.widgetId === "string" && typeof patch.from.term === "boolean") {
    // 권한 범위 밖 사이트와 다른 워크스페이스의 사이트 id 는 저장하지 않는다
    if (ctx && !(await canSite(ctx, SITE_KEY, patch.from.widgetId))) return { ok: false, code: "site_not_found" };
    if (!(await db().from("widgets").select("id").eq("workspace_id", wsId).eq("id", patch.from.widgetId).maybeSingle()).data) return { ok: false, code: "site_not_found" };
    p.from = { widgetId: patch.from.widgetId, term: patch.from.term };
  }
  await loadPlanTable();
  const row = must(await db().from("workspaces").select("plan,plan_override,settings,workspace_app_packs(pack)").eq("id", wsId).single()) as { plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: Record<string, unknown> | null };
  const r = applyTerm(row.settings, row, p, actor, new Date());
  if (!r.ok) return { ok: false, code: r.code };
  let settings: Record<string, unknown> = { ...(row.settings ?? {}), term: r.term };
  if (p.autoNotice || p.reconfirm) {
    const needs = enableNeeds("term.auto_notice", servicesOn(settings));
    if (needs.length && !withSend) return { ok: false, code: "needs_send" };
    if (needs.length) settings = { ...settings, services: { ...servicesOn(settings), ...Object.fromEntries(needs.map((n) => [n, true])) } };
  }
  must(await db().from("workspaces").update({ settings }).eq("id", wsId).select("id"));
  return { ok: true };
}
