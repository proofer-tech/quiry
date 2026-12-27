// 받은 문의 오늘 현황과 빈 이유 시험. 로컬 QA DB 가 필요하다.
// 실행: SUPABASE_URL=http://127.0.0.1:<API 포트> SUPABASE_SECRET_KEY=<로컬 키> npx -y tsx --conditions=react-server scripts/test-inbox-today.ts
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { everConversation, inboxEmptyInfo, inboxToday, siteQuiet, startState } from "../src/lib/inbox-today";

assert.match(process.env.SUPABASE_URL ?? "", /127\.0\.0\.1|localhost/, "로컬 QA DB 에서만 돈다");
const acc = (must(await db().from("accounts").select("id").limit(1).single()) as { id: string }).id;
const slug = `qa-today-${Date.now().toString(36)}`;
const ws = must(await db().from("workspaces").insert({ slug, name: slug, owner_account_id: acc, plan_override: { monthly_credits: null } }).select("id").single()) as { id: string };
try {
  // 위 plan_override 는 크레딧 무제한이다. 크레딧이 없는 새 워크스페이스는 문의가 잠겨 답장 필요에서 빠진다
  const [a, b] = must(await db().from("widgets").insert([{ workspace_id: ws.id, key: "site-a", name: "A" }, { workspace_id: ws.id, key: "site-b", name: "B" }]).select("id,key").order("key")) as { id: string }[];
  const ctx = { account: { id: acc }, locale: "ko", workspace: { id: ws.id, slug, settings: {} }, isOwner: true, permissions: new Set<string>(), can: () => true } as never;

  // 문의가 한 번도 없음
  assert.equal(await everConversation(ctx), false);
  let s = await startState(ctx);
  assert.deepEqual([s.hasSite, s.widgetSeen, s.first?.key], [true, false, "site-a"], "사이트만 있음");
  await db().from("widgets").update({ first_seen_at: new Date().toISOString() }).eq("id", a.id);
  assert.equal((await startState(ctx)).widgetSeen, true, "위젯 첫 로드 기록");

  const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();
  const contact = must(await db().from("contacts").insert({ workspace_id: ws.id, name: "고객" }).select("id").single()) as { id: string };
  const conv = async (o: Record<string, unknown>) => (must(await db().from("conversations").insert({ workspace_id: ws.id, contact_id: contact.id, ...o }).select("id").single()) as { id: string }).id;
  const msg = (c: string, who: string, at: string) => db().from("messages").insert({ workspace_id: ws.id, conversation_id: c, sender_type: who, body: "x", kind: "message", created_at: at }).throwOnError();

  // A: 답장 필요(90분째). B: 오늘 만들어 12분 만에 답하고 끝낸 문의. 어제 문의 하나(첫 응답 30분)
  const need = await conv({ widget_id: a.id, status: "open", created_at: ago(120), last_message_at: ago(90), last_message_sender: "contact", last_message_preview: "물어봐요" });
  await msg(need, "contact", ago(90));
  const done = await conv({ widget_id: b.id, status: "closed", created_at: ago(60), last_message_at: ago(40), last_message_sender: "operator", last_message_preview: "끝" });
  await msg(done, "contact", ago(60)); await msg(done, "operator", ago(48));
  await db().from("events").insert({ workspace_id: ws.id, type: "conversation.closed", aggregate_type: "conversation", aggregate_id: done, actor: { type: "operator", id: acc }, created_at: ago(40) }).throwOnError();
  const old = await conv({ widget_id: a.id, status: "closed", created_at: ago(24 * 60), last_message_at: ago(24 * 60 - 30), last_message_sender: "operator" });
  await msg(old, "contact", ago(24 * 60)); await msg(old, "operator", ago(24 * 60 - 30));

  assert.equal(await everConversation(ctx), true);
  const t = await inboxToday(ctx, null);
  // 자정 근처에 돌리면 오늘과 어제가 갈라지므로 문의 수는 합으로만 본다
  assert.equal(t.newToday + t.newYesterday, 3, "새 문의 합");
  assert.equal(t.needReply, 1); assert.equal(t.needReplyUnassigned, 1);
  assert.deepEqual(t.waiting.map((r) => [r.id, r.site]), [[need, "site-a"]], "오래 기다린 문의");
  assert.equal(t.done.length, 0, "답장 필요가 있으면 끝낸 문의는 안 준다");
  assert.ok(t.avgFirstMs === null || Math.abs(t.avgFirstMs - 12 * 60000) < 1000 || Math.abs(t.avgFirstMs - 21 * 60000) < 1000, `평균 첫 응답 ${t.avgFirstMs}`);

  // 사이트 B 범위: 답장 필요 없음 -> 오늘 끝낸 문의 + 끝낸 멤버
  const tb = await inboxToday(ctx, b.id);
  assert.equal(tb.needReply, 0); assert.equal(tb.siteName, "B");
  assert.deepEqual(tb.done.map((r) => [r.id, r.site, r.by !== undefined]), [[done, "site-b", true]], "오늘 끝낸 문의");

  // 빈 이유 숫자(사이트 B): 진행 중 0, 보류 0 / 전체: 진행 중 1, 담당자 없음 1
  assert.deepEqual(await inboxEmptyInfo(ctx, b.id), { open: 0, mine: 0, unassigned: 0, snoozed: 0, ever: true });
  assert.deepEqual(await inboxEmptyInfo(ctx, null), { open: 1, mine: 0, unassigned: 1, snoozed: 0, ever: true });
  // 사이트 점검 상태: A 는 문의가 있고 B 도 있다. 문의 없는 사이트 C 를 만들어 본다
  const c = must(await db().from("widgets").insert({ workspace_id: ws.id, key: "site-c", name: "C", overrides: ["faq"], first_seen_at: "2026-12-01T06:20:00Z" }).select("id").single()) as { id: string };
  const qc = await siteQuiet(ctx, c.id);
  assert.deepEqual([qc.never, qc.key, qc.widgetSeenAt, qc.introInherited, qc.themeInherited], [true, "site-c", "2026-12-01T06:20:00+00:00", false, true], "문의 없는 사이트");
  assert.equal((await siteQuiet(ctx, a.id)).never, false);
  console.log("ok");
} finally {
  await db().from("workspaces").delete().eq("id", ws.id);
}
