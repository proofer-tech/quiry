// 지난 발송 가져오기의 콘솔 API 와 MCP 를 실제 앱 서버와 로컬 QA DB 로 시험한다: 템플릿, 미리 보기와 dry_run 의 수가 같은지, 반영,
// 건너뛰는 줄 파일, 최근 가져오기, 되돌리기, 권한, 잠긴 워크스페이스, Free. 만든 워크스페이스와 계정은 끝에 지운다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. npx -y tsx --conditions=react-server scripts/test-import-sends-console.ts
// CONSOLE_URL 이 없으면 SKIP. 운영에는 절대 돌리지 않는다(주소가 로컬이 아니면 중단).
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-sends-console: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const lib = await import("./lib-import-e2e");
const { db, must, check, mkUser, mkSpace, join, call, csv, count, files, imp, mcpToken, mcp, cleanup } = lib;

const HEAD = ["제목", "보낸 날", "받은 사람 수", "열람률", "클릭률"];
const FILE = csv(HEAD, [
  ["1월 소식", "2026-01-10", "100", "44%", "3%"],
  ["2월 소식", "2026-02-10", "", "", ""],
  ["2월 소식", "2026-02-10", "", "", ""],
  ["보낸 날 없음", "", "10", "1%", ""],
  ["범위 밖", "2026-03-01", "10", "120%", ""],
]);
const same = (v: any) => [v.count, v.existing, v.skipped, v.period, v.avg_open_rate, v.preview, v.skips];

try {
  const [A, B, C] = [await mkUser("a"), await mkUser("b"), await mkUser("c")];
  const W = await mkSpace("w", A, "free");
  await join(W, B, ["send.write"]);
  await join(W, C, ["contact.edit", "send.read", "send.deliver"]);
  const full = await mcpToken(W, A, ["send.write"]);
  const preview = async (u = A, text = FILE) => call(u, W, "action=preview&kind=sends&name=s.csv", text);
  const dry = async (text = FILE) => mcp(full, "import_sends_csv", { csv: text });
  const events = async (type: string) => (must(await db().from("events").select("payload").eq("workspace_id", W.id).eq("type", type).order("created_at")) as any[]).map((e) => e.payload);

  await check("템플릿: 콘솔과 MCP 가 같다", async () => {
    const r = await call(B, W, "template=sends");
    const m = await mcp(full, "get_import_template", { kind: "sends" });
    assert.equal(r.status, 200);
    assert.ok(!m.error && String(m.body).includes("보낸 날"), String(m.body));
    assert.equal(String(r.j).replace(/^\uFEFF/, ""), String(m.body).replace(/^\uFEFF/, ""));
    const v = await preview(A, String(m.body));
    assert.deepEqual([v.status, v.j.error], [422, "empty"], "예시 줄만 있는 파일");
  });

  let first = "";
  await check("같은 파일의 콘솔 미리 보기와 MCP dry_run 수가 같고 아무것도 쓰지 않는다", async () => {
    const v = await preview(), m = await dry();
    assert.equal(v.status, 200, JSON.stringify(v.j));
    assert.deepEqual([v.j.count, v.j.existing, v.j.skipped, v.j.avg_open_rate, v.j.preview.length], [3, 0, 2, 44, 3]);
    assert.deepEqual(same(m.body), same(v.j));
    assert.equal(await count("sends", W.id), 0);
    const ev = await events("import.previewed");
    assert.deepEqual(ev.map((p) => [p.kind, p.via, p.sends_created, p.sends_existing, p.skipped]), [["sends", "console", 3, 0, 2], ["sends", "mcp", 3, 0, 2]]);
    first = v.j.token;
  });

  await check("건너뛰는 줄 파일, 올린 사람만 반영, 반영, 다시 보내기", async () => {
    const s = await call(A, W, `skips=${first}`);
    assert.ok(s.status === 200 && String(s.j).includes("보낸 날 없음") && String(s.j).includes("범위 밖"), String(s.j));
    assert.equal((await call(B, W, `skips=${first}`)).status, 404);
    assert.equal((await call(B, W, "action=apply", { token: first })).status, 404);
    const r = await call(A, W, "action=apply", { token: first });
    assert.deepEqual([r.status, r.j.done, r.j.saved, r.j.counts], [200, true, 3, { sends_created: 3, sends_existing: 0, skipped: 2 }], JSON.stringify(r.j));
    assert.equal(await count("sends", W.id), 3);
    assert.deepEqual(await files(W.id), []);
    const again = await call(A, W, "action=apply", { token: first });
    assert.deepEqual([again.status, again.j.import_id, again.j.saved], [200, r.j.import_id, 3], JSON.stringify(again.j));
    const row = await imp(r.j.import_id);
    assert.deepEqual([row.kind, row.via, row.file_rows], ["sends", "console", 5]);
    const recent = await call(B, W, "kind=sends");
    assert.deepEqual(recent.j.recent.map((x: any) => [x.import_id, x.sends]), [[r.j.import_id, 3]]);
    first = r.j.import_id;
  });

  await check("다시 올리면 콘솔과 MCP 모두 이미 있음으로 센다", async () => {
    const v = await preview(), m = await dry();
    assert.deepEqual([v.j.count, v.j.existing], [0, 3]);
    assert.deepEqual(same(m.body), same(v.j));
    const r = await mcp(full, "import_sends_csv", { csv: FILE, dry_run: false });
    assert.deepEqual([r.body.import_id, r.body.applied.sends_created, r.body.applied.sends_existing], [null, 0, 3]);
    assert.equal((await call(A, W, "action=cancel", { token: v.j.token })).status, 200);
    assert.deepEqual(await files(W.id), []);
  });

  await check("권한: send.write 가 없으면 콘솔과 MCP 모두 거절한다", async () => {
    for (const r of [await call(C, W, "template=sends"), await call(C, W, "kind=sends"), await preview(C),
      await call(C, W, "action=undo_preview", { import_id: first }), await call(C, W, "action=undo", { import_id: first })]) assert.equal(r.status, 403, JSON.stringify(r.j));
    const weak = await mcpToken(W, A, ["send.read", "send.deliver", "contact.edit"]);
    for (const [name, args] of [["get_import_template", { kind: "sends" }], ["import_sends_csv", { csv: FILE }], ["undo_import", { import_id: first }]] as const) {
      const r = await mcp(weak, name, args);
      assert.ok(r.error && String(JSON.stringify(r.body)).includes("send.write"), `${name} ${JSON.stringify(r.body)}`);
    }
    assert.equal(await count("sends", W.id), 3);
  });

  await check("잠긴 워크스페이스는 콘솔과 MCP 모두 거절한다", async () => {
    for (const col of ["locked_at", "contact_locked_at"]) {
      must(await db().from("workspaces").update({ [col]: new Date().toISOString() }).eq("id", W.id).select("id"));
      assert.notEqual((await call(A, W, "template=sends")).status, 200, col);
      assert.equal((await preview()).status, 401, col);
      assert.equal((await call(A, W, "action=undo", { import_id: first })).status, 401, col);
      assert.ok((await dry()).error, col);
      assert.ok((await mcp(full, "undo_import", { import_id: first })).error, col);
      must(await db().from("workspaces").update({ [col]: null }).eq("id", W.id).select("id"));
    }
    assert.equal(await count("sends", W.id), 3);
  });

  await check("되돌리기: 미리 보기 수, 콘솔과 MCP, 되돌린 뒤 다시 가져오기", async () => {
    const p = await call(A, W, "action=undo_preview", { import_id: first });
    const m = await mcp(full, "undo_import", { import_id: first, dry_run: true });
    assert.deepEqual([p.j.remove_sends, m.body.remove_sends, m.body.until], [3, 3, p.j.until], JSON.stringify([p.j, m.body]));
    const u = await call(B, W, "action=undo", { import_id: first });
    assert.deepEqual([u.status, u.j.removed_sends], [200, 3], JSON.stringify(u.j));
    assert.equal(await count("sends", W.id), 0);
    assert.equal((await call(A, W, "action=undo", { import_id: first })).j.error, "undo_done");
    assert.deepEqual((await call(A, W, "kind=sends")).j.recent, []);
    const r = await mcp(full, "import_sends_csv", { csv: FILE, dry_run: false });
    assert.equal(r.body.applied.sends_created, 3, JSON.stringify(r.body));
    const x = await mcp(full, "undo_import", { import_id: r.body.import_id });
    assert.deepEqual([x.body.undone, x.body.removed_sends], [true, 3], JSON.stringify(x.body));
  });
} finally {
  await cleanup();
}
process.exit(lib.fail ? 1 : 0);
