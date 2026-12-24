import "server-only";
import { termBaseUrl, sendBaseUrl } from "./base-url";
import { randomId } from "./link-data";
import { t, type Locale } from "./i18n";
import { isHttpsUrl, type Block, type Run } from "./send-blocks";
import { addGroupRecipients, consenterItems, noticeFromItem, recordChangeNotices, type GroupItem, type SendActor } from "./send-data";

import { noticeSchedule, noticeDays } from "./term-notice-rule";
export { noticeSchedule, noticeDays };

const ymd = (d: string) => { const [y, m, dd] = d.split("-"); return `${y}. ${+m}. ${+dd}`; };
// 광고 수신 동의 항목(template_key)만 철회 링크가 붙는 기존 문구를 쓰고, 나머지(privacy, null)는 약관 항목이다
export const AD_KEYS = ["marketing_email", "marketing_sms", "night_ad"];
export const NOTICE_MAX = 3000;
export type NoticeCtx = {
  site: string; itemName: string; effectiveOn: string; compareUrl: string; withdrawUrl: string;
  templateKey?: string | null; message?: string | null; fullUrl?: string; contact?: string;
};

// 안내문: 빈 줄로 문단, "- " 줄은 목록, [글](https://...)와 맨 https 주소는 링크, 그 밖은 글자 그대로
const LINK = /\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|https:\/\/[^\s<>"']+/g;
function runs(line: string): Run[] {
  const out: Run[] = []; let at = 0;
  const push = (text: string, href?: string) => { if (text) out.push(href && isHttpsUrl(href) ? { text, href } : { text }); };
  for (const m of line.matchAll(LINK)) {
    push(line.slice(at, m.index));
    if (m[1]) push(m[1], m[2]);
    else { const u = m[0].replace(/[.,;:!?]+$/, ""); push(u, u); at = m.index + u.length; continue; }
    at = m.index + m[0].length;
  }
  push(line.slice(at));
  return out;
}
export function noticeBlocks(message: string | null | undefined): Block[] {
  const blocks: Block[] = [];
  for (const chunk of (message ?? "").slice(0, NOTICE_MAX).replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let para: string[] = []; let list: Run[][] = [];
    const flushP = () => { if (para.length) blocks.push({ type: "p", runs: runs(para.join(" ")) }); para = []; };
    const flushL = () => { if (list.length) blocks.push({ type: "ul", items: list }); list = []; };
    for (const raw of chunk.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("- ")) { flushP(); list.push(runs(line.slice(2).trim())); } else { flushL(); para.push(line); }
    }
    flushP(); flushL();
  }
  return blocks;
}

// 알림 메일 한 통(시안 미리보기 문구). 광고 수신 동의 항목은 제목, 시행일, 비교 보기 링크, 수신 동의 철회 링크.
// 약관 항목은 안내문(있으면) 아래에 시행일, 전문 링크, 비교 보기 링크, 동의 간주 문장, 거부 연락처
export function changeNoticeMail(c: NoticeCtx, L: Locale = "ko"): { subject: string; blocks: Block[] } {
  const v = { site: c.site, item: c.itemName, on: ymd(c.effectiveOn) };
  const subject = t(L, "term.nt.mail.subject", v);
  const msg = noticeBlocks(c.message);
  // templateKey 를 안 넘기면(undefined) 예전 호출처럼 광고 수신 동의 문구. 약관 항목은 null 이나 privacy 로 넘긴다
  if (c.templateKey === undefined || AD_KEYS.includes(c.templateKey ?? "")) {
    return { subject, blocks: [...msg, { type: "p", runs: [
      { text: t(L, "term.nt.mail.a", v) },
      { text: t(L, "term.nt.mail.cmp"), href: c.compareUrl },
      { text: t(L, "term.nt.mail.b") },
      { text: t(L, "term.nt.mail.wd"), href: c.withdrawUrl },
      { text: t(L, "term.nt.mail.c") },
    ] }] };
  }
  return { subject, blocks: [...msg,
    { type: "p", runs: [{ text: t(L, "term.nt.mail.t.a", v) }] },
    { type: "p", runs: [
      { text: t(L, "term.nt.mail.t.full"), href: c.fullUrl },
      { text: t(L, "term.nt.mail.t.sep") },
      { text: t(L, "term.nt.mail.t.cmpl"), href: c.compareUrl },
      { text: t(L, "term.nt.mail.t.end") },
    ] },
    { type: "p", runs: [{ text: t(L, "term.nt.mail.t.deemed") }] },
    { type: "p", runs: [{ text: t(L, "term.nt.mail.t.contact", { contact: c.contact ?? "" }) }] },
  ] };
}

export type QueueIo = {
  consenters: (ws: string, item: string) => Promise<GroupItem[]>;
  add: typeof addGroupRecipients;
  record: typeof recordChangeNotices;
  from?: (ws: string, item: string) => Promise<{ site: string; widgetId: string | null }>;
};
export const realIo: QueueIo = { consenters: consenterItems, add: addGroupRecipients, record: recordChangeNotices, from: noticeFromItem };

// 알려요 배포: 지금 이 항목에 동의한 고객을 배포 한 건마다 하나인 그룹 발송에 담고, 예약 시각(sendAt)까지 큐 작업을 미룬다.
// 받는 사람마다 수신 동의 철회 링크(/u/<받는 사람 id>)가 다르다. 보낸 기록(안내 기록)은 같이 남긴다.
// ponytail: 대상은 배포 시점의 명단이다. 예약 사이에 철회한 고객은 보내기 직전 검사(수신 거부, 반송)로만 걸러진다
export async function queueChangeNotice(
  ws: string, actor: SendActor,
  p: { textId: string; itemId: string; itemName: string; site: string; effectiveOn: string; compareUrl: string; sendAt: Date } & Pick<NoticeCtx, "templateKey" | "message" | "fullUrl" | "contact">,
  io: QueueIo = realIo,
): Promise<{ send_id: string; added: number } | null> {
  const people = await io.consenters(ws, p.itemId);
  if (!people.length) return null;
  const nf = io.from ? await io.from(ws, p.itemId) : null; // 제목의 사이트 이름과 보내는 사람은 항목이 속한 사이트 기준이다
  const site = nf?.site ?? p.site;
  const items = people.map((x) => {
    const id = randomId(20);
    const m = changeNoticeMail({ site, itemName: p.itemName, effectiveOn: p.effectiveOn, compareUrl: p.compareUrl, withdrawUrl: `${sendBaseUrl()}/u/${id}`, templateKey: p.templateKey, message: p.message, fullUrl: p.fullUrl, contact: p.contact });
    return { ...x, id, subject: m.subject, blocks: m.blocks };
  });
  const r = await io.add(ws, actor, { kind: "change", subject: items[0].subject, items, deployId: p.textId, sendAt: p.sendAt, widgetId: nf?.widgetId ?? null });
  await io.record(ws, actor, r.send_id, p.textId, p.itemId);
  return r;
}

// 약관 비교 보기 주소: 새 버전 페이지에서 지난 버전과 비교(?vs=)한다
export const compareUrl = (slug: string, itemId: string, version: string, prevVersion: string | null) =>
  `${termBaseUrl()}/${encodeURIComponent(slug)}/${itemId}/${encodeURIComponent(version)}${prevVersion ? `?vs=${encodeURIComponent(prevVersion)}` : ""}`;
