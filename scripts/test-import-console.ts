// 가져오기 콘솔 API(/api/console/[ws]/import)를 실제 앱 서버와 로컬 QA DB 로 시험한다: plan, answer, not_ready, over_limit, 올린 사람만 열기,
// 다른 멤버가 이어서 하기, 약관과 동의 켜기, 되돌리기, 파기, 지금 화면의 preview. MCP 가져오기(/api/mcp)가 콘솔과 같은 질문과 숫자를 내는지,
// questions_left, over_limit, 되돌리기 미리 보기도 본다. 만든 워크스페이스와 계정은 끝에 지운다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고(CRON_SECRET 도 준다)
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. CRON_SECRET=.. npx -y tsx --conditions=react-server scripts/test-import-console.ts
// CONSOLE_URL 이 없으면 SKIP. 운영에는 절대 돌리지 않는다(주소가 로컬이 아니면 중단).
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-console: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const lib = await import("./lib-import-e2e");
const { db, must, check, mkUser, mkSpace, join, call, plan, answer, apply, csv, many, count, files, result, tally, imp, termOn, ins, mcpToken, mcp, cleanup } = lib;
type User = import("./lib-import-e2e").User;
type Space = import("./lib-import-e2e").Space;

try {
  const [A, B, C, D] = [await mkUser("a"), await mkUser("b"), await mkUser("c"), await mkUser("d")];
  const W = await mkSpace("w", A), X = await mkSpace("x", D);
  await join(W, B, ["contact.edit", "term.write"]);
  await join(W, C, ["contact.edit"]);
  const ANS = { enable_term: "on", ad_channel: "mail", no_date: "join" };

  await check("plan, answer: 파일은 한 번만 올리고 답마다 다시 계산한다. 남은 질문이 있으면 not_ready", async () => {
    const v = await plan(A, W, many("q", 3));
    assert.deepEqual(v.questions.map((q: any) => q.id), ["enable_term", "ad_channel", "no_date"]);
    assert.ok(v.left === 3 && !v.ready && v.numbers.consents_saved === null && v.token && v.expires_at);
    assert.deepEqual(await files(W.id), [`${v.token}.json`, `${v.token}.src`]);
    const no = await apply(A, W, v.token);
    assert.deepEqual([no.status, no.j.error], [409, "not_ready"]);
    const v2 = await answer(A, W, v.token, ANS);
    assert.deepEqual([v2.token, v2.expires_at, v2.left, v2.ready, v2.numbers.consents_saved, v2.numbers.ad_mail], [v.token, v.expires_at, 0, true, 3, 3]);
    assert.equal(await termOn(W.id), false, "답만으로는 켜지 않는다");

    // 시작 전 계획은 올린 사람만
    assert.equal((await call(B, W, "action=answer", { token: v.token, answers: ANS })).status, 404);
    assert.equal((await apply(B, W, v.token)).status, 404);
    assert.equal((await call(B, W, "action=cancel", { token: v.token })).status, 404);
    assert.equal((await call(B, W, `skips=${v.token}`)).status, 404);
    assert.deepEqual((await call(B, W, "open=1&kind=contacts")).j.open, []);
    const mine = (await call(A, W, "open=1&kind=contacts")).j.open;
    assert.deepEqual([mine.length, mine[0].token, mine[0].import_id, mine[0].next, mine[0].by], [1, v.token, null, 0, "a"]);
    // 다른 워크스페이스에서는 열리지 않는다
    assert.equal((await call(D, X, "action=answer", { token: v.token, answers: ANS })).status, 410);
    assert.equal((await apply(D, X, v.token)).status, 410);
    assert.notEqual((await call(D, W, "action=answer", { token: v.token, answers: ANS })).status, 200);

    assert.equal((await call(A, W, "action=cancel", { token: v.token })).status, 200);
    assert.deepEqual(await files(W.id), [], "취소하면 원본과 계획을 바로 지운다");
  });

  await check("고객 줄이 없는 파일은 empty 이고 보관하지 않는다", async () => {
    const r = await call(A, W, "action=plan&kind=contacts&from=lead", "이름,이메일\n");
    assert.deepEqual([r.status, r.j.error], [422, "empty"]);
    assert.deepEqual(await files(W.id), []);
  });

  await check("약관과 동의: 켤 권한이 없으면 켜지 않고, 있으면 시작이 통과한 뒤 켜고 이벤트를 남긴다", async () => {
    const v = await plan(C, W, many("c", 2));
    assert.deepEqual([v.notices[0]?.code, v.questions.map((q: any) => q.id)], ["no_term_permission", []]);
    // term.write 는 있지만 workspace.settings 가 없는 사람
    const vb = await plan(B, W, many("b", 2));
    assert.equal(vb.notices[0]?.code, "term_off");
    assert.equal(await termOn(W.id), false);
    const v1 = await plan(A, W, many("e", 2));
    await answer(A, W, v1.token, ANS);
    const r = await apply(A, W, v1.token);
    assert.deepEqual([r.status, r.j.done], [200, true], JSON.stringify(r.j));
    assert.equal(await termOn(W.id), true);
    const ev = must(await db().from("events").select("payload").eq("workspace_id", W.id).eq("type", "workspace.services_updated")) as any[];
    assert.deepEqual(ev.map((e) => [e.payload.service, e.payload.on]), [["term", true]]);
    const row = await imp(r.j.import_id);
    assert.deepEqual([row.account_id, row.file_rows, row.status, row.counts.consents_saved, row.plan_token], [A.id, 2, "applied", 2, v1.token]);
    assert.match(row.file_sha256, /^[0-9a-f]{64}$/);
    assert.ok(!(await files(W.id)).some((f) => f.startsWith(v1.token)), "반영을 마치면 바로 지운다");
  });

  await check("중간에 끊고 다른 멤버가 이어서 해도 수가 맞는다", async () => {
    const before = await count("contacts", W.id);
    const v = await plan(A, W, many("r", 450));
    const seen = await answer(A, W, v.token, ANS);
    const first = await apply(A, W, v.token);
    assert.deepEqual([first.status, first.j.done, first.j.total, first.j.saved], [200, false, 3, 200], JSON.stringify(first.j));
    const again = await apply(A, W, v.token); // 응답을 못 받고 0번을 다시 보낸 경우
    assert.equal(again.j.import_id, first.j.import_id, "새 가져오기를 또 만들지 않는다");
    assert.equal((await call(A, W, "action=answer", { token: v.token, answers: ANS })).status, 409, "시작한 계획은 바꾸지 않는다");
    const cOpen = (await call(C, W, "open=1&kind=contacts")).j.open;
    assert.ok(!cOpen.some((o: any) => o.token === v.token), "term.write 가 없으면 동의가 든 가져오기는 보이지 않는다");
    assert.equal((await apply(C, W, v.token, 1, first.j.import_id)).status, 403);
    const o = (await call(B, W, "open=1&kind=contacts")).j.open.find((x: any) => x.token === v.token);
    assert.deepEqual([o.import_id, o.next, o.total, o.by, o.file_name], [first.j.import_id, 1, 3, "a", "t.csv"]);
    assert.deepEqual([o.contacts, o.mine, o.from, (await call(A, W, "open=1&kind=contacts")).j.open.find((x: any) => x.token === v.token).mine], [200, false, "lead", true]);
    // 이어서 하는 화면은 시작할 때의 질문과 숫자를 그대로 본다. 볼 수 없는 멤버에게는 주지 않는다
    const kept = await call(B, W, "action=answer", { token: v.token });
    assert.deepEqual([kept.status, kept.j.numbers, kept.j.questions, kept.j.answers], [200, seen.numbers, seen.questions, seen.answers]);
    assert.equal((await call(C, W, "action=answer", { token: v.token })).status, 403);
    assert.equal((await apply(D, X, v.token, 1, first.j.import_id)).status, 410);
    assert.equal((await apply(B, W, v.token, 1, first.j.import_id)).status, 200);
    const last = await apply(B, W, v.token, 2, first.j.import_id);
    assert.deepEqual([last.j.done, last.j.counts.contacts_new, last.j.counts.consents_saved, last.j.saved], [true, 450, 450, 450], JSON.stringify(last.j));
    const lost = await apply(B, W, v.token, 2, first.j.import_id); // 마지막 응답을 못 받고 다시 보낸 경우
    assert.deepEqual([lost.status, lost.j.done, lost.j.import_id, lost.j.saved, lost.j.counts.consents_saved], [200, true, first.j.import_id, 450, 450]);
    assert.equal((await apply(D, X, v.token, 2, first.j.import_id)).status, 410);
    assert.equal(await count("contacts", W.id) - before, 450);
    const res = await result(B, W, first.j.import_id);
    assert.deepEqual([res.status, res.bom, res.rows.length], [200, true, 450]);
    assert.deepEqual(res.rows.map((x) => Number(x[0])), Array.from({ length: 450 }, (_, i) => i + 2));
    assert.deepEqual(tally(res.rows), { new: 450, existing: 0, skipped: 0, consents: 450 });
    assert.deepEqual([res.rows[0][4], res.rows[449][4]], ["r0@example.com", "r449@example.com"]);
  });

  await check("결과 파일: 줄마다 결과, 이유, 저장한 동의. 화면의 숫자와 맞고, 권한과 24시간, 되돌리기를 지킨다", async () => {
    const R = await mkSpace("r", A);
    const E = await mkUser("e");
    await join(R, E, ["term.write"]);
    const head = ["이름", "이메일", "휴대폰", "회원 번호", "광고 수신", "광고 수신에 동의한 날"];
    // 먼저 있는 고객: old@ 는 거부해 두고, have@ 는 동의해 둔다
    const v0 = await plan(A, R, csv(head, [["옛", "old@example.com", "", "", "거부", "2026-01-01"], ["있", "have@example.com", "", "M1", "Y", "2026-02-01"]]));
    await answer(A, R, v0.token, ANS);
    const r0 = await apply(A, R, v0.token);
    assert.deepEqual([r0.status, r0.j.done], [200, true], JSON.stringify(r0.j));
    const res0 = await result(A, R, r0.j.import_id);
    assert.match(res0.rows[0][3], /\(거부\)$/);

    const file = csv(head, [
      ["새", "new@example.com", "", "", "Y", "2026-03-01"],      // 2
      ["새", "new@example.com", "", "", "Y", "2026-03-01"],      // 3 같은 고객
      ["옛", "old@example.com", "", "", "Y", "2026-04-01"],      // 4 거부를 그대로
      ["있", "", "", "M1", "Y", "2026-02-01"],                   // 5 이미 있는 동의, 회원 번호만
      ["틀", "bad", "", "", "Y", "2026-03-01"],                  // 6 건너뜀
      ["빈", "nodate@example.com", "", "", "Y", ""],             // 7 날짜 없음
      ["모", "what@example.com", "", "", "글쎄", ""],            // 8 모르는 값
      ["전", "", "+821012345678", "", "N", ""],                  // 9 수식 막기
    ]);
    const v = await plan(A, R, file);
    const v2 = await answer(A, R, v.token, { ...ANS, no_date: "drop" });
    const r = await apply(A, R, v.token);
    assert.deepEqual([r.status, r.j.done], [200, true], JSON.stringify(r.j));
    const res = await result(A, R, r.j.import_id);
    assert.deepEqual([res.status, res.bom], [200, true]);
    assert.deepEqual(res.head, ["줄 번호", "결과", "건너뛴 이유", "저장한 동의", "이메일 또는 휴대폰"]);
    assert.deepEqual(res.rows.map((x) => x[0]), ["2", "3", "4", "5", "6", "7", "8", "9"]);
    assert.deepEqual(res.rows.map((x) => x[1]), ["새 고객", "새 고객", "이미 있는 고객", "이미 있는 고객", "건너뜀", "새 고객", "새 고객", "새 고객"], JSON.stringify(res.rows));
    const [a, dup, old, have, bad, nodate, what, phone] = res.rows;
    assert.ok(a[3] && !dup[3] && dup[2].includes("2번 줄과 같은 고객"), JSON.stringify([a, dup]));
    assert.ok(old[3] && old[2].includes("이력에만"), JSON.stringify(old));
    assert.ok(!have[3] && have[2].includes("이미 저장한 동의"), JSON.stringify(have));
    assert.equal(have[4], "have@example.com", "파일에 없으면 고객의 것");
    assert.ok(bad[2] && !bad[3]);
    assert.match(nodate[2], /날짜가 비어/);
    assert.ok(what[2] && !what[3], JSON.stringify(what));
    assert.equal(phone[4], "'+821012345678");
    assert.deepEqual(tally(res.rows), { new: v2.numbers.new, existing: v2.numbers.existing, skipped: v2.numbers.skipped, consents: v2.numbers.consents_saved }, JSON.stringify([v2.numbers, res.rows]));

    assert.equal((await result(E, R, r.j.import_id)).status, 403, "contact.edit 가 없으면 받지 못한다");
    assert.equal((await result(D, X, r.j.import_id)).status, 404);
    assert.equal((await result(A, R, "00000000-0000-0000-0000-000000000000")).status, 404);
    must(await db().from("imports").update({ applied_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", r0.j.import_id).select("id"));
    assert.equal((await result(A, R, r0.j.import_id)).status, 410, "24시간이 지났다");
    assert.equal((await call(A, R, "action=undo", { import_id: r.j.import_id })).status, 200);
    assert.equal((await result(A, R, r.j.import_id)).status, 410, "되돌렸다");

    // 동의를 뺀 가져오기(권한 없음)와 동의한 고객만 가져오기
    const c = await plan(C, W, many("nc", 2));
    const rc = await apply(C, W, c.token);
    assert.deepEqual([rc.status, rc.j.done], [200, true], JSON.stringify(rc.j));
    assert.ok((await result(C, W, rc.j.import_id)).rows.every((x) => x[1] === "새 고객" && !x[3] && x[2].includes("권한")));
    const o = await plan(A, R, csv(head, [["가", "only1@example.com", "", "", "Y", "2026-03-01"], ["나", "only2@example.com", "", "", "N", ""]]));
    await answer(A, R, o.token, { ...ANS, consented_only: true });
    const ro = await apply(A, R, o.token);
    assert.equal(ro.status, 200, JSON.stringify(ro.j));
    const only = (await result(A, R, ro.j.import_id)).rows;
    assert.deepEqual(only.map((x) => x[1]), ["새 고객", "건너뜀"], JSON.stringify(only));
    assert.match(only[1][2], /동의한 고객만/);
  });

  await check("멈춘 가져오기를 다른 멤버가 미리 보고 되돌린다. 다른 워크스페이스의 id 는 열리지 않는다", async () => {
    const before = await count("contacts", W.id);
    const v = await plan(A, W, many("u", 250));
    await answer(A, W, v.token, ANS);
    const first = await apply(A, W, v.token);
    const id = first.j.import_id;
    assert.equal((await call(D, X, "action=undo_preview", { import_id: id })).status, 404);
    assert.equal((await call(D, X, "action=undo", { import_id: id })).status, 404);
    const pv = await call(B, W, "action=undo_preview", { import_id: id });
    assert.deepEqual([pv.status, pv.j.remove_contacts, pv.j.keep_contacts, pv.j.void_consents], [200, 200, 0, 200], JSON.stringify(pv.j));
    assert.ok(Date.parse(pv.j.until) > Date.now());
    const u = await call(B, W, "action=undo", { import_id: id });
    assert.equal(u.status, 200, JSON.stringify(u.j));
    assert.equal(await count("contacts", W.id), before);
    assert.ok(!(await files(W.id)).some((f) => f.startsWith(v.token)), "되돌리면 이어서 할 계획을 지운다");
  });

  const fill = (ws: string, n: number, p: string) => ins("contacts", Array.from({ length: n }, (_, i) => ({ workspace_id: ws, source: "quiry", source_id: `${p}${i}`, name: `${p}${i}` })));
  await check("Free 한도: 미리 알리고, 넘으면 over_limit 으로 반영하지 않는다. DB 가 거절해도 같은 모양", async () => {
    const F = await mkSpace("f", A, "free");
    await fill(F.id, 998, "s");
    const v = await plan(A, F, many("n", 3));
    const v2 = await answer(A, F, v.token, ANS);
    assert.deepEqual([v2.limit.over, v2.limit.after, v2.limit.max, v2.ready], [true, 1001, 1000, false]);
    const r = await apply(A, F, v.token);
    assert.deepEqual([r.status, r.j.error, r.j.after, r.j.limit], [409, "over_limit", 1001, 1000], JSON.stringify(r.j));
    assert.equal(await termOn(F.id), false, "한도에서 막히면 켜지 않는다");
    assert.equal(await count("imports", F.id), 0);
    const ok = await plan(A, F, many("m", 2)); // 계획은 한도 안
    await answer(A, F, ok.token, ANS);
    await fill(F.id, 1, "late"); // 그 사이 고객이 늘었다
    const r2 = await apply(A, F, ok.token);
    assert.deepEqual([r2.status, r2.j.error, r2.j.after, r2.j.limit], [409, "over_limit", 1001, 1000], JSON.stringify(r2.j));
    assert.match(r2.j.message, /1001명/);
    assert.equal(await count("contacts", F.id), 999);
    // 지금 화면(preview)의 반영도 같다
    const pv = await call(A, F, "action=preview&kind=contacts&name=l.csv", many("z", 2));
    const r3 = await apply(A, F, pv.j.token);
    assert.deepEqual([r3.status, r3.j.error], [409, "over_limit"], JSON.stringify(r3.j));
  });

  await check("지금 화면: 고객 preview 와 apply, 동의를 뺀 줄은 이유와 함께. 대화 기록도 그대로", async () => {
    const G = await mkSpace("g", A);
    const file = csv(["이름", "이메일", "광고 수신"], [["가", "ga@example.com", "Y"], ["나", "na@example.com", "Y"]]);
    const pv = await call(A, G, "action=preview&kind=contacts&name=l.csv", file);
    assert.equal(pv.status, 200, JSON.stringify(pv.j));
    assert.deepEqual([pv.j.summary.new, pv.j.skips.length], [2, 2]);
    assert.ok(pv.j.skips.every((s: any) => s.reason.length > 0));
    const r = await apply(A, G, pv.j.token);
    assert.deepEqual([r.status, r.j.done, r.j.counts.contacts_new, r.j.counts.skipped], [200, true, 2, 0], JSON.stringify(r.j));
    assert.equal(await termOn(G.id), false);
    const conv = await call(A, G, "template=conversations");
    assert.equal(conv.status, 200);
    const cv = await call(A, G, "action=preview&kind=conversations&name=c.csv", csv(["Conversation ID", "Customer email", "Sender", "Sent at", "Message"], [["1", "ga@example.com", "customer", "2026-03-01 10:00", "안녕"]]));
    assert.equal(cv.status, 200, JSON.stringify(cv.j));
    const cr = await apply(A, G, cv.j.token);
    assert.deepEqual([cr.status, cr.j.done, cr.j.counts.conversations], [200, true, 1], JSON.stringify(cr.j));
    assert.deepEqual(await files(G.id), [`${r.j.import_id}.result.csv`], "원본과 계획은 지우고 결과 파일만 남는다(대화 기록은 만들지 않는다)");
  });

  await check("24시간이 지난 원본과 계획은 열리지 않고 지워진다", async () => {
    const v = await plan(A, W, many("x", 2));
    const path = `${W.id}/imports/${v.token}`;
    for (const ext of ["src", "json"]) {
      const body = JSON.parse(await (await db().storage.from("attachments").download(`${path}.${ext}`)).data!.text());
      body.expires_at = new Date(Date.now() - 1000).toISOString();
      must(await db().storage.from("attachments").upload(`${path}.${ext}`, Buffer.from(JSON.stringify(body)), { contentType: "application/json", upsert: true }) as never);
    }
    assert.equal((await call(A, W, "action=answer", { token: v.token, answers: ANS })).status, 410);
    assert.ok(!(await files(W.id)).some((f) => f.startsWith(v.token)));
  });
  // ---- MCP(/api/mcp) ----
  const ALL = ["contact.edit", "term.write", "workspace.settings", "form.manage"];
  const state = async (ws: string) => [await count("contacts", ws), await count("imports", ws), await count("consent_events", ws), await count("consent_items", ws), await termOn(ws)];
  // 콘솔은 token, expires_at, answers 를, MCP 는 dry_run 을 더 준다. 파일 이름은 MCP 가 받지 않는다
  const same = ({ token, expires_at, answers, dry_run, ...v }: any) => ({ ...v, file: { ...v.file, name: "" } });

  await check("MCP: 같은 파일과 같은 답에 콘솔 API(from=lead)와 같은 질문과 숫자를 준다", async () => {
    const M = await mkSpace("m", A);
    const [site2] = await ins("widgets", { workspace_id: M.id, key: `k2-${M.slug}`, name: "two", page_slug: `${M.slug}-2` });
    await ins("contacts", { workspace_id: M.id, source: "quiry", source_id: "old", name: "old" });
    const tk = await mcpToken(M, A, ALL);
    const file = csv(["성명", "email", "가입일시", "마케팅수신", "이용약관동의", "참여 동기"], [
      ["가", "ma@example.com", "2025-03-14", "Y", "Y", "궁금"], ["나", "mb@example.com", "2025-03-15", "Y", "N", ""], ["다", "bad", "", "Y", "", ""]]);
    const terms_texts = [{ body: "약관 본문", effective_on: "2025-01-01" }];
    const rounds: Record<string, unknown>[] = [
      {},
      { site: site2.id, enable_term: "on" },
      { site: site2.id, enable_term: "on", ad_channel: "both", no_date: "join", terms: "text", terms_texts, extra: { "참여 동기": "field" } },
      { site: M.site, enable_term: "skip", extra: { "참여 동기": "memo" }, consented_only: true },
      { site: M.site, enable_term: "on", ad_channel: "sms", no_date: "drop", terms: "none", extra: { "참여 동기": "skip" }, columns: { "3": "extra" } },
    ];
    const first = await plan(A, M, file);
    assert.ok(first.questions.length >= 4, JSON.stringify(first.questions.map((q: any) => q.id)));
    for (const answers of rounds) {
      const v = await answer(A, M, first.token, answers);
      const { site, extra, ...rest } = answers;
      const r = await mcp(tk, "import_contacts_csv", { csv: file, ...rest, ...(site ? { site_id: site } : {}), ...(extra ? { extra_columns: extra } : {}) });
      assert.equal(r.error, false, JSON.stringify(r.body));
      assert.equal(r.body.dry_run, true, "기본값은 미리 보기");
      assert.deepEqual(same(r.body), same(v), JSON.stringify(answers));
    }
    // 필수 질문이 남으면 아무것도 쓰지 않는다
    const before = await state(M.id);
    const left = await mcp(tk, "import_contacts_csv", { csv: file, dry_run: false, site_id: M.site });
    assert.deepEqual([left.error, left.body.error], [true, "questions_left"]);
    assert.deepEqual(left.body.questions.map((q: any) => q.id), ["enable_term", "extra:참여 동기", "ad_channel", "no_date"].filter((id) => first.questions.some((q: any) => q.id === id)));
    const future = await mcp(tk, "import_contacts_csv", { csv: file, dry_run: false, ...{ site_id: M.site, enable_term: "on", ad_channel: "mail", no_date: "join", extra_columns: { "참여 동기": "skip" } }, terms: "text", terms_texts: [{ body: "x", effective_on: "2999-01-01" }] });
    assert.equal(future.error, true, JSON.stringify(future.body));
    assert.deepEqual(await state(M.id), before);

    // 켜겠다고 답하면 반영할 때 켜고 동의를 저장한다. 파일 해시와 줄 수가 남는다
    const done = await mcp(tk, "import_contacts_csv", { csv: file, dry_run: false, site_id: M.site, enable_term: "on", ad_channel: "mail", no_date: "join", extra_columns: { "참여 동기": "memo" } });
    assert.equal(done.error, false, JSON.stringify(done.body));
    assert.equal(await termOn(M.id), true);
    assert.equal(done.body.applied.consents_saved, done.body.numbers.consents_saved);
    assert.ok(done.body.applied.consents_saved > 0);
    const row = await imp(done.body.import_id);
    assert.deepEqual([row.status, row.via, row.file_rows], ["applied", "mcp", 3]);
    assert.match(row.file_sha256, /^[0-9a-f]{64}$/);

    // 되돌리기 미리 보기: 수만 주고 바꾸지 않는다. 콘솔의 undo_preview 와 같은 수
    const applied = await state(M.id);
    const pv = await mcp(tk, "undo_import", { import_id: done.body.import_id, dry_run: true });
    const cpv = (await call(A, M, "action=undo_preview", { import_id: done.body.import_id })).j;
    assert.deepEqual(pv.body, { dry_run: true, import_id: done.body.import_id, ...cpv }, JSON.stringify(pv.body));
    assert.deepEqual([pv.body.remove_contacts, pv.body.keep_contacts, pv.body.void_consents], [2, 0, done.body.applied.consents_saved]);
    assert.deepEqual([await state(M.id), (await imp(done.body.import_id)).status], [applied, "applied"]);
    // 동의를 되돌리려면 토큰에도 term.write 가 있어야 한다
    const weak = await mcpToken(M, A, ["contact.edit"]);
    for (const dry_run of [true, false]) assert.equal((await mcp(weak, "undo_import", { import_id: done.body.import_id, dry_run })).error, true);
    assert.equal((await imp(done.body.import_id)).status, "applied");
    const un = await mcp(tk, "undo_import", { import_id: done.body.import_id }); // 기본값은 되돌리기
    assert.deepEqual([un.error, un.body.undone], [false, true], JSON.stringify(un.body));
    assert.deepEqual([await count("contacts", M.id), (await imp(done.body.import_id)).status], [1, "undone"]);
  });

  await check("import.previewed: 콘솔 API 와 MCP 이벤트에 import.applied 와 같은 이름의 수 네 개가 있고, 답이 없으면 null 이다", async () => {
    const P = await mkSpace("p", A);
    const tk = await mcpToken(P, A, ALL);
    const last = async (via: string) => {
      const r = must(await db().from("events").select("payload").eq("workspace_id", P.id).eq("type", "import.previewed").eq("payload->>via", via).order("id", { ascending: false }).limit(1)) as any[];
      const p = r[0].payload;
      return [p.consents_saved, p.consents_existing, p.items_created, p.texts_created];
    };
    await plan(A, P, many("p", 3));
    assert.deepEqual(await last("console"), [null, null, null, null]);
    await mcp(tk, "import_contacts_csv", { csv: many("p", 3) });
    assert.deepEqual(await last("mcp"), [null, null, null, null]);
    // 문구를 붙여넣은 이용약관 동의까지 넣어 만들 항목과 문구 수도 0 이 아닌 값으로 본다
    const file = csv(["이름", "이메일", "가입일", "광고 수신", "이용약관동의"], [["가", "p0@example.com", "2026-03-01", "Y", "Y"]]);
    const args = { csv: file, enable_term: "on", ad_channel: "mail", no_date: "join", terms: "text", terms_texts: [{ body: "약관 본문", effective_on: "2025-01-01" }] };
    await mcp(tk, "import_contacts_csv", args);
    const previewed = await last("mcp");
    const done = await mcp(tk, "import_contacts_csv", { ...args, dry_run: false });
    const a = done.body.applied;
    assert.deepEqual(previewed, [a.consents_saved, a.consents_existing, a.items_created, a.texts_created], JSON.stringify(done.body));
    assert.ok(previewed[0] > 0 && previewed[2] > 0 && previewed[3] > 0, JSON.stringify(previewed));
    // 같은 파일을 다시 올리면 이미 있는 동의다. 콘솔은 처음 올릴 때 답이 정해져 있는 preview 로도 본다
    await mcp(tk, "import_contacts_csv", args);
    assert.deepEqual(await last("mcp"), [0, previewed[0], 0, 0]);
    assert.equal((await call(A, P, `action=preview&kind=contacts&name=p.csv&site=${P.site}`, file)).status, 200);
    const [saved, existing, items, texts] = await last("console");
    assert.ok([saved, existing, items, texts].every((x) => typeof x === "number"), JSON.stringify([saved, existing, items, texts]));
  });

  await check("MCP: 지금 인자만 쓰는 호출은 그대로 되고, term.write 가 없으면 고객만 가져오며 알린다", async () => {
    const O = await mkSpace("o", A);
    await ins("widgets", { workspace_id: O.id, key: `k2-${O.slug}`, name: "two", page_slug: `${O.slug}-2` });
    const full = await mcpToken(O, A, ALL), weak = await mcpToken(O, A, ["contact.edit"]);
    const plain = await mcp(full, "import_contacts_csv", { csv: csv(["이름", "이메일", "등급"], [["가", "oa@example.com", "A"]]), dry_run: false, site_id: O.site, extra_columns: { "등급": "memo" }, stibee_mail: "on" });
    assert.deepEqual([plain.error, plain.body.applied?.contacts_new], [false, 1], JSON.stringify(plain.body));
    const r = await mcp(weak, "import_contacts_csv", { csv: many("o", 2), dry_run: false, site_id: O.site });
    assert.equal(r.error, false, JSON.stringify(r.body));
    assert.deepEqual([r.body.notices[0].code, r.body.applied.contacts_new, r.body.applied.consents_saved ?? 0], ["no_term_permission", 2, 0]);
    assert.deepEqual([await count("consent_events", O.id), await termOn(O.id)], [0, false]);
  });

  await check("MCP: 한도를 넘으면 고객, 대화, 설문 응답 가져오기가 over_limit 이고 아무것도 쓰지 않는다", async () => {
    const L = await mkSpace("l", A, "free");
    await fill(L.id, 1000, "s");
    const tk = await mcpToken(L, A, ALL);
    const [form] = await ins("forms", { workspace_id: L.id, widget_id: L.site, title: "f" });
    await ins("form_questions", { form_id: form.id, kind: "email", key: "email", label: "이메일", position: 0 });
    const calls: [string, Record<string, unknown>][] = [
      ["import_contacts_csv", { csv: csv(["이름", "이메일"], [["가", "la@example.com"]]) }],
      ["import_conversations_csv", { csv: csv(["Conversation ID", "Customer email", "Sender", "Sent at", "Message"], [["1", "lb@example.com", "customer", "2026-03-01 10:00", "안녕"]]) }],
      ["import_form_responses_csv", { form_id: form.id, csv: csv(["제출 시각", "이메일"], [["2026-03-01 10:00", "lc@example.com"]]) }],
    ];
    for (const [name, args] of calls) {
      const r = await mcp(tk, name, { ...args, dry_run: false });
      assert.deepEqual([r.error, r.body.error, r.body.after, r.body.limit], [true, "over_limit", 1001, 1000], `${name} ${JSON.stringify(r.body)}`);
    }
    assert.deepEqual([await count("contacts", L.id), await count("imports", L.id)], [1000, 0]);
  });
  await check("최근 가져오기: 24시간 안의 것은 모두(멈춘 것 포함), 지난 것은 하나. 되돌린 것은 빼고, 권한이 없으면 주지 않는다", async () => {
    const H = await mkSpace("h", A);
    await join(H, B, ["contact.edit", "term.write"]);
    await join(H, C, ["contact.edit"]);
    const N = await mkUser("n");
    await join(H, N, ["term.write"]);
    const recent = async (u: User) => { const r = await call(u, H, ""); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j.recent; };
    const run = async (p: string, n: number) => { const v = await plan(A, H, many(p, n)); await answer(A, H, v.token, ANS); const r = await apply(A, H, v.token); assert.equal(r.status, 200, JSON.stringify(r.j)); return { token: v.token as string, id: r.j.import_id as string }; };
    assert.deepEqual(await recent(A), []);
    const [o1, o2, done, gone] = [await run("h1", 1), await run("h2", 2), await run("h3", 3), await run("h4", 4)];
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
    for (const [x, h] of [[o1, 50], [o2, 30]] as const) must(await db().from("imports").update({ created_at: hoursAgo(h), applied_at: hoursAgo(h) }).eq("id", x.id).select("id"));
    assert.equal((await call(A, H, "action=undo", { import_id: gone.id })).status, 200);
    const stop = await run("h5", 450); // 첫 조각만 반영하고 멈춘다
    const list = await recent(A);
    assert.deepEqual(list.map((x: any) => [x.import_id, x.status, x.contacts, x.token, x.next, x.total, !!x.undo_until, x.by]), [
      [stop.id, "running", 200, stop.token, 1, 3, true, "a"],
      [done.id, "applied", 3, null, null, null, true, "a"],
      [o2.id, "applied", 2, null, null, null, false, "a"],
    ]);
    assert.equal(Date.parse(list[1].undo_until) - Date.parse(list[1].at), 24 * 3600_000);
    // 동의가 든 것은 term.write 가 없으면 이어서 하거나 되돌릴 수 없다
    assert.deepEqual((await recent(C)).map((x: any) => [x.token, x.undo_until]), [[null, null], [null, null], [null, null]]);
    assert.equal((await call(N, H, "")).status, 403);
    assert.equal((await call(D, H, "")).status === 200, false);
  });

  await check("다시 열기: 올린 사람은 답이 유지된 PlanView 를 받고, 새 파일을 올리면 앞의 것은 버려진다", async () => {
    const P = await mkSpace("reopen", A);
    await join(P, B, ["contact.edit", "term.write"]);
    const v = await plan(A, P, many("p", 2), "&from=set");
    const answered = await answer(A, P, v.token, ANS);
    const open = (await call(A, P, "open=1&kind=contacts")).j.open;
    assert.deepEqual(open.map((o: any) => [o.token, o.from, o.site]), [[v.token, "set", null]]);
    const again = await call(A, P, "action=answer", { token: v.token });
    assert.equal(again.status, 200, JSON.stringify(again.j));
    assert.deepEqual(again.j, answered, "답과 숫자가 그대로다");
    assert.deepEqual([again.j.answers.ad_channel, again.j.answers.no_date, again.j.ready], ["mail", "join", true]);
    assert.equal((await call(B, P, "action=answer", { token: v.token })).status, 404);
    // 다른 사람이 올려도 남고, 올린 사람이 새 파일을 올리면 버려진다
    const vb = await plan(B, P, many("pb", 2));
    const v2 = await plan(A, P, many("p2", 2));
    assert.equal((await call(A, P, "action=answer", { token: v.token })).status, 410);
    assert.deepEqual(await files(P.id), [vb.token, v2.token].flatMap((t) => [`${t}.json`, `${t}.src`]).sort());
    // 읽지 못하는 파일은 앞의 것을 버리지 않는다
    assert.equal((await call(A, P, "action=plan&kind=contacts&name=bad.csv", "foo\r\n1\r\n")).status, 422);
    assert.equal((await call(A, P, "action=answer", { token: v2.token })).status, 200);
  });

  await check("약관 템플릿: 그 사이트의 항목별 동의일 열. 건너뛴 줄 CSV 는 고쳐서 다시 올리면 들어간다", async () => {
    const S = await mkSpace("s", A);
    await join(S, C, ["contact.edit"]);
    const tpl = await call(A, S, `template=contacts&from=term&site=${S.site}`);
    assert.equal(tpl.status, 200);
    const head = String(tpl.j).replace(/^\uFEFF/, "").split("\r\n")[0];
    assert.match(head, /^이름,이메일,휴대폰,[^,]+,이용약관 동의일,이메일 광고성 정보 수신 동의일,문자 광고성 정보 수신 동의일,/);
    const items = must(await db().from("consent_items").select("name,template_key").eq("workspace_id", S.id).eq("widget_id", S.site)) as any[];
    for (const i of items.filter((x) => !/^marketing_/.test(x.template_key ?? ""))) assert.ok(head.includes(`${i.name} 동의일`), `${i.name}: ${head}`);
    assert.equal((await call(C, S, `template=contacts&from=term&site=${S.site}`)).status, 403);
    assert.equal((await call(A, S, `template=contacts&from=term&site=${W.site}`)).status, 400, "다른 워크스페이스의 사이트");

    // 칸이 모자란 줄(2번)과 틀린 휴대폰(3번)은 건너뛴다
    const v = await plan(A, S, "이름,이메일,휴대폰,메모\r\n가,bad-mail\r\n나,na@example.com,12,- 메모\r\n");
    assert.equal(v.numbers.skipped, 2);
    const file = await call(A, S, `skips=${v.token}`);
    const lines = String(file.j).replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);
    assert.equal(lines[0], "이름,이메일,휴대폰,메모,건너뛴 이유");
    assert.equal(lines[1].split(",")[3], "", "칸이 모자라도 이유는 마지막 열이다");
    const fixed = String(file.j).replace("bad-mail", "ga@example.com").replace(",12,", ",+821012345678,");
    const v2 = await plan(A, S, fixed);
    assert.deepEqual([v2.numbers.new, v2.numbers.skipped, v2.ready], [2, 0, true], JSON.stringify(v2));
    const r = await apply(A, S, v2.token);
    assert.deepEqual([r.status, r.j.done], [200, true], JSON.stringify(r.j));
    const rows = must(await db().from("contacts").select("name,memo").eq("workspace_id", S.id).order("name")) as any[];
    assert.deepEqual(rows.map((x) => [x.name, x.memo]), [["가", null], ["나", "- 메모"]]);
  });

  await check("대화: 확인 단계의 숫자와 사이트, 다시 올리기, 되돌리기 미리 보기. MCP 가 콘솔과 같은 수", async () => {
    const V = await mkSpace("v", A);
    const [two] = await ins("widgets", { workspace_id: V.id, key: `k2-${V.slug}`, name: "two" });
    const head = ["Conversation ID", "Customer email", "Sender", "Sent at", "Message"];
    const row = (c: string, m: number, sender = "customer") => [c, `v${c}@example.com`, sender, `2026-03-01 10:0${m}`, `m${c}-${m}`];
    const file = csv(head, [row("1", 0), row("1", 1, "agent"), row("1", 2, "note"), row("1", 3), row("1", 4), row("1", 5), row("2", 0), ["3", "", "customer", "2026-03-01 10:00", "x"]]);
    const preview = async (u: User, q = "") => call(u, V, `action=preview&kind=conversations&name=t.csv${q}`, file);
    const nums = (s: any) => [s.conversations, s.messages, s.contacts_created, s.skipped, s.conversations_existing];

    const p = await preview(A);
    assert.equal(p.status, 200, JSON.stringify(p.j));
    assert.deepEqual(nums(p.j.summary), [2, 7, 2, 1, 0]);
    assert.deepEqual(p.j.summary.first.msgs.map((m: any) => [m.who, m.body, m.note]), [
      ["v1@example.com", "m1-0", false], ["운영자", "m1-1", false], ["메모", "m1-2", true], ["v1@example.com", "m1-3", false], ["v1@example.com", "m1-4", false]]);
    assert.match(p.j.summary.first.msgs[0].at, /^2026\. 3\. 1\. 10:00$/);
    assert.deepEqual([p.j.sites.map((x: any) => x.id), p.j.site], [[V.site, two.id], V.site]);
    assert.deepEqual(p.j.summary.limit.over, false);

    // 사이트 two 만 보는 멤버
    const M = await mkUser("m");
    await join(V, M, ["workspace.settings", "conversation.read.all"]);
    const g = must(await db().from("permission_groups").select("id").eq("workspace_id", V.id).single()) as any;
    must(await db().from("permission_groups").update({ site_scope: "selected" }).eq("id", g.id).select("id"));
    await ins("permission_group_sites", { group_id: g.id, widget_id: two.id, workspace_id: V.id });
    const pm = await preview(M);
    assert.deepEqual([pm.status, pm.j.sites?.map((x: any) => x.id), pm.j.site], [200, [two.id], two.id], JSON.stringify(pm.j));
    assert.equal((await preview(M, `&site=${V.site}`)).status, 403);
    assert.equal((await preview(A, `&site=${crypto.randomUUID()}`)).status, 403);
    const hidden = await mcp(await mcpToken(V, M, ["workspace.settings"]), "import_conversations_csv", { csv: file, site_id: V.site });
    assert.equal(hidden.error, true, JSON.stringify(hidden.body));

    const tk = await mcpToken(V, A, ["workspace.settings", "contact.edit"]);
    const dry = await mcp(tk, "import_conversations_csv", { csv: file, site_id: two.id });
    assert.deepEqual([nums(dry.body), dry.body.site, dry.body.sites.length], [[2, 7, 2, 1, 0], two.id, 2], JSON.stringify(dry.body));
    const done = await mcp(tk, "import_conversations_csv", { csv: file, site_id: two.id, dry_run: false });
    assert.deepEqual([done.error, done.body.applied.conversations], [false, 2], JSON.stringify(done.body));
    const sites = must(await db().from("conversations").select("widget_id").eq("workspace_id", V.id)) as any[];
    assert.deepEqual(sites.map((x) => x.widget_id), [two.id, two.id]);

    // 다시 올리면 콘솔과 MCP 가 같은 수
    const again = await preview(A);
    assert.deepEqual(nums(again.j.summary), [0, 0, 0, 1, 2], JSON.stringify(again.j));
    assert.deepEqual(nums((await mcp(tk, "import_conversations_csv", { csv: file })).body), nums(again.j.summary));

    // 되돌리기 전: 새 메시지가 있는 대화는 남는다
    const conv = must(await db().from("conversations").select("id").eq("workspace_id", V.id).limit(1)) as any[];
    await ins("messages", { workspace_id: V.id, conversation_id: conv[0].id, sender_type: "operator", kind: "message", body: "새 답" });
    const undo = await call(A, V, "action=undo_preview", { import_id: done.body.import_id });
    assert.deepEqual([undo.status, undo.j.remove_conversations, undo.j.keep_conversations], [200, 1, 1], JSON.stringify(undo.j));
    const um = await mcp(tk, "undo_import", { import_id: done.body.import_id, dry_run: true });
    assert.deepEqual([um.body.remove_conversations, um.body.keep_conversations], [1, 1], JSON.stringify(um.body));

    // 설정의 최근 가져오기: 24시간 안의 것은 되돌릴 수 있고, 되돌리면 줄이 사라진다
    const { recentConversationImports } = await import("../src/lib/import");
    const before = await recentConversationImports(V.id);
    assert.deepEqual(before.map((r) => [r.id, r.conversations, !!r.undo_until]), [[done.body.import_id, 2, true]]);
    assert.equal((await call(A, V, "action=undo", { import_id: done.body.import_id })).status, 200);
    assert.deepEqual(await recentConversationImports(V.id), []);

    // 사이트가 없으면 사이트 없이 들어간다
    const Z = await mkSpace("z", A);
    must(await db().from("widgets").delete().eq("id", Z.site).select("id"));
    const z = await mcp(await mcpToken(Z, A, ["workspace.settings"]), "import_conversations_csv", { csv: file, dry_run: false });
    assert.deepEqual([z.error, z.body.sites, z.body.site, z.body.applied?.conversations], [false, [], null, 2], JSON.stringify(z.body));

    // Free 한도를 넘는 새 고객: 미리 보기가 알리고 반영은 over_limit
    const O = await mkSpace("vo", A, "free");
    await ins("contacts", Array.from({ length: 999 }, (_, i) => ({ workspace_id: O.id, source: "quiry", source_id: `vo${i}`, name: `vo${i}` })));
    const po = await call(A, O, "action=preview&kind=conversations&name=t.csv", file);
    assert.deepEqual(po.j.summary.limit, { over: true, after: 1001, max: 1000 }, JSON.stringify(po.j));
    const ao = await apply(A, O, po.j.token);
    assert.deepEqual([ao.status, ao.j.error, ao.j.after, ao.j.limit], [409, "over_limit", 1001, 1000], JSON.stringify(ao.j));
  });
} finally {
  await cleanup();
}
console.log(lib.fail ? `${lib.fail}건 실패` : "모두 통과");
process.exit(lib.fail ? 1 : 0);
