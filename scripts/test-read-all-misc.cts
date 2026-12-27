// scripts/test-read-all-misc.sh 가 시드를 넣고 부른다. 문의함, 고객 상세, 링크 목록이 1000줄에서 잘리지 않는지 본다.
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { counts, listConversations } from "../src/lib/console-data";
import { inboxToday } from "../src/lib/inbox-today";
import { contactOverview } from "../src/lib/crm-data";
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

  // 메모 검색: 후보 500건의 메시지 6,000건을 100건씩 끊어 읽는다
  const found = await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], q: "memo-word", in: ["n"] }, limit: 1000 });
  assert.equal(found.length, 500, "메모 검색");

  const long = must(await db().from("contacts").select("id").eq("workspace_id", WS).eq("name", "long").single()) as { id: string };
  const overview = await contactOverview(ctx, long.id, () => null);
  assert.equal(overview.cards[0].messages, 1100, "고객 상세의 메시지 수");

  const links = await listLinks(WS, { period: "all" });
  assert.equal(links.length, 1100, "링크 목록");
  assert.ok(links.every((l) => l.clicks === 1), "링크마다 클릭 수");
  console.log("ok test-read-all-misc");
}
main().catch((e) => { console.error(e); process.exit(1); });
