import "server-only";
import { db, must } from "./db";
import type { ConsoleCtx } from "./console-auth";
import { convScope, counts, identitiesOf, labelOf, listConversations, membersOf, widgetsOf } from "./console-data";
import { groupFormConversations } from "./form-group";
import { parseInbox } from "./inbox-filter";

// 받은 문의 빈 상태에 쓰는 조회: 오늘 현황(콘솔 오른쪽 칸, MCP get_inbox_summary)과 목록이 비어 있는 이유.
// 문의 범위는 convScope(권한과 사이트), 날짜 경계는 워크스페이스 시간대다.

const INTL = { ko: "ko-KR", en: "en-US" } as const;

// 시간대 tz 에서 ms 시각의 UTC 대비 오프셋(ms)
function tzOffset(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
// tz 의 오늘 0시(UTC ms)와 그 앞뒤 하루. 서머타임 날은 하루가 23, 25시간이라 오프셋을 경계에서 다시 잰다
function dayStarts(tz: string, now: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(now)).map((x) => [x.type, Number(x.value)]));
  const at = (dd: number) => { const u = Date.UTC(p.year, p.month - 1, p.day + dd); return u - tzOffset(u - tzOffset(u, tz), tz); };
  return { yesterday: at(-1), today: at(0), tomorrow: at(1) };
}
export function workspaceTz(ctx: ConsoleCtx) {
  const tz = (ctx.workspace.settings?.businessHours as { tz?: unknown } | undefined)?.tz;
  try { if (typeof tz === "string") { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } } catch { /* 잘못된 값은 기본값 */ }
  return "Asia/Seoul";
}

export type TodayRow = { id: string; label: string; site: string | null; preview: string | null; at: string; by: string | null; avatar: { avatar_animal: string | null; avatar_color: string | null } };
export type TodayGroupRow = { kind: "group"; form_id: string; title: string; count: number; at: string; avatars: { avatar_animal: string | null; avatar_color: string | null }[] };
export type Today = {
  date: string; tz: string; siteName: string | null;
  newToday: number; newYesterday: number; needReply: number; needReplyUnassigned: number;
  avgFirstMs: number | null; avgFirstYesterdayMs: number | null;
  waiting: TodayRow[]; waitingGrouped: (TodayRow | TodayGroupRow)[]; done: TodayRow[];
};

// 문의마다 고객 첫 메시지에서 멤버 첫 답장까지 걸린 시간의 평균(ms). 답장이 없는 문의는 빼고 센다
// ponytail: 오늘과 어제 만든 문의의 메시지를 100건씩 끊어 읽는다. 하루 수천 건이 되면 conversations 에 first_reply_at 열을 둔다
async function avgFirst(ids: string[]) {
  const gaps: number[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const ms = must(await db().from("messages").select("conversation_id,sender_type,created_at").in("conversation_id", ids.slice(i, i + 100)).eq("kind", "message").in("sender_type", ["contact", "operator"]).order("created_at").limit(20000)) as { conversation_id: string; sender_type: string; created_at: string }[];
    const seen = new Map<string, string>(), got = new Set<string>();
    for (const m of ms) {
      if (got.has(m.conversation_id)) continue;
      if (m.sender_type === "contact") { if (!seen.has(m.conversation_id)) seen.set(m.conversation_id, m.created_at); }
      else if (seen.has(m.conversation_id)) { gaps.push(Date.parse(m.created_at) - Date.parse(seen.get(m.conversation_id)!)); got.add(m.conversation_id); }
    }
  }
  return gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
}

export async function inboxToday(ctx: ConsoleCtx, site: string | null, now = Date.now()): Promise<Today> {
  const tz = workspaceTz(ctx), d = dayStarts(tz, now), scope = await convScope(ctx);
  const [widgets, members] = await Promise.all([widgetsOf(ctx), membersOf(ctx)]);
  const siteRow = site ? widgets.find((w) => w.id === site) ?? null : null;
  const base = () => { const q = scope.apply(db().from("conversations").select("id,created_at", { count: "exact" })).eq("workspace_id", ctx.workspace.id); return siteRow ? q.eq("widget_id", siteRow.id) : q; };
  const iso = (ms: number) => new Date(ms).toISOString();
  const [tod, yes, need] = await Promise.all([
    base().gte("created_at", iso(d.today)).lt("created_at", iso(d.tomorrow)).limit(5000),
    base().gte("created_at", iso(d.yesterday)).lt("created_at", iso(d.today)).limit(5000),
    listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], reply: "need", sites: siteRow ? [siteRow.id] : [] }, limit: 1000 }),
  ]);
  const idsOf = (r: { data: unknown }) => (must(r as never) as { id: string }[]).map((x) => x.id);
  const needSorted = need.filter((r) => !r.locked).sort((a, b) => Date.parse(a.last_message_at) - Date.parse(b.last_message_at));
  const nameOf = (id: string | null) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? null; };
  const waiting: TodayRow[] = needSorted.slice(0, 3).map((r) => ({ id: r.id, label: r.contact_label, site: r.widget_key, preview: r.last_message_preview, at: r.last_message_at, by: null, avatar: r.contact_avatar }));
  // 오래 기다린 문의도 받은 문의 목록과 같은 규칙으로 설문 응답을 묶는다(묶음은 가장 최근 응답 시각 자리). 진행 중 탭 조건이라 보관된 설문의 응답은 없다.
  const waitingGrouped: (TodayRow | TodayGroupRow)[] = (await groupFormConversations(ctx, needSorted))
    .sort((a, b) => Date.parse(a.kind === "group" ? a.latest_at : a.row.last_message_at) - Date.parse(b.kind === "group" ? b.latest_at : b.row.last_message_at)).slice(0, 3)
    .map((it) => it.kind === "group"
      ? { kind: "group" as const, form_id: it.form_id, title: it.form_title, count: it.count, at: it.latest_at, avatars: it.customers.map((c) => ({ avatar_animal: c.avatar_animal, avatar_color: c.avatar_color })) }
      : { id: it.row.id, label: it.row.contact_label, site: it.row.widget_key, preview: it.row.last_message_preview, at: it.row.last_message_at, by: null, avatar: it.row.contact_avatar });

  // 오늘 끝낸 문의: 오늘 종료 이벤트가 있고 지금도 종료인 문의(범위 안), 끝낸 멤버는 이벤트의 행위자
  let done: TodayRow[] = [];
  if (!needSorted.length) {
    const ev = must(await db().from("events").select("aggregate_id,actor,created_at").eq("workspace_id", ctx.workspace.id).eq("type", "conversation.closed").gte("created_at", iso(d.today)).lt("created_at", iso(d.tomorrow)).order("created_at", { ascending: false }).limit(100)) as { aggregate_id: string; actor: { type?: string; id?: string } | null; created_at: string }[];
    if (ev.length) {
      let q = scope.apply(db().from("conversations").select("id,contact_id,last_message_preview,contacts!inner(name,avatar_animal,avatar_color,locked_at),widgets(key)")).eq("workspace_id", ctx.workspace.id).eq("status", "closed").in("id", [...new Set(ev.map((e) => e.aggregate_id))]);
      if (siteRow) q = q.eq("widget_id", siteRow.id);
      const rows = new Map((must(await q) as unknown as { id: string; contact_id: string; last_message_preview: string | null; contacts: { name: string | null; avatar_animal: string | null; avatar_color: string | null; locked_at: string | null }; widgets: { key: string } | null }[]).filter((r) => !r.contacts.locked_at).map((r) => [r.id, r]));
      const seen = new Set<string>(), picked = ev.filter((e) => rows.has(e.aggregate_id) && !seen.has(e.aggregate_id) && seen.add(e.aggregate_id)).slice(0, 3);
      const ids = await identitiesOf(ctx, picked.map((e) => rows.get(e.aggregate_id)!.contact_id));
      done = picked.map((e) => { const r = rows.get(e.aggregate_id)!; return { id: r.id, label: labelOf(r.contacts.name, ids.get(r.contact_id), ctx.locale), site: r.widgets?.key ?? null, preview: r.last_message_preview, at: e.created_at, by: e.actor?.type === "operator" ? nameOf(e.actor.id ?? null) : null, avatar: { avatar_animal: r.contacts.avatar_animal, avatar_color: r.contacts.avatar_color } }; });
    }
  }
  const started = needSorted.filter((r) => !r.form_id || r.started_at); // 시작 안 된 설문 응답은 진행 중 숫자에서 뺀다(console-data counts 와 같다)
  const [avgT, avgY] = await Promise.all([avgFirst(idsOf(tod)), avgFirst(idsOf(yes))]);
  const date = new Intl.DateTimeFormat(INTL[ctx.locale], { timeZone: tz, month: "long", day: "numeric", weekday: "long" }).format(new Date(now));
  return { date, tz, siteName: siteRow?.name ?? null, newToday: tod.count ?? 0, newYesterday: yes.count ?? 0, needReply: started.length, needReplyUnassigned: started.filter((r) => !r.assignee_account_id).length, avgFirstMs: avgT, avgFirstYesterdayMs: avgY, waiting, waitingGrouped, done };
}

// 목록이 비어 있을 때 이유를 가르는 숫자(고른 사이트 범위): 진행 중 전체, 담당자 없음, 보류, 이 범위에 문의가 한 번이라도 있었는지(워크스페이스 전체)
export async function everConversation(ctx: ConsoleCtx) {
  const scope = await convScope(ctx);
  return ((await scope.apply(db().from("conversations").select("id", { count: "exact", head: true })).eq("workspace_id", ctx.workspace.id)).count ?? 0) > 0;
}

export async function inboxEmptyInfo(ctx: ConsoleCtx, site: string | null) {
  const scope = await convScope(ctx);
  const [c, snoozed, ever] = await Promise.all([
    counts(ctx, { widget: site }),
    (() => { const q = scope.apply(db().from("conversations").select("id", { count: "exact", head: true })).eq("workspace_id", ctx.workspace.id).eq("status", "snoozed"); return site ? q.eq("widget_id", site) : q; })(),
    everConversation(ctx),
  ]);
  return { open: c.all, mine: c.mine, unassigned: c.unassigned, snoozed: snoozed.count ?? 0, ever };
}

// 시작하기 단계: 실제 상태로 판단한다(이 기기 알림 구독은 브라우저만 알아서 화면에서 채운다)
export async function startState(ctx: ConsoleCtx) {
  const widgets = await widgetsOf(ctx);
  const seen = widgets.length ? (must(await db().from("widgets").select("id").eq("workspace_id", ctx.workspace.id).in("id", widgets.map((w) => w.id)).not("first_seen_at", "is", null).limit(1)) as { id: string }[]).length > 0 : false;
  return { first: widgets[0] ?? null, hasSite: widgets.length > 0, widgetSeen: seen };
}

// 고른 사이트의 점검 상태: 그 사이트에 문의가 한 번이라도 있었는지(권한 범위 안, 모든 상태)와 설치-설정 단계.
// 소개 카드와 자주 묻는 질문은 둘 다 워크스페이스 값을 따를 때만 inherited, 위젯 디자인은 색과 런처 둘 다 따를 때만 inherited 다
export async function siteQuiet(ctx: ConsoleCtx, siteId: string) {
  const scope = await convScope(ctx);
  const [n, w] = await Promise.all([
    scope.apply(db().from("conversations").select("id", { count: "exact", head: true })).eq("workspace_id", ctx.workspace.id).eq("widget_id", siteId),
    db().from("widgets").select("key,name,first_seen_at,overrides").eq("workspace_id", ctx.workspace.id).eq("id", siteId).maybeSingle(),
  ]);
  const row = must(w) as { key: string; name: string; first_seen_at: string | null; overrides: string[] | null } | null;
  const own = new Set(row?.overrides ?? []);
  return {
    never: (n.count ?? 0) === 0, key: row?.key ?? null, name: row?.name ?? null, widgetSeenAt: row?.first_seen_at ?? null,
    introInherited: !own.has("intro") && !own.has("faq"), themeInherited: !own.has("color") && !own.has("launcher"),
  };
}
