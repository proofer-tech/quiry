// scripts/test-import-filter.sh 가 시드를 넣고 부른다. 콘솔 목록(contactsIndex)과 MCP search_contacts 가 가져온 고객 전부를 같게 주는지 본다.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { db, must } from "../src/lib/db";
import { contactsIndex, type ContactQuery } from "../src/lib/crm-data";
import { registerContacts } from "../src/lib/mcp/contacts";
import type { ConsoleCtx } from "../src/lib/console-auth";

const [A, B, OWNER, LIMITED, IMPA, IMPB] = [1, 2, 3, 4, 5, 6].map((n) => `f${n}000000-0000-4000-8000-00000000000${n}`);
const cid = (n: number) => createHash("md5").update(`imp-filter-${n}`).digest("hex").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
const N = 10000; // 10,002명 가운데 합친 고객과 지운 고객을 뺀 수

async function main() {
  const ctxOf = async (ws: string, account: string, owner: boolean): Promise<ConsoleCtx> => {
    const workspace = must(await db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id,deleted_at,plan").eq("id", ws).single()) as ConsoleCtx["workspace"];
    const permissions = new Set(["contact.read", "contact.pii.read"]);
    return { account: { id: account } as ConsoleCtx["account"], locale: "ko", workspace, permissions, isOwner: owner, can: (k) => permissions.has(k) };
  };
  const owner = await ctxOf(A, OWNER, true);
  const list = (f: ContactQuery, offset = 0, ctx = owner, limit = 300) => contactsIndex(ctx, f, { offset, limit });

  // 새 고객, 채운 고객, 그대로인 고객이 모두 나온다. 쪽을 넘기면 겹치지 않고 전부 나온다
  const started = Date.now();
  const first = await list({ imp: IMPA });
  const ms = Date.now() - started;
  assert.equal(first.total, N, "전체 수");
  assert.equal(first.matched, N);
  assert.equal(first.rows.length, 300);
  const all = await list({ imp: IMPA }, 0, owner, 20000);
  assert.equal(new Set(all.rows.map((r) => r.id)).size, N, "가져온 고객 전부");
  assert.ok([1, 2, 3].every((n) => all.rows.some((r) => r.id === cid(n))), "채움, 그대로, 새 고객");
  assert.ok(!all.rows.some((r) => r.id === cid(10001) || r.id === cid(10002) || r.name?.startsWith("other")), "합친, 지운, 가져오지 않은 고객은 빠진다");
  const last = await list({ imp: IMPA }, 9900);
  assert.deepEqual(last.rows.map((r) => r.id), all.rows.slice(9900).map((r) => r.id), "마지막 쪽");
  assert.equal(last.rows.length, 100);
  assert.ok(last.rows.every((r) => r.sites.length >= 1 && r.identities.length === 1), "1000줄을 넘는 연락처와 사이트도 읽는다");

  // 다른 조건과 정렬을 함께 쓴다
  const q = await list({ imp: IMPA, q: "imp 09999" });
  assert.deepEqual([q.matched, q.rows[0]?.id], [1, cid(9999)], "검색");
  const site = await list({ imp: IMPA, sites: ["f8000000-0000-4000-8000-000000000008"], sort: "name" });
  assert.equal(site.matched, 1000, "사이트 조건");
  assert.equal(site.rows[0].id, cid(9001), "이름 정렬");

  // 사이트 범위: two 만 보는 구성원
  const limited = await list({ imp: IMPA }, 0, await ctxOf(A, LIMITED, false));
  assert.equal(limited.total, 1000, "사이트 범위");

  // 다른 워크스페이스의 id, 없는 id, uuid 가 아닌 값은 0명
  for (const imp of [IMPB, "00000000-0000-4000-8000-000000000000", "nope", ""]) assert.equal((await list({ imp })).total, 0, `imp=${imp}`);
  assert.equal((await list({ imp: IMPA }, 0, await ctxOf(B, OWNER, true))).total, 0, "남의 가져오기");

  // MCP search_contacts 는 콘솔과 같은 고객을 준다
  const tools = new Map<string, (a: unknown, c: unknown) => Promise<{ content: { text: string }[] }>>();
  const shapes = new Map<string, { inputSchema: { parse: (a: unknown) => unknown } }>();
  registerContacts({ registerTool: (name: string, cfg: never, cb: never) => { shapes.set(name, cfg); tools.set(name, cb); } } as never);
  const tok = { tokenId: "t", apiTokenId: "t", apiTokenName: "t", workspaceId: A, accountId: OWNER, keys: new Set(["contact.read"]) };
  const search = async (a: object) => JSON.parse((await tools.get("search_contacts")!(shapes.get("search_contacts")!.inputSchema.parse(a), { http: { authInfo: { extra: { tok } } } })).content[0].text) as { total: number; matched: number; contacts: { id: string }[] };
  const m1 = await search({ import_id: IMPA, limit: 100 });
  assert.deepEqual([m1.total, m1.matched], [N, N]);
  assert.deepEqual(m1.contacts.map((c) => c.id), all.rows.slice(0, 100).map((r) => r.id), "MCP 첫 쪽");
  const m100 = await search({ import_id: IMPA, limit: 100, page: 100 });
  assert.deepEqual(m100.contacts.map((c) => c.id), all.rows.slice(9900).map((r) => r.id), "MCP 마지막 쪽");
  assert.equal((await search({ import_id: IMPB })).total, 0, "MCP 남의 가져오기");

  console.log(`ok: 가져온 ${N}명 목록, 첫 조회 ${ms}ms`);
}
main().catch((e) => { console.error(e); process.exit(1); });
