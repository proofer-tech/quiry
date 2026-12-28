// 가져온 발송 막기 E2E: 화면 주소, MCP, 복사와 테스트 발송, 발송 처리기, 월 한도와 크레딧과 첫 광고 확인.
// 로컬 QA DB 와 그 DB 를 보는 앱 서버가 필요하다(scripts/qa-local.sh). CONSOLE_URL 이 없으면 SKIP. 메일은 가짜 deliver 로만 보낸다.
// 실행: CONSOLE_URL=http://localhost:3031 SUPABASE_URL=... SUPABASE_SECRET_KEY=... SUPABASE_PUBLISHABLE_KEY=... NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-sends-guard.ts
import assert from "node:assert/strict";

if (!process.env.CONSOLE_URL) { console.log("SKIP test-import-sends-guard: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const k of ["CONSOLE_URL", "SUPABASE_URL"]) assert.match(process.env[k] ?? "", /^http:\/\/(localhost|127\.0\.0\.1):/, `${k} 는 로컬만`);
const APP = process.env.CONSOLE_URL!;
const lib = await import("./lib-import-e2e");
const { db, must, ins, check, mkUser, mkSpace, mcpToken, mcp, cleanup, count } = lib;
const data = await import("../src/lib/send-data");
const { rpc } = await import("../src/lib/db");
data.sesQuota.fetch = async () => ({ max: 1000, used: 0 }); // SES 를 부르지 않는다

try {
  const user = await mkUser("owner");
  const w = await mkSpace("guard", user);
  must(await db().from("workspaces").update({ settings: { services: { send: true } } }).eq("id", w.id).select("id"));
  const token = await mcpToken(w, user, ["send.read", "send.write", "send.deliver"]);
  const mails: string[] = [];
  const deliver = async (m: { to: string }) => { mails.push(m.to); return { id: `fake-${mails.length}` }; };
  const enqueue = async () => {};

  // 비교 기준이 0 이 아니게 이번 달에 실제로 보낸 발송 하나를 둔다
  await ins("sends", { workspace_id: w.id, status: "sent", subject: "진짜", scheduled_at: new Date().toISOString(), sent_at: new Date().toISOString(), recipient_count: 7 });
  const state = async () => ({
    used: await data.monthUsed(w.id, new Date()), firstAd: await data.isFirstAd(w.id), scheduled: await data.scheduledCount(w.id),
    credit: await rpc("credit_available", { p_ws: w.id }), recipients: await count("send_recipients", w.id),
  });
  const before = await state();
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const r = await rpc<{ import_id: string; sends_created: number }>("cmd_import_sends", {
    p_account: user.id, p_ws: w.id, p_file: "g.csv",
    p_rows: [{ subject: "가져온 오늘", date: today, recipients: 1200, open_rate: 44.4, click_rate: 3.5 }, { subject: "가져온 옛것", date: "2026-03-01" }],
  });
  const rows = must(await db().from("sends").select("id,subject").eq("import_id", r.import_id)) as { id: string; subject: string }[];
  const id = rows.find((x) => x.subject === "가져온 오늘")!.id;

  await check("월 한도 사용량, 크레딧, 첫 광고 확인, 예약 수, 받는 사람 줄이 그대로", async () => {
    assert.equal(r.sends_created, 2);
    assert.equal(before.used, 7);
    assert.equal(before.firstAd, true);
    assert.deepEqual(await state(), before);
  });
  await check("발송 처리기를 돌려도 메일이 나가지 않고 상태가 그대로", async () => {
    for (const x of rows) assert.equal(await data.dispatchSend(x.id, deliver, enqueue), "idle");
    assert.deepEqual(mails, []);
    assert.equal(must(await db().from("sends").select("status").eq("import_id", r.import_id)).every((x: { status: string }) => x.status === "sent"), true);
    assert.deepEqual(await state(), before);
  });
  await check("getSend, reportOf 가 가져온 발송을 구분", async () => {
    assert.equal((await data.getSend(w.id, id))!.import_id, r.import_id);
    const rep = await data.reportOf(w.id, id);
    assert.ok(rep?.imported);
    assert.equal(rep.send.imported_recipients, 1200);
  });
  await check("MCP get_send_report 는 imported 와 가져온 수치를 돌려주고 0 으로 채운 값이 없다", async () => {
    const x = await mcp(token, "get_send_report", { send_id: id });
    assert.equal(x.error, false, JSON.stringify(x.body));
    assert.deepEqual([x.body.imported, x.body.imported_recipients, x.body.imported_open_rate, x.body.imported_click_rate], [true, 1200, 44.4, 3.5]);
    for (const k of ["delivered", "opened", "clicked", "replied"]) assert.equal(k in x.body, false, k);
  });
  await check("MCP send_test, schedule_send, update_send, cancel_send 가 거절", async () => {
    const sent = await mcp(token, "send_test", { send_id: id, to: [user.email] });
    assert.deepEqual([sent.error, sent.body.error], [true, "send_imported"]);
    for (const [name, args, code] of [["schedule_send", {}, "send_not_draft"], ["update_send", { subject: "x" }, "send_not_draft"], ["cancel_send", {}, "send_not_scheduled"]] as const) {
      const x = await mcp(token, name, { send_id: id, ...args });
      assert.deepEqual([x.error, x.body.error], [true, code], name);
    }
  });
  await check("sendTest 와 복사가 서버에서 거절되고 메일이 나가지 않음", async () => {
    await assert.rejects(data.sendTest(w.id, id, [user.email], "ko", deliver), { code: "imported" });
    const n = await count("sends", w.id);
    await assert.rejects(data.createSend(w.id, { type: "operator", id: user.id }, { from: id }), { code: "imported" });
    assert.equal(await count("sends", w.id), n);
    assert.deepEqual(mails, []);
  });
  await check("/s/[id] 와 archive 를 직접 열면 목록으로 가고 제목이 새지 않음", async () => {
    for (const path of [`/console/${w.slug}/s/${id}`, `/console/${w.slug}/s/${id}/archive`]) {
      const res = await fetch(`${APP}/send${path.replace("/console", "")}`, { headers: { cookie: user.cookie }, redirect: "manual" });
      const html = await res.text();
      const to = res.headers.get("location") ?? /http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(html)?.[1] ?? /NEXT_REDIRECT;\w+;([^;]+);/.exec(html)?.[1];
      assert.equal(to, `/console/${w.slug}`, `${path} ${res.status} ${to}`);
      assert.doesNotMatch(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "", /가져온|받는 사람/);
    }
  });
} finally {
  await cleanup();
}
console.log(lib.fail ? `${lib.fail}건 실패` : "모두 통과");
process.exit(lib.fail ? 1 : 0);
