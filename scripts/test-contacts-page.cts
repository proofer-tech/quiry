// scripts/test-contacts-page.sh 가 시드를 넣고 부른다. 콘솔과 MCP 가 쓰는 contactsPage(DB 함수)가 TS 경로 contactsIndex 와 같은 값을 주는지 본다.
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { contactsIndex, contactsPage, type ContactQuery, type ContactRow } from "../src/lib/crm-data";
import type { ConsoleCtx } from "../src/lib/console-auth";
import type { Locale } from "../src/lib/i18n";
import { condIds, condOptions, condQuery, pickAllIds, pickPage, PICK_PER, type AudCond, type PickArg } from "../src/lib/send-audience";

const id = (p: string) => `${p}000000-0000-4000-8000-0000000000${p}`;
const [W, OWNER, LIMITED, ASSIGNED, NOCONV, S1, S2] = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"].map(id);
const [T1, T2, FT, FN, FD, FS, FL, ITEM, ITEM2] = ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9"].map(id);
const IMP = id("ec");

// 비교는 읽기만 하고 서로 독립이라 네 개씩 동시에 돌린다(차례로 돌면 몇 분이 걸린다). 하나라도 실패하면 바로 실패한다
async function each<T>(jobs: T[], run: (job: T) => Promise<void>) {
  const left = jobs.values();
  await Promise.all(Array.from({ length: 4 }, async () => { for (const job of left) await run(job); }));
}

async function main() {
  const workspace = must(await db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id,deleted_at,plan").eq("id", W).single()) as ConsoleCtx["workspace"];
  // 함수마다 권한 범위를 ctx 별로 기억하므로 ctx 를 계정마다 하나씩 만든다
  const ctxOf = (account: string, keys: string[], o: { owner?: boolean; locale?: Locale; send?: boolean } = {}): ConsoleCtx => {
    const permissions = new Set(keys);
    return { account: { id: account } as ConsoleCtx["account"], locale: o.locale ?? "ko", workspace: o.send === false ? { ...workspace, settings: {} } : workspace, permissions, isOwner: !!o.owner, can: (k) => permissions.has(k) };
  };
  const ALL = ["contact.read", "contact.pii.read", "conversation.read.all"];
  const who: Record<string, ConsoleCtx> = {
    "소유자": ctxOf(OWNER, ALL, { owner: true }),
    "소유자(영어)": ctxOf(OWNER, ALL, { owner: true, locale: "en" }),
    "연락처 열람 없음": ctxOf(OWNER, ["contact.read", "conversation.read.all"], { owner: true }),
    "사이트 two 만": ctxOf(LIMITED, ALL),
    "담당 문의만(연락처 열람 없음)": ctxOf(ASSIGNED, ["contact.read", "conversation.read.assigned"]),
    "문의 권한 없음": ctxOf(NOCONV, ["contact.read"]),
    "센드 끔": ctxOf(OWNER, ALL, { owner: true, send: false }),
  };

  const c = (item: string, o: Partial<NonNullable<ContactQuery["consent"]>> = {}) => ({ consent: { item, channels: [], statuses: [], ...o } });
  const queries: ContactQuery[] = [
    {},
    ...["all", "open", "waiting", "new", "verified", "dup", "nope"].map((view) => ({ view })),
    ...["seen", "conv", "first", "name"].flatMap((sort) => [{ sort }, { sort, drafts: true }]),
    ...["open", "waiting", "snoozed", "closed", "none"].map((s) => ({ status: [s] })), { status: ["snoozed", "none"] },
    { sites: [S1] }, { sites: [S2] }, { sites: [S1, S2] }, { sites: ["nope"] },
    { who: [OWNER] }, { who: [ASSIGNED, LIMITED] }, { who: ["nope"] },
    { seen: "today" }, { seen: "7d" }, { seen: "30d" }, { seen: "nope" },
    { contact: ["email"] }, { contact: ["phone"] }, { contact: ["verified"] }, { contact: ["email", "phone"] }, { contact: ["nope"] },
    { src: ["widget"] }, { src: ["channeltalk"] }, { src: ["import"] }, { src: ["widget", "import"] },
    { first: "7d" }, { first: "30d" }, { first: "90d" },
    { sendMail: ["off"] }, { sendMail: ["bounced"] }, { sendMail: ["on"] }, { sendMail: ["off", "bounced"] },
    { tags: [T1] }, { tags: [T1, T2] }, { tags: [T1, T2], tagAll: true }, { tags: ["nope"] }, { tags: [T1, "nope"], tagAll: true },
    { fields: { [FT]: "loop" } }, { fields: { [FT]: "강남" } }, { fields: { [FL]: "example.com/1" } },
    { fields: { [FS]: "A" } }, { fields: { [FN]: "10..20" } }, { fields: { [FN]: "..0" } }, { fields: { [FN]: "25.." } }, { fields: { [FN]: "7" } }, { fields: { [FN]: "x..y" } },
    { fields: { [FD]: "2026-03-01..2026-06-30" } }, { fields: { [FD]: "..2026-02-01" } }, { fields: { [FS]: "B", [FN]: "0..30" } },
    c(ITEM), c(ITEM2), ...(["granted", "none", "withdrawn", "reconfirm"] as const).map((s) => c(ITEM2, { statuses: [s] })), c(ITEM, { statuses: ["granted"] }),
    c(ITEM2, { channels: ["mail"] }), c(ITEM2, { channels: ["sms"] }), c(ITEM, { channels: ["mail"] }), c(ITEM2, { site: S2 }), c(ITEM2, { version: "20260101-1" }), c(ITEM2, { version: "20260601-1", statuses: ["granted"] }), c(ITEM2, { version: "none", statuses: ["granted"] }),
    c("00000000-0000-4000-8000-000000000000", { statuses: ["none"] }),
    { imp: IMP }, { imp: "nope" }, { imp: "00000000-0000-4000-8000-000000000000" },
    ...["alice", "ALICE ", "김", "하늘%", "user1", "example.com", "010-", "0108", "415", "m-00", "환불", "refund", "(100%)", "a_b", "a*b", "%", "없는검색어"].map((q) => ({ q })),
    { q: "김", drafts: true, sort: "name" }, { q: "환불", status: ["open"], sort: "conv" },
    { status: ["open"], sites: [S1], tags: [T1], sort: "name", drafts: true }, { view: "new", contact: ["email"], src: ["widget"], first: "90d" }, { ...c(ITEM2, { statuses: ["reconfirm"] }), sites: [S1], sendMail: ["on"] },
  ];

  // MCP 와 콘솔은 assignees 를 순서 없이 쓴다. 나머지는 순서까지 같아야 한다
  const norm = (rows: ContactRow[]) => rows.map((r) => ({ ...r, assignees: [...r.assignees].sort(), sites: [...r.sites].sort() }));
  const granted = Object.fromEntries(await Promise.all([ITEM, ITEM2].map(async (i) => [i, (await db().from("consents").select("item_id", { count: "exact", head: true }).eq("workspace_id", W).eq("item_id", i).eq("status", "granted")).count])));
  let n = 0;
  const seen = new Set<string>();

  await each(Object.entries(who).flatMap(([name, ctx]) => {
    // 소유자가 아닌 계정과 영어는 대표 조건만 본다
    const list = name === "소유자" ? queries : queries.filter((q, i) => i % 3 === 0 || q.sort === "name" || !!q.q || !!q.sites);
    return list.map((f) => ({ name, ctx, f }));
  }), async ({ name, ctx, f }) => {
    const label = `${name} ${JSON.stringify(f)}`;
    const old = await contactsIndex(ctx, f, { limit: 1000 });
    const now = await contactsPage(ctx, f, { limit: 1000 });
    assert.deepEqual(now.rows.map((r) => r.label), old.rows.map((r) => r.label), `순서 ${label}`);
    assert.deepEqual(norm(now.rows), norm(old.rows), `행 ${label}`);
    assert.deepEqual([now.total, now.matched, now.draftCount], [old.total, old.matched, old.draftCount], `건수 ${label}`);
    assert.deepEqual(now.viewCounts, old.viewCounts, `빠른 보기 ${label}`);
    assert.deepEqual(now.consentCounts, old.consentCounts, `동의 상태 건수 ${label}`);
    assert.deepEqual(now.columns, old.columns);
    const expect = (group: keyof typeof now.facets, keys: string[], test: (r: ContactRow, k: string) => boolean) => {
      for (const k of keys) assert.equal(now.facets[group][k] ?? 0, old.facet(group, (r) => test(r, k)), `묶음 ${group}.${k} ${label}`);
    };
    expect("sites", [S1, S2], (r, k) => r.sites.includes(k));
    expect("tags", [T1, T2], (r, k) => r.tags.some((t) => t.id === k));
    expect("who", [OWNER, ASSIGNED, LIMITED, NOCONV], (r, k) => r.assignees.includes(k));
    expect("status", ["open", "waiting", "snoozed", "closed", "none"], (r, k) => k === "open" ? r.open > 0 : k === "waiting" ? !!r.waitingSince : k === "snoozed" ? r.snoozed > 0 : k === "closed" ? r.total > 0 && r.open + r.snoozed === 0 : r.total === 0);
    expect("contact", ["email", "phone", "verified"], (r, k) => k === "email" ? r.identities.some((i) => i.kind === "email") : k === "phone" ? r.identities.some((i) => i.kind !== "email") : r.identities.some((i) => !!i.verified_at));
    expect("sendMail", ["off", "bounced"], (r, k) => (old.mailState.get(r.id) ?? "on") === k);
    expect("src", ["widget", "channeltalk", "import"], (r, k) => (r.source === "channeltalk" || r.source === "import" ? r.source : "widget") === k);
    if (ctx.workspace.settings.services) assert.deepEqual(now.consentGranted, granted, "동의 항목 건수");
    for (const r of now.rows) { if (r.locked) seen.add("locked"); if (r.draft) seen.add("draft"); if (r.identities.some((i) => i.display.includes("*"))) seen.add("masked"); }
    n++;
  });
  // 시드가 비교 대상을 실제로 담았는지
  assert.deepEqual([...seen].sort(), ["draft", "locked", "masked"], "잠긴 고객, 임시 고객, 가린 연락처");
  const count = async (ctx: ConsoleCtx, f: ContactQuery = {}) => (await contactsPage(ctx, f, { limit: 0 })).matched;
  const everyone = await count(who["소유자"]);
  for (const k of ["사이트 two 만"]) assert.ok((await count(who[k])) < everyone && (await count(who[k])) > 0, k);
  assert.ok((await count(who["담당 문의만(연락처 열람 없음)"], { status: ["open"] })) < (await count(who["소유자"], { status: ["open"] })), "담당 문의만");
  assert.equal(await count(who["문의 권한 없음"], { status: ["none"] }), await count(who["소유자"], { status: ["none", "open", "snoozed", "closed"] }), "문의 권한 없음: 잠기지 않은 모두가 문의 없음");
  assert.ok((await count(who["소유자"], { view: "dup" })) > 1, "같은 고객 후보");

  // 쪽 넘기기
  for (const sort of ["seen", "name"]) {
    const all = (await contactsPage(who["소유자"], { sort }, { limit: 1000 })).rows.map((r) => r.id);
    const paged: string[] = [];
    for (let o = 0; o < all.length; o += 37) paged.push(...(await contactsPage(who["소유자"], { sort }, { offset: o, limit: 37 })).rows.map((r) => r.id));
    assert.deepEqual(paged, all, `쪽 넘기기 ${sort}`);
  }
  // 발송 대상(send_pick)도 TS 기준과 같은 값을 준다
  const conds: AudCond[] = [{}, { tag: [T1] }, { site: [S2] }, { mail: ["on"] }, { mail: ["off", "bounced"] }, { contact: ["email", "phone"] }, { seen: "7d" }, { src: ["import"] }, { field: { [FS]: "A" } }, { tag: ["00000000-0000-4000-8000-000000000000"] }];
  let m = 0;
  const picks = await Promise.all(Object.entries(who).map(async ([name, ctx]) => {
    const everyIds = (await contactsIndex(ctx, { drafts: true }, { limit: 1000 })).rows.map((r) => r.id);
    // 조건 안팎, 임시, 잠긴 고객, 없는 id 가 섞이게 고른다
    const pick = [...everyIds.filter((_, i) => i % 4 === 1), "00000000-0000-4000-8000-000000000000"].reverse();
    return (name === "소유자" ? conds : conds.filter((_, i) => i % 3 === 0)).map((cond, i) => ({ name, ctx, pick, cond, i }));
  }));
  await each(picks.flat(), async ({ name, ctx, pick, cond, i }) => {
    const idx = await contactsIndex(ctx, condQuery(cond), { limit: 1000 });
    const inRows = idx.rows.filter((r) => !r.locked);
    const uni = (await contactsIndex(ctx, {}, { limit: 1000 })).rows.filter((r) => !r.locked);
    assert.deepEqual(await condIds(ctx, cond), inRows.map((r) => r.id), `condIds ${name} ${JSON.stringify(cond)}`);
    const state = (r: ContactRow) => !r.identities.some((x) => x.kind === "email") ? "noemail" : idx.mailState.get(r.id) === "off" ? "off" : idx.mailState.get(r.id) === "bounced" ? "bounced" : "ok";
    for (const view of ["all", "in", "out"] as const) for (const q of i % 2 ? [""] : ["", "김", " USER1", "example.com", "010-", "**", "없는검색어"]) for (const picks of q || view !== "all" ? [pick] : [pick, [], inRows.slice(3, 9).map((r) => r.id)]) {
      const arg: PickArg = { cond, pick: picks }, set = new Set(picks), inSet = new Set(inRows.map((r) => r.id));
      const label = `${name} ${JSON.stringify(cond)} ${view} ${q} ${picks.length}`;
      const gets = (r: ContactRow) => state(r) === "ok" && set.has(r.id);
      const byId = new Map([...uni, ...inRows].map((r) => [r.id, r]));
      const base = [...inRows, ...picks.filter((x) => !inSet.has(x)).flatMap((x) => byId.get(x) ?? [])];
      const needle = q.trim().toLowerCase();
      const found = needle ? uni.filter((r) => `${r.label} ${r.identities.map((x) => `${x.value} ${x.display}`).join(" ")}`.toLowerCase().includes(needle)) : base;
      const list = found.filter((r) => (view === "in" ? gets(r) : view === "out" ? !gets(r) : true));
      const on = base.filter(gets).length, pages = Math.max(1, Math.ceil(list.length / PICK_PER));
      assert.deepEqual(await pickAllIds(ctx, arg, { view, q }), list.filter((r) => state(r) === "ok").map((r) => r.id), `pickAllIds ${label}`);
      for (const page of [0, 1, 999]) {
        const at = Math.min(page, pages - 1);
        const got = await pickPage(ctx, arg, { view, q, page });
        assert.deepEqual([got.page, got.pages, got.shown, got.pickable, got.picked, got.counts, got.sum],
          [at, pages, list.length, list.filter((r) => state(r) === "ok").length, list.filter(gets).length, { all: base.length, in: on, out: base.length - on }, { cond: inRows.length, total: on }], `pickPage 건수 ${label} ${page}`);
        assert.deepEqual(got.rows.map((r) => [r.id, r.name, r.email, r.tags, r.status, r.on, r.blocked]),
          list.slice(at * PICK_PER, at * PICK_PER + PICK_PER).map((r) => [r.id, r.label, r.identities.find((x) => x.kind === "email")?.display ?? "", r.tags.map((t) => t.name), state(r) !== "ok" ? state(r) : gets(r) ? "ok" : "out", gets(r), state(r) !== "ok"]), `pickPage 행 ${label} ${page}`);
      }
      m++;
    }
    const opts = await condOptions(ctx, cond);
    assert.equal(opts.matched, idx.matched);
    const n = (group: string, test: (r: ContactRow) => boolean) => idx.facet(group, test);
    const within = (r: ContactRow, d: number) => !!r.last_seen_at && Date.now() - Date.parse(r.last_seen_at) < d * 86_400_000;
    const g = opts.groups, at = `condOptions ${name} ${JSON.stringify(cond)}`;
    assert.deepEqual(g.site.map((x) => x.n), g.site.map((x) => n("sites", (r) => r.sites.includes(x.v))), at);
    assert.deepEqual(g.tag.map((x) => x.n), g.tag.map((x) => n("tags", (r) => r.tags.some((t) => t.id === x.v))), at);
    assert.deepEqual(g.contact.map((x) => x.n), [n("contact", (r) => r.identities.some((x) => x.kind === "email")), n("contact", (r) => r.identities.some((x) => x.kind !== "email"))], at);
    assert.deepEqual(g.mail.map((x) => x.n), g.mail.map((x) => n("sendMail", (r) => (idx.mailState.get(r.id) ?? "on") === x.v)), at);
    assert.deepEqual(g.seen.map((x) => x.n), [1, 7, 30].map((d) => n("seen", (r) => within(r, d))), at);
    assert.deepEqual(g.src.map((x) => x.n), g.src.map((x) => n("src", (r) => (r.source === "channeltalk" || r.source === "import" ? r.source : "widget") === x.v)), at);
    const vals = must(await db().from("contact_field_values").select("value").eq("workspace_id", W).eq("field_id", FS)) as { value: string }[];
    assert.deepEqual(g.field.map((x) => [x.v, x.n]), ["A", "B"].map((o) => [`${FS}=${o}`, vals.filter((v) => v.value === o).length]), at);
  });
  console.log(`ok: send_pick 과 TS 기준이 같다(${m}가지 조건)`);

  console.log(`ok: contacts_page 와 TS 경로가 같다(${n}가지 조건, 고객 ${everyone}명)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
