// 같은 파일의 겹치는 가져오기 막기(티켓 5d9b2eaa): 고객, 대화, 설문 응답을 실제 앱 서버와 로컬 QA DB 로 본다. 운영에는 절대 돌리지 않는다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. npx -y tsx --conditions=react-server scripts/test-import-same-file.ts
// CONSOLE_URL 이 없으면 SKIP
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-same-file: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const lib = await import("./lib-import-e2e");
const { db, must, mkUser, mkSpace, call, apply, csv, ins, mcp, mcpToken, count, cleanup, check } = lib;
type Space = import("./lib-import-e2e").Space;

try {
  const u = await mkUser("owner");
  const mkForm = async (w: Space) => {
    const [form] = await ins("forms", { workspace_id: w.id, widget_id: w.site, title: "f" });
    await ins("form_questions", [["name", "name", "이름"], ["email", "email", "이메일"]].map(([key, kind, label], i) => ({ form_id: form.id, key, kind, label, position: i, required: false, options: [] })));
    return form.id as string;
  };
  const totals = async (w: Space) => Object.fromEntries(await Promise.all(["contacts", "conversations", "messages", "form_responses", "imports"].map(async (t) => [t, await count(t, w.id)])));
  const preview = async (w: Space, q: string, file: string) => {
    const r = await call(u, w, `action=preview&${q}&name=t.csv`, file);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    return r.j;
  };
  // 남은 조각을 끝까지 보낸다
  const finish = async (w: Space, token: string, r: { status: number; j: any }, n = 1) => {
    for (; r.status === 200 && !r.j.done; n++) r = await apply(u, w, token, n, r.j.import_id);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    return r.j;
  };
  const refused = async (w: Space, token: string) => {
    const before = await totals(w);
    const r = await apply(u, w, token);
    assert.deepEqual([r.status, r.j.error], [409, "same_file"], JSON.stringify(r.j));
    assert.match(r.j.message, /파일을 다시 올려/);
    assert.deepEqual(await totals(w), before, "거절하면 아무것도 늘지 않는다");
  };

  const HEAD = ["Conversation ID", "Customer email", "Sender", "Sent at", "Message", "Status"];
  const kinds = {
    contacts: { q: () => "kind=contacts", rows: (p: string, n: number) => csv(["이름", "이메일"], Array.from({ length: n }, (_, i) => [`${p}${i}`, `${p}${i}@example.com`])), big: 450 },
    conversations: { q: () => "kind=conversations", rows: (p: string, n: number) => csv(HEAD, Array.from({ length: n }, (_, i) => [`${p}${Math.floor(i / 2)}`, `${p}${Math.floor(i / 2)}@example.com`, "customer", `2026-03-01 10:${String(i % 60).padStart(2, "0")}`, `m${i}`, ""])), big: 1200 },
    form_responses: { q: (f: string) => `kind=form_responses&form_id=${f}`, rows: (p: string, n: number) => csv(["제출 시각", "이름", "이메일"], Array.from({ length: n }, (_, i) => ["2026-11-20 10:00", `${p}${i}`, `${p}${i}@example.com`])), big: 700 },
  } as const;

  for (const [kind, k] of Object.entries(kinds)) {
    const w = await mkSpace(kind.slice(0, 4), u);
    const form = await mkForm(w);
    for (const [label, n, whole] of [["A 가 끝난 경우", 3, true], ["A 가 첫 조각만 반영한 경우", k.big, false]] as const) {
      await check(`${kind}: ${label} 앞에 만든 계획 B 는 409`, async () => {
        const file = k.rows(whole ? "a" : "b", n);
        const A = await preview(w, k.q(form), file), B = await preview(w, k.q(form), file);
        let r = await apply(u, w, A.token);
        assert.equal(r.status, 200, JSON.stringify(r.j));
        assert.equal(r.j.done, whole, `조각 ${r.j.total}`);
        await refused(w, B.token);
        if (!whole) {
          const again = await apply(u, w, A.token); // 0번 조각 재전송
          assert.equal(again.j.import_id, r.j.import_id);
          r = again;
        }
        await finish(w, A.token, r); // 이어서 하기
        await refused(w, B.token);
      });
    }
    await check(`${kind}: A 뒤에 만든 계획, 다른 파일, A 를 되돌린 경우는 거절하지 않는다`, async () => {
      const file = k.rows("c", 3);
      const B = await preview(w, k.q(form), k.rows("d", 3));
      const A = await preview(w, k.q(form), file), B2 = await preview(w, k.q(form), file);
      const a = await finish(w, A.token, await apply(u, w, A.token));
      await finish(w, B.token, await apply(u, w, B.token)); // 다른 파일
      const C = await preview(w, k.q(form), file); // A 뒤에 새로 만든 계획
      await finish(w, C.token, await apply(u, w, C.token));
      // A 와 C 를 되돌리면 A 앞에 만든 B2 도 반영한다
      for (const id of (must(await db().from("imports").select("id").eq("workspace_id", w.id).neq("status", "undone")) as { id: string }[]).map((x) => x.id)) {
        const r = await call(u, w, "action=undo", { import_id: id });
        assert.equal(r.status, 200, `${a.import_id} ${JSON.stringify(r.j)}`);
      }
      await finish(w, B2.token, await apply(u, w, B2.token));
    });
  }

  const w = await mkSpace("etc", u), other = await mkSpace("etc2", u);
  const forms = [await mkForm(w), await mkForm(w)];
  await check("다른 설문에 넣는 같은 응답 파일, 다른 워크스페이스는 거절하지 않는다", async () => {
    const file = kinds.form_responses.rows("f", 3);
    const A = await preview(w, `kind=form_responses&form_id=${forms[0]}`, file), B = await preview(w, `kind=form_responses&form_id=${forms[1]}`, file);
    const X = await preview(other, `kind=contacts`, kinds.contacts.rows("x", 3)), Y = await preview(w, `kind=contacts`, kinds.contacts.rows("x", 3));
    for (const [s, p] of [[w, A], [w, B], [w, Y], [other, X]] as const) await finish(s, p.token, await apply(u, s, p.token));
  });
  await check("두 시작을 동시에 보내면 하나만 시작한다", async () => {
    for (let round = 0; round < 3; round++) {
      const file = kinds.contacts.rows(`r${round}-`, 3);
      const A = await preview(w, "kind=contacts", file), B = await preview(w, "kind=contacts", file);
      const before = await totals(w);
      const res = await Promise.all([apply(u, w, A.token), apply(u, w, B.token)]);
      assert.deepEqual(res.map((r) => r.status).sort(), [200, 409], JSON.stringify(res.map((r) => r.j)));
      const after = await totals(w);
      assert.deepEqual([after.imports - before.imports, after.contacts - before.contacts], [1, 3]);
    }
  });
  await check("질문하는 고객 창(action=plan)의 계획도 같이 판정한다", async () => {
    const file = kinds.contacts.rows("p", 3);
    // 같은 사람이 다시 올리면 앞의 미리 보기는 버려지므로 두 계획은 멤버 두 명일 때만 남는다
    const v = await lib.mkUser("member");
    await lib.join(w, v, ["contact.edit"]);
    const [A, B] = [await lib.plan(u, w, file), await lib.plan(v, w, file)];
    await finish(w, A.token, await apply(u, w, A.token));
    const before = await totals(w);
    const r = await apply(v, w, B.token);
    assert.deepEqual([r.status, r.j.error], [409, "same_file"], JSON.stringify(r.j));
    assert.deepEqual(await totals(w), before);
  });
  await check("MCP: 동시에 보낸 두 반영 가운데 하나는 same_file 이고 콘솔 계획과도 같이 판정한다", async () => {
    const t = await mcpToken(w, u, ["contact.edit"]);
    let seen: any;
    for (let round = 0; round < 5 && !seen; round++) {
      const file = kinds.contacts.rows(`m${round}-`, 150);
      const before = await totals(w);
      const res = await Promise.all([0, 1].map(() => mcp(t, "import_contacts_csv", { csv: file, dry_run: false })));
      seen = res.find((r) => r.error);
      // 두 호출이 겹치지 않고 차례로 돌면 뒤의 것은 앞의 것 뒤에 만든 계획이다(저장할 것이 없어 고객은 늘지 않는다)
      assert.equal((await totals(w)).contacts - before.contacts, 150);
      if (seen) assert.equal((await totals(w)).imports - before.imports, 1);
    }
    assert.equal(seen?.body.error, "same_file", JSON.stringify(seen?.body));
    assert.match(seen.body.message, /파일을 다시 올려/);
    const file = kinds.contacts.rows("n", 3);
    const B = await preview(w, "kind=contacts", file);
    const r = await mcp(t, "import_contacts_csv", { csv: file, dry_run: false });
    assert.ok(!r.error, JSON.stringify(r.body));
    await refused(w, B.token);
  });
} finally {
  await cleanup();
}
console.log(lib.fail ? `FAIL ${lib.fail}` : "ok");
process.exit(lib.fail ? 1 : 0);
