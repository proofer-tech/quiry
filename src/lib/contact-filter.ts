// 고객 상세 문의 탭, 활동 탭 필터(주소 키 해석 + 걸러내기). 서버 페이지에서만 쓴다.
import { ACT_GROUP, type Activity, type ConvCard } from "./crm-data";

export type TabFilter = { q: string; st: string[]; site: string; as: string; p: string; k: string[]; who: string; sv: string[] };
const list = (v?: string) => (v ? v.split(",").filter(Boolean) : []);
export const parseTab = (sp: Record<string, string | undefined>): TabFilter => ({
  q: (sp.q ?? "").slice(0, 200), st: list(sp.st), site: sp.site ?? "", as: sp.as ?? "", p: ["7", "30", "90"].includes(sp.p ?? "") ? sp.p! : "", k: list(sp.k), who: sp.who ?? "", sv: list(sp.sv),
});
const since = (p: string) => (p ? Date.now() - Number(p) * 86400000 : 0);
export const tabActive = (f: TabFilter) => !!(f.q || f.st.length || f.site || f.as || f.p || f.k.length || f.who || f.sv.length);

// skip: 그 항목의 숫자를 셀 때 그 항목만 빼고 건다
export function filterCards(cards: ConvCard[], f: TabFilter, me: string, skip?: "st" | "as" | "site" | "p") {
  const needle = f.q.toLowerCase(), from = since(f.p);
  return cards.filter((c) =>
    (!needle || c.title.toLowerCase().includes(needle) || (c.preview ?? "").toLowerCase().includes(needle) || c.bodies.some((b) => b.toLowerCase().includes(needle)))
    && (skip === "st" || !f.st.length || f.st.includes(c.status))
    && (skip === "site" || !f.site || c.site?.id === f.site)
    && (skip === "as" || !f.as || (f.as === "none" ? !c.assigneeId : c.assigneeId === (f.as === "me" ? me : f.as)))
    && (skip === "p" || !from || Date.parse(c.at) >= from));
}
export const matchCount = (c: ConvCard, q: string) => (q ? c.bodies.filter((b) => b.toLowerCase().includes(q.toLowerCase())).length : 0);

export function filterActivity(items: Activity[], f: TabFilter, skip?: "k" | "who" | "site" | "p" | "sv") {
  const needle = f.q.toLowerCase(), from = since(f.p);
  return items.filter((a) =>
    (!needle || `${a.text} ${a.sub ?? ""}`.toLowerCase().includes(needle))
    && (skip === "sv" || !f.sv.length || (!!a.svc && f.sv.includes(a.svc)))
    && (skip === "k" || !f.k.length || f.k.includes(ACT_GROUP[a.kind]))
    && (skip === "who" || !f.who || a.who === f.who)
    && (skip === "site" || !f.site || a.siteId === f.site)
    && (skip === "p" || !from || Date.parse(a.at) >= from));
}
