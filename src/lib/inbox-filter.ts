// 받은 문의 상세 필터: 주소 키 <-> 조건. 서버(목록, 개수, MCP)와 다이얼로그가 같은 해석을 쓴다.
export type InboxStatus = "open" | "snoozed" | "closed";
export const SEARCH_IN = ["m", "c", "n", "a"] as const; // 메시지, 고객 이름과 연락처, 내부 메모, 첨부 파일 이름
export type SearchIn = (typeof SEARCH_IN)[number];
export type InboxQuery = {
  q: string; in: SearchIn[]; statuses: InboxStatus[]; reply: "" | "need" | "done"; sites: string[];
  assignees: string[]; // "me" | "none" | 계정 id
  dateBy: "last" | "start"; period: "" | "today" | "7" | "30" | "90" | "custom"; from: string; to: string;
  unread: boolean; attach: boolean; ai: boolean; note: boolean; imported: boolean;
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const list = (v?: string) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
const ST: InboxStatus[] = ["open", "snoozed", "closed"];

export function parseInbox(sp: Record<string, string | undefined>): InboxQuery {
  const ins = list(sp.in).filter((x): x is SearchIn => (SEARCH_IN as readonly string[]).includes(x));
  const period = (["today", "7", "30", "90", "custom"] as const).find((p) => p === sp.dp) ?? "";
  return {
    q: (sp.q ?? "").slice(0, 200), in: ins.length ? ins : ["m", "c"],
    statuses: list(sp.s).filter((x): x is InboxStatus => (ST as string[]).includes(x)),
    reply: sp.r === "need" || sp.r === "done" ? sp.r : "", sites: list(sp.w).slice(0, 50),
    assignees: list(sp.a).slice(0, 50), dateBy: sp.dk === "start" ? "start" : "last", period,
    from: sp.df && DAY.test(sp.df) ? sp.df : "", to: sp.dt && DAY.test(sp.dt) ? sp.dt : "",
    unread: sp.un === "1", attach: sp.at === "1", ai: sp.ai === "1", note: sp.nt === "1", imported: sp.im === "1",
  };
}

// 기본값과 다른 상세 조건 수(버튼 배지). 검색어, 보기(f), 상태 탭(s 하나)은 세지 않는다
export function advancedCount(o: InboxQuery) {
  return (o.q && (o.in.join() !== "m,c") ? 1 : 0) + (o.statuses.length > 1 ? 1 : 0) + (o.reply ? 1 : 0) + (o.sites.length > 1 ? 1 : 0) + (o.assignees.length ? 1 : 0)
    + (o.period ? 1 : 0) + [o.unread, o.attach, o.ai, o.note, o.imported].filter(Boolean).length;
}

// 기간 -> [시작, 끝) ISO. 직접 입력은 날짜(하루 전체, 서버 시간대)
export function periodRange(o: Pick<InboxQuery, "period" | "from" | "to">, now = new Date()): { from?: string; to?: string } {
  if (o.period === "today") { const d = new Date(now); d.setHours(0, 0, 0, 0); return { from: d.toISOString() }; }
  if (o.period === "7" || o.period === "30" || o.period === "90") return { from: new Date(now.getTime() - Number(o.period) * 86400000).toISOString() };
  if (o.period === "custom") return { from: o.from ? new Date(`${o.from}T00:00:00`).toISOString() : undefined, to: o.to ? new Date(new Date(`${o.to}T00:00:00`).getTime() + 86400000).toISOString() : undefined };
  return {};
}

// 조건 -> 주소 키(기본값은 생략). f(보기)는 호출하는 쪽이 따로 붙인다
export function inboxParams(o: InboxQuery): Record<string, string> {
  const p: Record<string, string> = {};
  if (o.q) p.q = o.q;
  if (o.q && o.in.join() !== "m,c") p.in = o.in.join();
  if (o.statuses.length) p.s = o.statuses.join();
  if (o.reply) p.r = o.reply;
  if (o.sites.length) p.w = o.sites.join();
  if (o.assignees.length) p.a = o.assignees.join();
  if (o.period) { p.dp = o.period; if (o.dateBy === "start") p.dk = "start"; if (o.period === "custom") { if (o.from) p.df = o.from; if (o.to) p.dt = o.to; } }
  if (o.unread) p.un = "1"; if (o.attach) p.at = "1"; if (o.ai) p.ai = "1"; if (o.note) p.nt = "1"; if (o.imported) p.im = "1";
  return p;
}
