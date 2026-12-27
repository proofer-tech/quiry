// 가져오기 3/4 서버(f6ef7bb1 번호 16, 18, 19, 20, 22): 설문 응답을 다시 올렸을 때를 실제 앱 서버와 로컬 QA DB 로 본다. 운영에는 절대 돌리지 않는다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. npx -y tsx --conditions=react-server scripts/test-import-form-dedupe.ts
// CONSOLE_URL 이 없으면 SKIP
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-form-dedupe: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const lib = await import("./lib-import-e2e");
const { db, must, mkUser, mkSpace, call, apply, csv, ins, mcp, mcpToken, cleanup, check } = lib;

try {
  const u = await mkUser("owner");
  const w = await mkSpace("dd", u);
  const [form] = await ins("forms", { workspace_id: w.id, widget_id: w.site, title: "f" });
  await ins("form_questions", [["name", "name", "이름"], ["email", "email", "이메일"]].map(([key, kind, label], i) => ({ form_id: form.id, key, kind, label, position: i, required: false, options: [] })));
  const HEAD = ["제출 시각", "이름", "이메일", "기타"];
  const A = ["2026-11-20 10:00", "A", "a@example.com", "z"], B = ["", "B", "b@example.com", ""];
  const responses = async () => must(await db().from("form_responses").select("id,import_id,import_no_time,contact_id").eq("form_id", form.id)) as any[];
  const preview = async (file: string) => {
    const r = await call(u, w, `action=preview&kind=form_responses&form_id=${form.id}&name=t.csv`, file);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    return r.j;
  };
  const run = async (file: string) => {
    const v = await preview(file);
    let r = await apply(u, w, v.token);
    for (let n = 1; r.status === 200 && !r.j.done; n++) r = await apply(u, w, v.token, n, r.j.import_id);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    return { s: v.summary, id: r.j.import_id as string };
  };
  const first = csv(HEAD, [A, A, B]);
  let firstId = "";

  await check("한 파일의 똑같은 두 줄은 둘 다 들어가고 빈 제출 시각은 표시한다", async () => {
    const { s, id } = await run(first);
    firstId = id;
    assert.deepEqual([s.responses, s.existing_responses, s.contacts_created, s.contacts_existing], [3, 0, 2, 0]);
    assert.deepEqual(s.first_row.map((c: any) => [c.header, c.to, c.to_label]), [["제출 시각", "submitted", "제출"], ["이름", "question", "이름"], ["이메일", "question", "이메일"], ["기타", "skip", "가져오지 않음"]]);
    const rows = await responses();
    assert.deepEqual([rows.length, rows.filter((x) => x.import_no_time).length], [3, 1]);
  });
  await check("같은 파일을 다시 올리면 0개가 들어가고 이미 있는 수가 처음 수와 같다", async () => {
    const { s } = await run(first);
    assert.deepEqual([s.responses, s.existing_responses, s.contacts_created, s.contacts_existing], [0, 3, 0, 0]);
    assert.equal((await responses()).length, 3);
  });
  await check("MCP 는 콘솔과 같은 수를 낸다", async () => {
    const t = await mcpToken(w, u, ["form.manage"]);
    const file = csv(HEAD, [A, A, A, B]), c = (await preview(file)).summary;
    const dry = await mcp(t, "import_form_responses_csv", { form_id: form.id, csv: file });
    assert.ok(!dry.error, JSON.stringify(dry.body));
    for (const k of ["responses", "existing_responses", "contacts_created", "contacts_existing", "skipped", "first_row"]) assert.deepEqual(dry.body[k], c[k], k);
    assert.deepEqual([c.responses, c.existing_responses, c.contacts_existing], [1, 3, 1]);
    const same = await mcp(t, "import_form_responses_csv", { form_id: form.id, csv: first, dry_run: false });
    assert.deepEqual([same.body.import_id, same.body.existing_responses], [null, 3], JSON.stringify(same.body));
  });
  await check("똑같은 줄이 셋인 파일을 다시 올리면 하나만 더 들어간다", async () => {
    const { s } = await run(csv(HEAD, [A, A, A]));
    assert.deepEqual([s.responses, s.existing_responses], [1, 2]);
    assert.equal((await responses()).length, 4);
  });
  await check("되돌리면 가져온 응답만 지우고 열어 둔 대화와 고객은 남긴다. 다시 가져올 수 있다", async () => {
    const target = (await responses()).find((x) => x.import_id === firstId && x.contact_id)!;
    const [conv] = await ins("conversations", { workspace_id: w.id, widget_id: w.site, contact_id: target.contact_id });
    must(await db().from("form_responses").update({ conversation_id: conv.id }).eq("id", target.id).select("id"));
    const r = await call(u, w, "action=undo", { import_id: firstId });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await responses()).filter((x) => x.import_id === firstId).length, 0);
    assert.equal((must(await db().from("conversations").select("id").eq("id", conv.id)) as any[]).length, 1);
    assert.equal((must(await db().from("contacts").select("id").eq("id", target.contact_id)) as any[]).length, 1);
    assert.equal((await preview(first)).summary.responses, 2); // 남은 A 하나만 이미 있는 것이다
  });
  await check("Free 한도를 넘는 파일은 over_limit 로 막는다(MCP, 콘솔)", async () => {
    const free = await mkSpace("free", u, "free");
    const [f2] = await ins("forms", { workspace_id: free.id, widget_id: free.site, title: "f" });
    await ins("form_questions", { form_id: f2.id, key: "email", kind: "email", label: "이메일", position: 0, required: false, options: [] });
    const big = csv(["이메일"], Array.from({ length: 1001 }, (_, i) => [`x${i}@example.com`]));
    const m = await mcp(await mcpToken(free, u, ["form.manage"]), "import_form_responses_csv", { form_id: f2.id, csv: big, dry_run: false });
    assert.equal(m.body.error, "over_limit", JSON.stringify(m.body));
    const v = await call(u, free, `action=preview&kind=form_responses&form_id=${f2.id}&name=t.csv`, big);
    const a = await apply(u, free, v.j.token);
    assert.deepEqual([a.status, a.j.error], [409, "over_limit"], JSON.stringify(a.j));
  });
} finally { await cleanup(); }
process.exit(lib.fail ? 1 : 0);
