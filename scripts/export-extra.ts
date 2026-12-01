// Partner 가 요청할 때만 만들어 주는 워크스페이스 데이터(설정, 멤버와 권한 그룹, 활동 기록과 처리 기록). 고객 데이터와 첨부 원본은 콘솔 내보내기로 받는다.
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/export-extra.ts <workspace slug>
// plan 이 partner 가 아니면 거절한다. 결과는 현재 폴더의 <slug>-extra-<날짜>.json 하나다.
// 운영 DB 는 읽기만 하고, 쓰는 것은 실행 기록(events 의 workspace.extra_exported) 한 줄뿐이다.
// 비밀값 제외: API 토큰 해시, OAuth 토큰과 코드, 웹훅 서명 비밀과 헤더 값, 위젯 신원 확인 비밀, 인증 코드, 세션, 알림 구독 대상.
import { writeFileSync } from "node:fs";
import { db, must, rpc } from "../src/lib/db";

const slug = process.argv[2];
if (!slug) { console.error("usage: export-extra.ts <workspace slug>"); process.exit(2); }
const ws = must(await db().from("workspaces").select("*").eq("slug", slug).maybeSingle()) as Record<string, unknown> | null;
if (!ws) { console.error(`no workspace: ${slug}`); process.exit(1); }
if (ws.plan !== "partner") { console.error(`refused: ${slug} plan is ${ws.plan}, not partner`); process.exit(1); }
const id = String(ws.id);

type Row = Record<string, unknown>;
const all = async (table: string, order = "created_at"): Promise<Row[]> => {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const r = must(await db().from(table).select("*").eq("workspace_id", id).order(order).range(from, from + 999)) as Row[];
    out.push(...r);
    if (r.length < 1000) return out;
  }
};
const drop = (r: Row, keys: string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)));

// 웹훅: 서명 비밀은 빼고, 주소는 origin 만, 헤더와 쿼리는 이름만 남긴다(값에 인증 토큰이 들어갈 수 있다)
function safeAdapter(a: Row): Row {
  const c = (a.config ?? {}) as Row;
  if (a.kind !== "webhook") return a;
  let origin: string | null = null;
  try { origin = c.url ? new URL(String(c.url)).origin : null; } catch { origin = null; }
  const names = (v: unknown) => (Array.isArray(v) ? v.map((h) => (h as Row)?.name ?? (h as Row)?.key ?? null) : []);
  return { ...a, config: { ...drop(c, ["secret", "url", "headers", "query"]), url_origin: origin, header_names: names(c.headers), query_names: names(c.query) } };
}

const widgets = (await all("widgets")).map((w) => drop(w, ["identity_secret"]));
const widgetIds = widgets.map((w) => w.id);
const groups = await all("permission_groups");
const groupIds = groups.map((g) => g.id);
const items = groupIds.length ? must(await db().from("permission_group_items").select("*").in("group_id", groupIds)) as Row[] : [];
const groupSites = await all("permission_group_sites", "group_id");
const memberships = await all("memberships");
const memberGroups = must(await db().from("membership_groups").select("account_id,group_id").eq("workspace_id", id)) as Row[];
const accounts = memberships.length ? must(await db().from("accounts").select("id,name,email").in("id", memberships.map((m) => m.account_id))) as Row[] : [];
const groupName = new Map(groups.map((g) => [g.id, g.name]));
const members = memberships.map((m) => {
  const a = accounts.find((x) => x.id === m.account_id);
  return {
    name: a?.name ?? null, email: a?.email ?? null, status: m.status, joined_at: m.created_at,
    groups: memberGroups.filter((g) => g.account_id === m.account_id).map((g) => groupName.get(g.group_id) ?? g.group_id),
    owner: m.account_id === ws.owner_account_id,
  };
});

const out = {
  workspace: drop(ws, ["contact_limit_notified_at"]),
  exported_at: new Date().toISOString(),
  settings: {
    widgets,
    widget_page_aliases: widgetIds.length ? must(await db().from("widget_page_aliases").select("*").in("widget_id", widgetIds)) as Row[] : [],
    channel_adapters: (await all("channel_adapters")).map(safeAdapter),
    api_tokens: (await all("api_tokens")).map((t) => drop(t, ["token_hash"])),
  },
  permission_groups: groups.map((g) => ({ ...g, permissions: items.filter((i) => i.group_id === g.id).map((i) => i.permission_key), sites: groupSites.filter((s) => s.group_id === g.id).map((s) => s.widget_id) })),
  members,
  events: await all("events", "id"),
  processing_log: await all("processing_log", "id"),
};

const file = `${slug}-extra-${out.exported_at.slice(0, 10)}.json`;
writeFileSync(file, JSON.stringify(out, null, 1));
await rpc("emit_event", {
  p_ws: id, p_type: "workspace.extra_exported", p_agg_type: "workspace", p_agg_id: id, p_actor: { type: "system", id: "export-extra" },
  p_payload: { visibility: "internal", widgets: widgets.length, members: members.length, events: out.events.length, processing_log: out.processing_log.length },
});
console.log(`${file}: widgets ${widgets.length}, members ${members.length}, groups ${groups.length}, events ${out.events.length}, processing_log ${out.processing_log.length}`);
