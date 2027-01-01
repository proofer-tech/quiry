import "server-only";
import { termBaseUrl, sendBaseUrl } from "./base-url";
import { randomId } from "./link-data";
import { t, type Locale } from "./i18n";
import { AD_KEYS } from "./consent-items-keys";
import { isHttpsUrl, type Block, type Run } from "./send-blocks";
import { db, must } from "./db";
import { getItem } from "./consent-items";
import { versionName } from "./term-version";
import { addGroupRecipients, consenterItems, loadSendWs, noticeFromItem, renderNotice, type NoticeFrom, type SendWs, recordChangeNotices, type GroupItem, type SendActor } from "./send-data";

import { clauseChanges, clauseTexts, type ClauseChanges, type ClauseText } from "./term-public";
import { noticeSchedule, noticeDays, type NoticeReason } from "./term-notice-rule";
export { noticeSchedule, noticeDays };

const ymd = (d: string) => { const [y, m, dd] = d.split("-"); return `${y}. ${+m}. ${+dd}`; };
// 광고 수신 동의 항목(template_key)만 철회 링크가 붙는 기존 문구를 쓰고, 나머지(privacy, null)는 약관 항목이다
export { AD_KEYS };
export const NOTICE_MAX = 3000;
export const CHANGE_LIST_MAX = 10; // 신설, 변경, 삭제마다 메일에 싣는 제목 수. 넘으면 비교 보기로 잇는다
export const CHANGE_TEXT_MAX = 160; // 조항마다 메일에 싣는 기존 글과 바뀐 글의 길이. 넘으면 자르고 나머지는 비교 보기에서 본다
export type NoticeChanges = ClauseChanges & { texts?: Record<string, ClauseText> };
export type NoticeCtx = {
  site: string; itemName: string; effectiveOn: string; compareUrl?: string; withdrawUrl: string;
  templateKey?: string | null; message?: string | null; reason?: NoticeReason | null; fullUrl?: string; contact?: string; changes?: NoticeChanges | null;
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

function changeBlocks(c: NoticeCtx, L: Locale): Block[] {
  if (!c.changes) return [];
  return (["added", "changed", "removed"] as const).flatMap((k): Block[] => {
    const all = c.changes![k];
    if (!all.length) return [];
    const items: Run[][] = all.slice(0, CHANGE_LIST_MAX).map((text) => clauseRuns(k, text, c.changes!.texts?.[text], L));
    const rest = all.length - items.length;
    if (rest) items.push([{ text: t(L, "term.nt.mail.t.more", { n: String(rest) }), ...(c.compareUrl ? { href: c.compareUrl } : {}) }]);
    return [{ type: "h2", runs: [{ text: t(L, `term.nt.mail.t.${k}`) }] }, { type: "ul", items }];
  });
}
const cut = (s: string) => (s.length > CHANGE_TEXT_MAX ? `${s.slice(0, CHANGE_TEXT_MAX).replace(/\s+\S*$/, "")} ...` : s);
// 조항 한 줄: 굵은 제목 아래에 새 조항은 앞부분, 바뀐 조항은 기존 글과 바뀐 글
function clauseRuns(k: keyof ClauseChanges, title: string, x: ClauseText | undefined, L: Locale): Run[] {
  const out: Run[] = [{ text: title, b: true }];
  if (!x) return out;
  if (k !== "changed") return [...out, { text: `\n${cut(x.after || x.before)}` }];
  if (x.before) out.push({ text: `\n${t(L, "term.nt.mail.t.before")}: ${cut(x.before)}` });
  if (x.after) out.push({ text: `\n${t(L, x.before ? "term.nt.mail.t.after" : "term.nt.mail.t.plus")}: ${cut(x.after)}` });
  return out;
}

// 알림 메일 한 통(시안 미리보기 문구). 광고 수신 동의 항목은 제목, 시행일, 비교 보기 링크, 수신 동의 철회 링크.
// 약관 항목은 제목, 시행일 문장, 시행일과 이유와 문의 요약, 안내문(있으면), 바뀐 조항(신설, 변경, 삭제)과 달라진 글, 전문 버튼, 비교 보기 링크, 동의 간주 문장, 거부 연락처(개인정보 수집, 이용 동의 항목은 간주 문장 대신 새로 동의해야 적용된다는 문장)
export function changeNoticeMail(c: NoticeCtx, L: Locale = "ko"): { subject: string; blocks: Block[] } {
  const v = { site: c.site, item: c.itemName, on: ymd(c.effectiveOn) };
  const subject = t(L, "term.nt.mail.subject", v);
  const msg = noticeBlocks(c.message);
  // templateKey 를 안 넘기면(undefined) 예전 호출처럼 광고 수신 동의 문구. 약관 항목은 null 이나 privacy 로 넘긴다
  if (c.templateKey === undefined || AD_KEYS.includes(c.templateKey ?? "")) {
    return { subject, blocks: [...msg, { type: "p", runs: [
      ...(c.compareUrl ? [
        { text: t(L, "term.nt.mail.a", v) },
        { text: t(L, "term.nt.mail.cmp"), href: c.compareUrl },
        { text: t(L, "term.nt.mail.b") },
      ] : [{ text: t(L, "term.nt.mail.a0", v) }]),
      { text: t(L, "term.nt.mail.wd"), href: c.withdrawUrl },
      { text: t(L, "term.nt.mail.c") },
    ] }] };
  }
  const facts: [string, string][] = [[t(L, "term.nt.mail.t.f.on"), v.on]];
  if (c.reason) facts.push([t(L, "term.nt.mail.t.f.why"), c.reason.code === "custom" ? c.reason.text ?? "" : t(L, `term.nt.mail.t.why.${c.reason.code}`)]);
  if (c.contact) facts.push([t(L, "term.nt.mail.t.f.contact"), c.contact]);
  return { subject, blocks: [
    { type: "h1", runs: [{ text: t(L, "term.nt.mail.t.h", v) }] },
    { type: "p", runs: [{ text: t(L, "term.nt.mail.t.a", v) }] },
    { type: "quote", runs: facts.flatMap(([k, x], i) => [{ text: `${i ? "\n" : ""}${k}`, b: true }, { text: `  ${x}` }]) },
    ...msg,
    ...changeBlocks(c, L),
    ...(c.fullUrl ? [{ type: "btn" as const, label: t(L, "term.nt.mail.t.full"), url: c.fullUrl }] : []),
    ...(c.compareUrl ? [{ type: "p" as const, runs: [{ text: t(L, "term.nt.mail.t.cmpl"), href: c.compareUrl }] }] : []),
    // 개인정보 수집, 이용 동의는 거부하지 않았다고 동의로 보지 않는다(개인정보 보호법 제15조 제2항)
    ...(c.templateKey === "privacy" ? [
      { type: "h2" as const, runs: [{ text: t(L, "term.nt.mail.t.privacy.h") }] },
      { type: "p" as const, runs: [{ text: t(L, "term.nt.mail.t.privacy.a") }] },
      { type: "p" as const, runs: [{ text: t(L, "term.nt.mail.t.privacy.contact", { contact: c.contact ?? "" }) }] },
    ] : [
      { type: "h2" as const, runs: [{ text: t(L, "term.nt.mail.t.no") }] },
      { type: "p" as const, runs: [{ text: t(L, "term.nt.mail.t.deemed") }] },
      { type: "p" as const, runs: [{ text: t(L, "term.nt.mail.t.contact", { contact: c.contact ?? "" }) }] },
    ]),
  ] };
}

export type QueueIo = {
  consenters: (ws: string, item: string) => Promise<GroupItem[]>;
  add: typeof addGroupRecipients;
  record: typeof recordChangeNotices;
  from?: (ws: string, item: string) => Promise<{ site: string; widgetId: string | null; replyTo?: string | null; address?: string | null; term?: boolean; footer?: { contact?: string } }>;
};
// 변경 고지 본문의 거부 연락처. term 주소(noreply@term.quiry.me)는 답장을 받지 못해 답장 주소, 꼬리말 연락처가 모두 없을 때만 쓴다
const contactOf = (nf: { replyTo?: string | null; address?: string | null; term?: boolean; footer?: { contact?: string } } | null): string | undefined =>
  nf?.replyTo || (nf?.term ? nf.footer?.contact : null) || nf?.address || undefined;
export const realIo: QueueIo = { consenters: consenterItems, add: addGroupRecipients, record: recordChangeNotices, from: noticeFromItem };

// 알려요 배포: 지금 이 항목에 동의한 고객을 배포 한 건마다 하나인 그룹 발송에 담고, 예약 시각(sendAt)까지 큐 작업을 미룬다.
// 받는 사람마다 수신 동의 철회 링크(/u/<받는 사람 id>)가 다르다. 보낸 기록(안내 기록)은 같이 남긴다.
// ponytail: 대상은 배포 시점의 명단이다. 예약 사이에 철회한 고객은 보내기 직전 검사(수신 거부, 반송)로만 걸러진다
export async function queueChangeNotice(
  ws: string, actor: SendActor,
  p: { textId: string; itemId: string; itemName: string; site: string; effectiveOn: string; compareUrl?: string; compareFor?: (consentedTextId: string | null) => string | null; changesFor?: (consentedTextId: string | null) => NoticeChanges | null; sendAt: Date } & Pick<NoticeCtx, "templateKey" | "message" | "reason" | "fullUrl" | "contact">,
  io: QueueIo = realIo,
): Promise<{ send_id: string; added: number } | null> {
  const people = await io.consenters(ws, p.itemId);
  if (!people.length) return null;
  const nf = io.from ? await io.from(ws, p.itemId) : null; // 제목의 사이트 이름과 보내는 사람은 항목이 속한 사이트 기준이다
  const site = nf?.site ?? p.site;
  const items = people.map((x) => {
    const id = randomId(20);
    const cmp = p.compareFor ? p.compareFor(x.text_id ?? null) : p.compareUrl;
    const m = changeNoticeMail({ site, itemName: p.itemName, effectiveOn: p.effectiveOn, compareUrl: cmp || undefined, withdrawUrl: `${sendBaseUrl()}/u/${id}`, templateKey: p.templateKey, message: p.message, reason: p.reason, fullUrl: p.fullUrl, contact: p.contact ?? contactOf(nf), changes: p.changesFor?.(x.text_id ?? null) });
    const { text_id: _t, ...who } = x;
    return { ...who, id, subject: m.subject, blocks: m.blocks };
  });
  const r = await io.add(ws, actor, { kind: "change", subject: items[0].subject, items, deployId: p.textId, sendAt: p.sendAt, widgetId: nf?.widgetId ?? null });
  await io.record(ws, actor, r.send_id, p.textId, p.itemId);
  return r;
}

// 약관 비교 보기 주소: 새 버전 페이지에서 지난 버전과 비교(?vs=)한다
export const compareUrl = (slug: string, itemId: string, version: string, prevVersion: string | null) =>
  `${termBaseUrl()}/${encodeURIComponent(slug)}/${itemId}/${encodeURIComponent(version)}${prevVersion ? `?vs=${encodeURIComponent(prevVersion)}` : ""}`;

// ---- 고지 공통 함수: 콘솔 게시, 게시한 판에 고지 붙이기, MCP 도구, 미리보기가 모두 이 함수를 쓴다 ----
export type NoticeVer = { id: string; version: string; effectiveOn: string; body?: string };
export type NoticeText = { textId: string; itemId: string; itemName: string; templateKey: string | null; effectiveOn: string; version: string; prevVersion: string | null; versions?: NoticeVer[]; wsName?: string; message: string | null; reason?: NoticeReason | null; notifyAt: string | null; unfavorable: boolean; slug: string; body?: string };
// 바뀐 조항: ver(pickCompare 가 고른 판 이름)의 본문과 새 판의 본문 비교
function changesOf(x: NoticeText, ver: string | null): NoticeChanges | null {
  const prev = ver ? x.versions?.find((v) => v.version === ver)?.body : undefined;
  const c = prev && x.body ? clauseChanges(prev, x.body) : null;
  return c && { ...c, texts: clauseTexts(prev!, x.body!) };
}
// 비교 대상 판정(실제 메일과 미리보기가 함께 쓴다). versions 는 새것이 앞이고 초안은 들어 있지 않다.
// 받는 사람이 동의한 판이 새 판보다 시행일이 앞서면 그 판, 아니면(모르거나 같은 시행일이거나 새 판 자신) 시행일이 앞선 판 중 가장 최근 판.
// 같은 시행일의 앞 판은 어느 경우에도 쓰지 않는다
export function pickCompare(x: Pick<NoticeText, "textId" | "effectiveOn" | "versions" | "prevVersion">, consentedTextId: string | null): string | null {
  if (!x.versions) return x.prevVersion;
  const ok = (v: NoticeVer) => v.id !== x.textId && v.effectiveOn < x.effectiveOn;
  const own = consentedTextId ? x.versions.find((v) => v.id === consentedTextId) : undefined;
  return (own && ok(own) ? own : x.versions.find(ok))?.version ?? null;
}
// 미리보기용: 받는 사람 가운데 가장 많은 사람이 동의한 판(동수면 더 최근 판)을 기준으로 판정한다
export function previewCompare(x: Parameters<typeof pickCompare>[0], people: { text_id?: string | null }[]): string | null {
  const n = new Map<string, number>();
  for (const q of people) if (q.text_id) n.set(q.text_id, (n.get(q.text_id) ?? 0) + 1);
  const rank = (id: string) => { const i = x.versions?.findIndex((v) => v.id === id) ?? -1; return i < 0 ? 1e9 : i; };
  const top = [...n].sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]))[0]?.[0] ?? null;
  return pickCompare(x, top);
}
export type NoticeLoad = (ws: string, textId: string) => Promise<NoticeText | null>;
const UUID = /^[0-9a-f-]{36}$/i;
export const loadNoticeText: NoticeLoad = async (ws, textId) => {
  if (!UUID.test(textId)) return null;
  const tx = must(await db().from("consent_texts").select("id,item_id,effective_on,seq,notify_at,notify_unfavorable,notice_message,notice_reason,notice_reason_text,body").eq("workspace_id", ws).eq("id", textId).maybeSingle()) as { id: string; item_id: string; effective_on: string; seq: number; notify_at: string | null; notify_unfavorable: boolean | null; notice_message: string | null; notice_reason: NoticeReason["code"] | null; notice_reason_text: string | null; body: string } | null;
  if (!tx) return null;
  const got = await getItem(ws, tx.item_id);
  const w = must(await db().from("workspaces").select("slug,name").eq("id", ws).maybeSingle()) as { slug: string; name: string } | null;
  if (!got || !w) return null;
  const i = got.versions.findIndex((v) => v.id === textId);
  // 초안은 아직 versions 에 없다: 새 판의 이름은 시행일과 순번으로, 이전 판은 가장 새 배포판
  const version = i >= 0 ? got.versions[i].version : versionName(tx.effective_on, tx.seq);
  const versions = got.versions.map((v) => ({ id: v.id, version: v.version, effectiveOn: v.effective_on, body: v.body }));
  const x = { textId, effectiveOn: tx.effective_on, versions, prevVersion: null };
  return { textId, itemId: tx.item_id, itemName: got.item.name, templateKey: got.item.template_key, effectiveOn: tx.effective_on, version, prevVersion: pickCompare(x, null), versions, message: tx.notice_message, reason: tx.notice_reason ? { code: tx.notice_reason, text: tx.notice_reason_text } : null, notifyAt: tx.notify_at, unfavorable: !!tx.notify_unfavorable, slug: w.slug, wsName: w.name, body: tx.body };
};
export type NoticeDeps = { load?: NoticeLoad; io?: QueueIo; ws?: SendWs };

// 메일 한 통의 재료. 실제 예약과 미리보기가 같은 값을 쓴다(message, reason 을 주면 저장된 값 대신 쓴다. null 은 없음)
function mailParams(x: NoticeText, site: string, o: { message?: string | null; reason?: NoticeReason | null }, compareVer: string | null = x.prevVersion) {
  const seen = new Map<string | null, NoticeChanges | null>(); // 같은 비교 판은 한 번만 비교한다
  const changesFor = (tid: string | null) => { const v = pickCompare(x, tid); if (!seen.has(v)) seen.set(v, changesOf(x, v)); return seen.get(v)!; };
  return {
    changesFor, changes: changesOf(x, compareVer),
    textId: x.textId, itemId: x.itemId, itemName: x.itemName, site, effectiveOn: x.effectiveOn, sendAt: new Date(x.notifyAt ?? Date.now()),
    compareUrl: compareVer ? compareUrl(x.slug, x.itemId, x.version, compareVer) : undefined,
    compareFor: (tid: string | null) => { const v = pickCompare(x, tid); return v ? compareUrl(x.slug, x.itemId, x.version, v) : null; },
    fullUrl: compareUrl(x.slug, x.itemId, x.version, null),
    templateKey: x.templateKey, message: o.message === undefined ? x.message : o.message,
    reason: o.reason === undefined ? x.reason : o.reason,
  };
}
export type NoticePreview = { subject: string; blocks: Block[]; from: { site: string; name: string | null; address: string | null; replyTo: string | null }; recipients: number; contact: string | null; mail: { from: string | null; replyTo: string | null; html: string; text: string } | null };
// 미리보기: 아무것도 쓰거나 보내지 않는다. 받는 사람 수는 이메일 있는 동의자 전원이다
export async function previewNotice(ws: string, textId: string, o: { message?: string | null; reason?: NoticeReason | null; effectiveOn?: string } = {}, d: NoticeDeps = {}): Promise<NoticePreview | null> {
  const io = d.io ?? realIo;
  const x = await (d.load ?? loadNoticeText)(ws, textId);
  if (!x) return null;
  const people = await io.consenters(ws, x.itemId);
  const nf = (io.from ? await io.from(ws, x.itemId) : null) as (NoticeFrom | null);
  const xe = o.effectiveOn ? { ...x, effectiveOn: o.effectiveOn } : x;
  const p = mailParams(xe, nf?.site ?? x.wsName ?? "", o, previewCompare(xe, people));
  const nf2 = nf as NoticeFrom | null;
  const wsRow = nf2 ? (d.ws ?? (await loadSendWs(ws))) : null;
  const contact = contactOf(nf) ?? null;
  const m = changeNoticeMail({ site: p.site, itemName: p.itemName, effectiveOn: p.effectiveOn, compareUrl: p.compareUrl, withdrawUrl: `${sendBaseUrl()}/u/preview`, templateKey: p.templateKey, message: p.message, reason: p.reason, fullUrl: p.fullUrl, contact: contact ?? undefined, changes: p.changes });
  return { subject: m.subject, blocks: m.blocks, from: { site: nf?.site ?? x.wsName ?? "", name: nf?.name ?? null, address: nf?.address ?? null, replyTo: nf?.replyTo ?? null }, recipients: people.length, contact, mail: nf2 && wsRow ? renderNotice(wsRow, nf2, m) : null };
}
// 예약: 판에 저장된 notify_at 과 안내문으로 동의자마다 한 통씩 쌓는다(게시나 text_notify 뒤에 부른다)
export async function scheduleNotice(ws: string, actor: SendActor, textId: string, d: NoticeDeps = {}): Promise<{ send_id: string; added: number } | null> {
  const x = await (d.load ?? loadNoticeText)(ws, textId);
  if (!x || !x.notifyAt) throw new Error("version_not_found");
  const io = d.io ?? realIo;
  const nf = io.from ? await io.from(ws, x.itemId) : null;
  return queueChangeNotice(ws, actor, mailParams(x, nf?.site ?? x.wsName ?? "", {}), io);
}
// cmd_consent 오류 메시지를 콘솔 오류 코드로(MCP 는 같은 메시지를 그대로 오류 문구로 낸다)
export const noticeError = (e: unknown): "too_close" | "notice_exists" | "too_long" | "fail" => {
  const m = String((e as Error)?.message ?? "");
  return /notify_too_close/.test(m) ? "too_close" : /notice_exists/.test(m) ? "notice_exists" : /notice_message_too_long/.test(m) ? "too_long" : "fail";
};
