import "server-only";
import { db, must } from "./db";

// 레거시 표(DB legacy_routes): 옛 quiry.me 문의 주소를 새 주소로 301 하거나, 옮기지 않는 경로는 그대로 열고 세기만 한다.
export type LegacyRoute = { id: string; pattern: string; target: string | null; mode: "redirect" | "count" };
// quiry.me 호스트(로컬은 localhost)에만 적용한다. chat., lead. 같은 하위 도메인은 표를 보지 않는다
export const LEGACY_HOST = /^(quiry\.me|localhost)(:\d+)?$/i;

// ponytail: 줄은 몇 개뿐이라 전체를 읽어 30초 메모리 캐시한다. 줄을 끄면 인스턴스마다 최대 30초 늦게 닿는다
let cache: { at: number; rows: LegacyRoute[] } | null = null;
async function routes(): Promise<LegacyRoute[]> {
  if (cache && Date.now() - cache.at < 30_000) return cache.rows;
  let rows: LegacyRoute[] = [];
  // 읽기에 실패하면 표 없이 지나간다(사이트를 막지 않는다). 실패도 30초 캐시해 DB 를 두드리지 않는다
  try { rows = (must(await db().from("legacy_routes").select("id,pattern,target,mode").eq("enabled", true).order("priority")) ?? []) as LegacyRoute[]; } catch { /* 표 없이 */ }
  cache = { at: Date.now(), rows };
  return rows;
}

const SETTINGS_APP = "console-settings-app";

// 경로에 처음 맞는 줄과 (redirect 이면) 새 주소. 경로와 쿼리는 그대로 붙인다
export function matchLegacy(rows: LegacyRoute[], path: string, search: string): { route: LegacyRoute; to: string | null } | null {
  for (const r of rows) {
    let re: RegExp;
    try { re = new RegExp(r.pattern); } catch { continue; }
    if (!re.test(path)) continue;
    // 설정 줄은 문의 아닌 앱(?app= 이 있고 inquiry 가 아님)일 때만 쓴다. 아니면 건너뛰어 console-chat 이 301 한다
    if (r.id === SETTINGS_APP) { const app = new URLSearchParams(search).get("app"); if (!app || app === "inquiry") continue; }
    return { route: r, to: r.mode === "redirect" && r.target ? path.replace(re, r.target) + search : null };
  }
  return null;
}

export async function legacyDecision(host: string, method: string, path: string, search: string, defer: (p: Promise<unknown>) => void): Promise<{ to: string | null } | null> {
  if (!LEGACY_HOST.test(host)) return null;
  const hit = matchLegacy(await routes(), path, search);
  if (!hit) return null;
  // 301 은 읽기 요청만(폼 제출 같은 POST 는 그대로 처리). 센다: 응답을 늦추지 않게 응답 뒤에 쓴다
  const to = method === "GET" || method === "HEAD" ? hit.to : null;
  defer(Promise.resolve(db().rpc("legacy_hit", { p_route: hit.route.id })).catch(() => {}));
  return { to };
}
