// scripts/test-contacts-page.sh 가 시드를 넣고 부른다. 콘솔과 MCP 가 쓰는 contactsPage(DB 함수)가 TS 경로 contactsIndex 와 같은 값을 주는지 본다.
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { contactsIndex, contactsPage, type ContactQuery, type ContactRow } from "../src/lib/crm-data";
import type { ConsoleCtx } from "../src/lib/console-auth";
import type { Locale } from "../src/lib/i18n";

const id = (p: string) => `${p}000000-0000-4000-8000-0000000000${p}`;
const [W, OWNER, LIMITED, ASSIGNED, NOCONV, S1, S2] = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"].map(id);
const [T1, T2, FT, FN, FD, FS, FL, ITEM, ITEM2] = ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9"].map(id);
const IMP = id("ec");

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

  for (const [name, ctx] of Object.entries(who)) {
    // 소유자가 아닌 계정과 영어는 대표 조건만 본다
    const list = name === "소유자" ? queries : queries.filter((q, i) => i % 3 === 0 || q.sort === "name" || !!q.q || !!q.sites);
    for (const f of list) {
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
    }
  }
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
  console.log(`ok: contacts_page 와 TS 경로가 같다(${n}가지 조건, 고객 ${everyone}명)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
