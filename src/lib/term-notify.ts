import "server-only";
import { termBaseUrl, sendBaseUrl } from "./base-url";
import { randomId } from "./link-data";
import { t, type Locale } from "./i18n";
import type { Block } from "./send-blocks";
import { addGroupRecipients, consenterItems, recordChangeNotices, type GroupItem, type SendActor } from "./send-data";

import { noticeSchedule, noticeDays } from "./term-notice-rule";
export { noticeSchedule, noticeDays };

const ymd = (d: string) => { const [y, m, dd] = d.split("-"); return `${y}. ${+m}. ${+dd}`; };
export type NoticeCtx = { site: string; itemName: string; effectiveOn: string; compareUrl: string; withdrawUrl: string };
// 알림 메일 한 통(시안 미리보기 문구): 제목, 시행일, 약관 비교 보기 링크, 수신 동의 철회 링크
export function changeNoticeMail(c: NoticeCtx, L: Locale = "ko"): { subject: string; blocks: Block[] } {
  const v = { site: c.site, item: c.itemName, on: ymd(c.effectiveOn) };
  return {
    subject: t(L, "term.nt.mail.subject", v),
    blocks: [{ type: "p", runs: [
      { text: t(L, "term.nt.mail.a", v) },
      { text: t(L, "term.nt.mail.cmp"), href: c.compareUrl },
      { text: t(L, "term.nt.mail.b") },
      { text: t(L, "term.nt.mail.wd"), href: c.withdrawUrl },
      { text: t(L, "term.nt.mail.c") },
    ] }],
  };
}

export type QueueIo = {
  consenters: (ws: string, item: string) => Promise<GroupItem[]>;
  add: typeof addGroupRecipients;
  record: typeof recordChangeNotices;
};
export const realIo: QueueIo = { consenters: consenterItems, add: addGroupRecipients, record: recordChangeNotices };

// 알려요 배포: 지금 이 항목에 동의한 고객을 배포 한 건마다 하나인 그룹 발송에 담고, 예약 시각(sendAt)까지 큐 작업을 미룬다.
// 받는 사람마다 수신 동의 철회 링크(/u/<받는 사람 id>)가 다르다. 보낸 기록(안내 기록)은 같이 남긴다.
// ponytail: 대상은 배포 시점의 명단이다. 예약 사이에 철회한 고객은 보내기 직전 검사(수신 거부, 반송)로만 걸러진다
export async function queueChangeNotice(
  ws: string, actor: SendActor,
  p: { textId: string; itemId: string; itemName: string; site: string; effectiveOn: string; compareUrl: string; sendAt: Date },
  io: QueueIo = realIo,
): Promise<{ send_id: string; added: number } | null> {
  const people = await io.consenters(ws, p.itemId);
  if (!people.length) return null;
  const items = people.map((x) => {
    const id = randomId(20);
    const m = changeNoticeMail({ site: p.site, itemName: p.itemName, effectiveOn: p.effectiveOn, compareUrl: p.compareUrl, withdrawUrl: `${sendBaseUrl()}/u/${id}` });
    return { ...x, id, subject: m.subject, blocks: m.blocks };
  });
  const r = await io.add(ws, actor, { kind: "change", subject: items[0].subject, items, deployId: p.textId, sendAt: p.sendAt });
  await io.record(ws, actor, r.send_id, p.textId, p.itemId);
  return r;
}

// 약관 비교 보기 주소: 새 버전 페이지에서 지난 버전과 비교(?vs=)한다
export const compareUrl = (slug: string, itemId: string, version: string, prevVersion: string | null) =>
  `${termBaseUrl()}/${encodeURIComponent(slug)}/${itemId}/${encodeURIComponent(version)}${prevVersion ? `?vs=${encodeURIComponent(prevVersion)}` : ""}`;
