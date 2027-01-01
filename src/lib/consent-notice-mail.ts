// 처리 결과 통지와 재확인 안내의 제목과 본문 만들기(순수 함수, 시험 대상). 항목 이름과 철회 문구를 실제 항목에 맞춘다.
import { fillNotice, noticeDate, type NoticeFacts } from "./consent-notice";
import { t, type Locale } from "./i18n";
import type { Block } from "./send-blocks";

type Tpl = { subject: string; blocks: Block[] };
type Who = { site: string; company?: string };
const p = (text: string): Block => ({ type: "p", runs: [{ text }] });
export const requestName = (key: string, L: Locale = "ko") => t(L, `term.n.tbl.reqName.${key}`);
export const noticeLabels = (L: Locale = "ko") => ({ sender: t(L, "term.n.tbl.sender"), request: t(L, "term.n.tbl.request"), requestedOn: t(L, "term.n.tbl.on"), result: t(L, "term.n.tbl.result") });

// 처리 결과: 동의만이면 시스템 템플릿 그대로, 철회만이면 철회 문구, 섞였으면 둘 다 처리했다는 문구
export function resultMail(tpl: Tpl, who: Who, events: { key: string; kind: "granted" | "withdrawn"; on: Date }[], L: Locale = "ko") {
  const granted = events.some((e) => e.kind === "granted"), withdrawn = events.some((e) => e.kind === "withdrawn");
  const own: Tpl = !withdrawn ? tpl
    : !granted ? { subject: t(L, "term.n.res.wd.subject"), blocks: [p(t(L, "term.n.res.wd.a")), p(t(L, "term.n.res.wd.b"))] }
      : { subject: t(L, "term.n.res.mix.subject"), blocks: [p(t(L, "term.n.res.mix.a")), ...tpl.blocks.slice(1)] };
  const rows = events.map((e) => ({ label: requestName(e.key, L), on: e.on, result: t(L, e.kind === "granted" ? "term.n.tbl.resName" : "term.n.tbl.resWd") }));
  return fillNotice("consent_result", own, { ...who, requestLabel: rows[0].label, requestedOn: rows[0].on, labels: noticeLabels(L), rows });
}

// 재확인: 항목이 하나거나 동의한 날이 같으면 템플릿 문장에 항목 이름을 넣고, 날이 다르면 항목마다 동의 날짜를 적는다
export function reconfirmMail(tpl: Tpl, who: Who, items: { key: string; on: Date }[], L: Locale = "ko") {
  const what = [...new Set(items.map((i) => t(L, `term.n.re.what.${i.key}`)))].join(", ");
  const sameDay = new Set(items.map((i) => noticeDate(i.on))).size === 1;
  const facts: NoticeFacts = { ...who, requestLabel: "", requestedOn: items[0].on, labels: noticeLabels(L), what, ...(sameDay ? {} : { agreed: { lead: t(L, "term.n.re.multi", { what }), rows: items.map((i) => ({ label: requestName(i.key, L), on: i.on })) } }) };
  return fillNotice("consent_reconfirm", tpl, facts);
}
