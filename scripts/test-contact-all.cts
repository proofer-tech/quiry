// scripts/test-contact-all.sh 가 시드를 넣고 부른다. 고객 1,100명에서 목록, 조건, 발송 대상이 1,000줄에서 잘리지 않는지 본다.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { contactsIndex, contactsPage, type ContactQuery } from "../src/lib/crm-data";
import { condIds, condOptions, pickAllIds, pickPage, systemCtx, type AudCond } from "../src/lib/send-audience";

const W = "a1000000-0000-4000-8000-0000000000a1";
const [S2, TLATE, FIELD, ITEM] = ["a4", "a6", "a7", "a8"].map((x) => `${x}000000-0000-4000-8000-0000000000${x}`);
const cid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => cid(a + i));
const same = (got: string[], want: string[], msg: string) => assert.deepEqual([...got].sort(), want, msg);

async function main() {
  const ctx = await systemCtx(W);
  const list = (f: ContactQuery, offset = 0) => contactsIndex(ctx, f, { offset, limit: 300 });

  const pages = await Promise.all([0, 300, 600, 900].map((o) => list({}, o)));
  assert.deepEqual([pages[0].total, pages[0].matched, pages[3].rows.length], [1100, 1100, 200], "전체 수와 마지막 쪽");
  const rows = pages.flatMap((p) => p.rows);
  same(rows.map((r) => r.id), range(1, 1100), "쪽을 넘기면 전부 한 번씩 나온다");
  assert.ok(rows.every((r) => r.identities.length === 1 && r.tags.length === 1 && r.total === 1 && r.sites.length >= 1), "연락처, 태그, 문의, 사이트");

  const count = async (f: ContactQuery) => (await list(f)).matched;
  assert.equal(await count({ tags: [TLATE] }), 100, "태그 조건");
  assert.equal(await count({ fields: { [FIELD]: "A" } }), 1000, "필드 조건 A");
  assert.equal(await count({ fields: { [FIELD]: "B" } }), 100, "필드 조건 B");
  assert.equal(await count({ sites: [S2] }), 100, "사이트 조건");
  assert.equal(await count({ status: ["open"] }), 1100, "문의 상태 조건");
  assert.equal(await count({ consent: { item: ITEM, channels: [], statuses: ["granted"] } }), 1100, "동의 조건");
  assert.equal(await count({ sendMail: ["bounced"] }), 10, "반송 상태");
  assert.equal((await contactsPage(ctx, {}, { limit: 1 })).consentGranted[ITEM], 1100, "동의 항목의 건수");

  const ok = [...range(1, 1000), ...range(1006, 1090)];
  same(await condIds(ctx, {}), range(1, 1100), "조건 없는 condIds");
  same(await condIds(ctx, { mail: ["on"] }), ok, "받을 수 있는 고객 condIds");
  const pick = (cond: AudCond) => pickAllIds(ctx, { cond, pick: [] }, { view: "all", q: "" });
  same(await pick({}), ok, "pickAllIds");

  const page = await pickPage(ctx, { cond: {}, pick: [cid(1), cid(1100)] }, { view: "all", q: "", page: 999 });
  assert.deepEqual([page.shown, page.pickable, page.page, page.pages, page.sum.cond], [1100, 1085, 109, 110, 1100], "표의 건수와 마지막 쪽");

  const opts = await condOptions(ctx, {});
  assert.deepEqual(opts.groups.field.map((x) => x.n), [1000, 100], "조건 팝오버의 필드 값 건수");
  assert.deepEqual(opts.groups.tag.map((x) => x.n).sort((a, b) => a - b), [100, 1000], "조건 팝오버의 태그 건수");

  // 수신 거부가 1,000명을 넘어도 모두 뺀다
  execFileSync("psql", [process.env.QA_DB_URL!, "-q", "-v", "ON_ERROR_STOP=1", "-f", "scripts/test-contact-all.sql", "-v", "step=off"]);
  assert.equal(await count({ sendMail: ["off"] }), 1080, "수신 거부 1,000명 초과");
  same(await pick({}), range(1081, 1090), "수신 거부와 반송을 뺀 pickAllIds");

  console.log("ok: 고객 1100명 목록, 조건, 발송 대상");
}
main().catch((e) => { console.error(e); process.exit(1); });
