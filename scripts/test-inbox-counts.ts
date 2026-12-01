// 받은 문의 왼쪽 숫자 시험: 보기 숫자는 고른 사이트를, 사이트 숫자는 고른 보기를 따른다. 로컬 QA DB 가 필요하다.
// 실행: SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<로컬 키> npx -y tsx --conditions=react-server scripts/test-inbox-counts.ts
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { counts } from "../src/lib/console-data";

assert.match(process.env.SUPABASE_URL ?? "", /127\.0\.0\.1|localhost/, "로컬 QA DB 에서만 돈다");
const acc = (must(await db().from("accounts").select("id").limit(1).single()) as { id: string }).id;
const slug = `qa-count-${Date.now().toString(36)}`;
const ws = must(await db().from("workspaces").insert({ slug, name: slug, owner_account_id: acc }).select("id").single()) as { id: string };
try {
  const [a, b] = must(await db().from("widgets").insert([{ workspace_id: ws.id, key: "site-a", name: "A" }, { workspace_id: ws.id, key: "site-b", name: "B" }]).select("id,key").order("key")) as { id: string }[];
  const contact = must(await db().from("contacts").insert({ workspace_id: ws.id, name: "고객" }).select("id").single()) as { id: string };
  await db().from("conversations").insert({ workspace_id: ws.id, contact_id: contact.id, widget_id: a.id, status: "open", assignee_account_id: acc }).throwOnError();
  const ctx = { account: { id: acc }, workspace: { id: ws.id }, isOwner: true, permissions: new Set<string>(), can: () => true } as never;
  const pick = (c: Awaited<ReturnType<typeof counts>>) => ({ mine: c.mine, all: c.all, unassigned: c.unassigned, unread: c.unread });

  // 사이트 A 1건(내 담당), B 0건
  assert.deepEqual(pick(await counts(ctx, { widget: null, filter: "all" })), { mine: 1, all: 1, unassigned: 0, unread: 0 }, "전체 사이트");
  assert.deepEqual(pick(await counts(ctx, { widget: b.id, filter: "all" })), { mine: 0, all: 0, unassigned: 0, unread: 0 }, "사이트 B 는 숫자 없음");
  assert.deepEqual(pick(await counts(ctx, { widget: a.id, filter: "all" })), { mine: 1, all: 1, unassigned: 0, unread: 0 }, "사이트 A 는 1");
  assert.deepEqual((await counts(ctx, { widget: null, filter: "mine" })).byWidget, { [a.id]: 1 }, "내 담당 보기의 사이트 숫자");

  // B 에 담당자 없는 문의 1건을 더하면 사이트 숫자는 보기를 따른다
  await db().from("conversations").insert({ workspace_id: ws.id, contact_id: contact.id, widget_id: b.id, status: "open" }).throwOnError();
  assert.deepEqual((await counts(ctx, { filter: "mine" })).byWidget, { [a.id]: 1 }, "내 담당: B 없음");
  assert.deepEqual((await counts(ctx, { filter: "all" })).byWidget, { [a.id]: 1, [b.id]: 1 }, "전체: A 1, B 1");
  assert.deepEqual((await counts(ctx, { filter: "unassigned" })).byWidget, { [b.id]: 1 }, "담당자 없음: B 1");
  assert.deepEqual(pick(await counts(ctx, { widget: b.id, filter: "unassigned" })), { mine: 0, all: 1, unassigned: 1, unread: 0 }, "사이트 B 보기 숫자");
  console.log("inbox-counts ok");
} finally {
  await db().from("conversations").delete().eq("workspace_id", ws.id);
  await db().from("contacts").delete().eq("workspace_id", ws.id);
  await db().from("widgets").delete().eq("workspace_id", ws.id);
  await db().from("workspaces").delete().eq("id", ws.id);
}
