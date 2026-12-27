// scripts/test-read-all-misc.sh 가 시드를 넣고 부른다. 문의함, 고객 상세, 링크 목록이 1000줄에서 잘리지 않는지,
// 문의가 수백 건인 조회가 URI too long 으로 실패하지 않는지 본다.
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { counts, inboxFacets, listConversations } from "../src/lib/console-data";
import { inboxToday } from "../src/lib/inbox-today";
import { contactOverview } from "../src/lib/crm-data";
import { loadAccount, newSheet } from "../src/lib/customer-inbox";
import { listLinks } from "../src/lib/link-data";
import { parseInbox } from "../src/lib/inbox-filter";
import type { ConsoleCtx } from "../src/lib/console-auth";

const WS = "e1000000-0000-4000-8000-000000000001", OWNER = "e3000000-0000-4000-8000-000000000003", SITE = "e7000000-0000-4000-8000-000000000007";

async function main() {
  const workspace = must(await db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id,deleted_at,plan").eq("id", WS).single()) as ConsoleCtx["workspace"];
  const ctx: ConsoleCtx = { account: { id: OWNER } as ConsoleCtx["account"], locale: "ko", workspace, permissions: new Set(["conversation.read.all"]), isOwner: true, can: () => true };

  assert.equal((await counts(ctx)).byWidget[SITE], 1100, "사이트별 진행 중 문의 수");

  const today = await inboxToday(ctx, null);
  assert.equal(today.newToday, 1100, "오늘 새 문의 수");
  assert.equal(Math.round(today.avgFirstMs! / 60000), 10, "첫 답장 평균");

  assert.equal(today.needReply, 1100, "답장 필요 수");
  assert.equal(today.needReplyUnassigned, 1100, "담당자 없는 답장 필요 수");
  const need = await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], reply: "need" }, limit: Infinity });
  assert.equal(new Set(need.map((r) => r.id)).size, 1100, "상세 조건 검색(MCP)");
  assert.equal((await inboxFacets(ctx, "all", parseInbox({}))).total, 1100, "상세 조건 숫자");

  // 고객의 내 문의: 연락처 301개, 문의 800건 가운데 최근 500건
  const session = { id: "s", accountId: "e9000000-0000-4000-8000-000000000009" };
  assert.equal((await loadAccount(session)).convs.length, 500, "내 문의");
  await newSheet(session);
  const many = must(await db().from("contacts").select("id").eq("workspace_id", WS).eq("name", "many").single()) as { id: string };
  assert.equal((await contactOverview(ctx, many.id, () => null)).cards.length > 0, true, "문의 500건인 고객 상세");

  // 메모 검색: 후보 500건의 메시지 6,000건을 100건씩 끊어 읽는다
  const found = await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], q: "memo-word", in: ["n"] }, limit: 1000 });
  assert.equal(found.length, 500, "메모 검색");
  // MCP(scanAll): 후보 500건에서 끊지 않고 끝까지 훑는다
  const all = await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], q: "memo-word", in: ["n"] }, limit: Infinity, scanAll: true });
  assert.equal(all.length, 1100, "메모 검색 전체");

  const long = must(await db().from("contacts").select("id").eq("workspace_id", WS).eq("name", "long").single()) as { id: string };
  const overview = await contactOverview(ctx, long.id, () => null);
  assert.equal(overview.cards[0].messages, 1100, "고객 상세의 메시지 수");

  // 보관된 설문 300개: id 를 주소에 싣지 않고 탭을 나눈다
  const formConv = async (status: "open" | "closed") => (await listConversations(ctx, { filter: "all", status, limit: Infinity })).filter((r) => r.form_id).length;
  assert.equal(await formConv("closed"), 1, "보관된 설문의 응답은 종료 탭");
  assert.equal(await formConv("open"), 0, "보관된 설문의 응답은 진행 중 탭에 없다");

  const links = await listLinks(WS, { period: "all" });
  assert.equal(links.length, 1100, "링크 목록");
  assert.ok(links.every((l) => l.clicks === 1), "링크마다 클릭 수");
  console.log("ok test-read-all-misc");
}
main().catch((e) => { console.error(e); process.exit(1); });
