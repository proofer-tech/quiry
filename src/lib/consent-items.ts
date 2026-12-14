import "server-only";
import { db, must, rpc } from "@/lib/db";

// 약관과 동의 항목(term.quiry.me 목록). 읽기는 테이블에서, 쓰기는 cmd_consent 로만 한다(직접 쓰기 권한은 회수돼 있다).
export type TermSite = { id: string; key: string; name: string; domain: string | null; icon: string | null };
export type TermItem = {
  id: string; name: string; template_key: string | null; created_at: string;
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
export async function listItems(wsId: string): Promise<TermItem[]> {
  const items = must(await db().from("consent_items").select("id,name,template_key,created_at").eq("workspace_id", wsId).order("created_at", { ascending: true }).order("id")) as Omit<TermItem, "version" | "granted">[];
  return Promise.all(items.map(async (it) => {
    const txt = must(await db().from("consent_texts").select("version,effective_on,seq").eq("item_id", it.id).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false }).limit(1)) as { version: string; effective_on: string; seq: number }[];
    const { count } = await db().from("consents").select("contact_id", { count: "exact", head: true }).eq("workspace_id", wsId).eq("item_id", it.id).eq("status", "granted");
    const v = txt[0];
    return { ...it, version: v ? (v.version || `${v.effective_on.replaceAll("-", "")}-${v.seq}`) : null, granted: count ?? 0 };
  }));
}

// 쓰기: cmd_consent 한 곳
export async function cmdConsent<T = Record<string, unknown>>(wsId: string, actor: string, action: "item_create" | "item_seed", args: Record<string, unknown>): Promise<T> {
  return rpc<T>("cmd_consent", { p_ws: wsId, p_actor: actor, p_action: action, p_args: args });
}
