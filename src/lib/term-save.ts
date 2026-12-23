import "server-only";
import { loadPlanTable } from "./plan-load";
import { db, must } from "./db";
import { applyTerm, type TermPatch } from "./term-settings";
import { enableNeeds, servicesOn } from "./services-on";

// 약관 통지 설정 저장의 공용 명령. 콘솔 saveTermSettings 와 MCP update_term_notice 가 같이 쓴다(Free/Business 범위 D33, 발송 연동 D3).
// 이벤트는 호출한 쪽이 남긴다(콘솔은 emitSettingsUpdated, MCP 는 auditMcp 로 via 를 붙인다).
// ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 되돌아간다(saveFormDefaults 와 같다)
export async function saveTerm(wsId: string, actor: string, patch: TermPatch, withSend = false): Promise<{ ok: boolean; code?: "partner_only" | "needs_send" }> {
  const p: TermPatch = { showQuiry: typeof patch.showQuiry === "boolean" ? patch.showQuiry : undefined, autoNotice: typeof patch.autoNotice === "boolean" ? patch.autoNotice : undefined, reconfirm: typeof patch.reconfirm === "boolean" ? patch.reconfirm : undefined };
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
