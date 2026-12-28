// 요구 a1a7919e(가져오기 1/4)의 `## 확인 기준` 을 파일 올리기부터 DB 결과까지 묶어 본다. 시험 이름의 [확인 n] 은 그 목록의 n번째 항목이다.
// 실제 앱 서버와 로컬 QA DB 에 자기 워크스페이스를 만들어 쓰고 지운다. 운영에는 절대 돌리지 않는다(주소가 로컬이 아니면 중단).
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. npx -y tsx --conditions=react-server scripts/test-import-acceptance.ts
// CONSOLE_URL 이 없으면 SKIP. ONLY=<이름의 일부> 로 골라 돌린다.
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-acceptance: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const lib = await import("./lib-import-e2e");
const { db, must, mkUser, mkSpace, join, call, plan, answer, apply, csv, many, count, ins, mcp, mcpToken, cleanup } = lib;
type User = import("./lib-import-e2e").User;
type Space = import("./lib-import-e2e").Space;
const { rpc } = await import("../src/lib/db");
const { eventHandlers } = await import("../src/lib/handlers");
await import("../src/lib/handlers/register");
const { noticeWorkspace } = await import("../src/lib/consent-result-job");
const { loadPlanTable } = await import("../src/lib/plan-load");

const check = (name: string, f: () => Promise<void>) => (process.env.ONLY && !name.includes(process.env.ONLY) ? Promise.resolve() : lib.check(name, f));
const DAY = 86400_000;
const day = (n: number) => new Date(Date.now() - n * DAY + 9 * 3600_000).toISOString().slice(0, 10); // 한국 날짜, n일 전
const ALL = ["contact.edit", "term.write", "workspace.settings", "form.manage"];
const ANS = { enable_term: "on", ad_channel: "mail", no_date: "join" };
const HEAD = ["이름", "이메일", "광고 수신", "광고 수신에 동의한 날"];
const q = async (t: string, ws: string, cols = "*") => must(await db().from(t).select(cols).eq("workspace_id", ws)) as any[];
const consent = (ws: string, action: string, args: Record<string, unknown>) => rpc<any>("cmd_consent", { p_ws: ws, p_actor: null, p_action: action, p_args: args });

// 파일을 올리고 답해 끝까지 반영한다(콘솔 API)
async function run(u: User, w: Space, file: string, answers: Record<string, unknown> = ANS, query = "") {
  const v = await plan(u, w, file, query);
  const v2 = await answer(u, w, v.token, answers);
  assert.ok(v2.ready, JSON.stringify([v2.questions.map((x: any) => [x.id, x.required, x.answer]), v2.errors, v2.nothing_to_save]));
  let r = await apply(u, w, v.token);
  for (let n = 1; r.status === 200 && !r.j.done; n++) r = await apply(u, w, v.token, n, r.j.import_id);
  assert.deepEqual([r.status, r.j.done], [200, true], JSON.stringify(r.j));
  return { view: v2, id: r.j.import_id as string, counts: r.j.counts };
}
const undo = async (u: User, w: Space, id: string) => { const r = await call(u, w, "action=undo", { import_id: id }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };

const contactOf = async (ws: string, email: string) => {
  const ids = (await q("contact_identities", ws, "contact_id,value")).filter((x) => x.value === email);
  assert.equal(ids.length, 1, `${email} 고객이 하나`);
  return must(await db().from("contacts").select("*").eq("id", ids[0].contact_id).single()) as any;
};
// 그 고객의 지금 동의 상태: {항목 이름: 상태}
const statusOf = async (ws: string, contact: string) => {
  const items = new Map((await q("consent_items", ws)).map((i) => [i.id, i.name]));
  return Object.fromEntries((await q("consents", ws)).filter((c) => c.contact_id === contact).map((c) => [items.get(c.item_id), c.status]));
};
const importedItem = async (ws: string) => ({ id: (await q("consent_events", ws)).find((e) => e.import_id)!.item_id as string });
// 화면에 보이는 지금 상태(지난 이력은 빼고): 고객, 식별값, 메모, 태그, 발송 끄기, 동의 상태, 동의한 사람 수
async function snapshot(ws: string) {
  const [contacts, ids, links, tags, items, consents] = await Promise.all([q("contacts", ws), q("contact_identities", ws), q("contact_tag_links", ws), q("contact_tags", ws), q("consent_items", ws), q("consents", ws)]);
  const item = new Map(items.map((i) => [i.id, i.name])), tag = new Map(tags.map((t) => [t.id, t.name]));
  const people = contacts.filter((c) => !c.deleted_at && !c.merged_into && !c.draft).map((c) => JSON.stringify([
    c.name, c.memo, c.external_id, !!c.send_mail_off_at,
    ids.filter((x) => x.contact_id === c.id).map((x) => x.value).sort(),
    links.filter((x) => x.contact_id === c.id).map((x) => tag.get(x.tag_id)).sort(),
    consents.filter((x) => x.contact_id === c.id).map((x) => `${item.get(x.item_id)}:${x.status}`).sort(),
  ])).sort();
  return { people, granted: new Set(consents.filter((c) => c.status === "granted").map((c) => c.contact_id)).size };
}

// 번호 30: 이벤트 소비자를 그 워크스페이스의 이벤트에 직접 돌리고(워커와 같은 함수), 남은 알림, 발송, 전달 기록을 센다
const seen = new Map<string, number>();
async function consume(ws: string) {
  const events = must(await db().from("events").select("*").eq("workspace_id", ws).gt("id", seen.get(ws) ?? 0).order("id").limit(1000)) as any[];
  for (const e of events) {
    for (const h of eventHandlers) if (h.name !== "trace" && (h.on === "*" || h.on.includes(e.type))) await h.handle(e);
    seen.set(ws, e.id);
  }
  return events.length === 1000 ? consume(ws) : undefined;
}
const sentRecords = async (ws: string) => {
  const notes = await q("notifications", ws, "id");
  const deliveries = notes.length ? (must(await db().from("deliveries").select("id").in("notification_id", notes.map((n) => n.id))) as unknown[]).length : 0;
  return { notifications: notes.length, deliveries, sends: await count("sends", ws), send_recipients: await count("send_recipients", ws), send_deliveries: await count("send_deliveries", ws), consent_notices: await count("consent_notices", ws) };
};
const NOTHING = { notifications: 0, deliveries: 0, sends: 0, send_recipients: 0, send_deliveries: 0, consent_notices: 0 };
// 웹훅(모든 이벤트), 처리 결과 자동 통지, 인증한 발신 도메인
async function armed(w: Space) {
  const events = ["conversation.opened", "message.created", "form.response_submitted", "contact.updated", "send.sent", "contact.send_pref_changed", "contact.attributed"];
  await ins("channel_adapters", { workspace_id: w.id, kind: "webhook", name: "hook", audience: "operator", config: { url: "https://hook.invalid/x", events } });
  const [dom] = await ins("send_mail_domains", { workspace_id: w.id, domain: `${w.slug}.example.com`, status: "verified", verified_at: new Date().toISOString() });
  const settings = { services: { send: true, term: true }, term: { auto_notice: { on: true, by: "qa", at: new Date(Date.now() - 10 * DAY).toISOString() }, result_when: "now" } };
  must(await db().from("workspaces").update({ send_domain_id: dom.id, settings }).eq("id", w.id).select("id"));
  return settings;
}

try {
  const A = await mkUser("a"), C = await mkUser("c");

  await check("[확인 1] 사이트 두 곳에 같은 이름의 항목이 있으면 고른 사이트에만 들어간다", async () => {
    const W = await mkSpace("s1", A);
    const [two] = await ins("widgets", { workspace_id: W.id, key: `k2-${W.slug}`, name: "two", page_slug: `${W.slug}-2` });
    const i1 = (await consent(W.id, "item_create", { site_id: W.site, name: "뉴스레터" })).id, i2 = (await consent(W.id, "item_create", { site_id: two.id, name: "뉴스레터" })).id;
    const file = csv(["이름", "이메일", "동의 항목", "동의 상태", "동의 시각"], [["가", "s1@example.com", "뉴스레터", "granted", day(1)]]);
    await run(A, W, file, { ...ANS, site: two.id });
    const ev = await q("consent_events", W.id);
    assert.deepEqual([ev.length, ev[0].item_id], [1, i2]);
    assert.notEqual(ev[0].item_id, i1);
  });

  await check("[확인 2] 초안만 있는 항목에 가져오면 버전 모름이 된다", async () => {
    const W = await mkSpace("s2", A);
    const item = (await consent(W.id, "item_create", { site_id: W.site, name: "뉴스레터" })).id;
    await consent(W.id, "text_create", { item_id: item, effective_on: "2025-01-01", body: "초안 본문" });
    await run(A, W, csv(["이름", "이메일", "동의 항목", "동의 상태", "동의 시각", "문구 버전"], [["가", "s2@example.com", "뉴스레터", "granted", day(1), "2025-01-01"]]));
    const ev = await q("consent_events", W.id);
    assert.deepEqual([ev.length, ev[0].item_id, ev[0].text_id], [1, item, null], JSON.stringify(ev));
  });

  await check("[확인 3] 같은 파일을 두 번 올리면 두 번째에는 고객, 동의 이력, 메모, 크레딧이 그대로다", async () => {
    const W = await mkSpace("s3", A, "free");
    await ins("credit_buckets", { workspace_id: W.id, kind: "grant", amount: 1000, remaining: 1000 });
    const file = csv(["이름", "이메일", "동의 항목", "동의 상태", "동의 시각", "메모"], [["가", "s3a@example.com", "뉴스레터", "granted", day(30), "첫 메모"], ["나", "s3b@example.com", "뉴스레터", "withdrawn", day(20), "둘 메모"]]);
    await run(A, W, file);
    const state = async () => [await snapshot(W.id), await count("contacts", W.id), await count("consent_events", W.id), await count("credit_ledger", W.id)];
    const first = await state();
    assert.deepEqual([first[1], first[2]], [2, 2]);
    // 새 창의 흐름: 저장할 것이 없다고 알리고 반영하지 않는다
    const v = await plan(A, W, file);
    const v2 = await answer(A, W, v.token, ANS);
    assert.deepEqual([v2.nothing_to_save, v2.ready, v2.numbers.new, v2.numbers.consents_saved, v2.numbers.consents_existing], [true, false, 0, 0, 2], JSON.stringify(v2.numbers)); // 동의 1건과 철회 1건이 이미 있다
    assert.equal((await apply(A, W, v.token)).status, 409);
    // 지금 화면(preview, apply)은 반영까지 간다. DB 함수가 다시 넣지 않아야 한다
    const pv = await call(A, W, `action=preview&kind=contacts&name=t.csv&site=${W.site}`, file);
    assert.equal(pv.status, 200, JSON.stringify(pv.j));
    const done = await apply(A, W, pv.j.token);
    assert.deepEqual([done.status, done.j.done], [200, true], JSON.stringify(done.j));
    assert.deepEqual(await state(), first);
    assert.equal((await contactOf(W.id, "s3a@example.com")).memo, "첫 메모");
  });

  await check("[확인 4] 가져온 동의와 응답의 크레딧은 0이고, API 가 source import 로 적은 동의와 실제 제출은 지금처럼 빠진다", async () => {
    const W = await mkSpace("s4", A, "free");
    await ins("credit_buckets", { workspace_id: W.id, kind: "grant", amount: 1000, remaining: 1000 });
    const [form] = await ins("forms", { workspace_id: W.id, widget_id: W.site, title: "f" });
    await ins("form_questions", { form_id: form.id, kind: "email", key: "email", label: "이메일", position: 0 });
    await run(A, W, csv(HEAD, [["가", "s4@example.com", "Y", day(3)]]));
    // 지금 화면의 설문 응답 가져오기(preview, apply)
    const pv = await call(A, W, `action=preview&kind=form_responses&form_id=${form.id}&name=f.csv`, csv(["제출 시각", "이메일"], [["2026-03-01 10:00", "s4@example.com"], ["2026-03-02 10:00", "s4r@example.com"]]));
    assert.equal(pv.status, 200, JSON.stringify(pv.j));
    const done = await apply(A, W, pv.j.token);
    assert.deepEqual([done.status, done.j.done], [200, true], JSON.stringify(done.j));
    const imported = [...await q("consent_events", W.id), ...await q("form_responses", W.id)];
    assert.deepEqual([imported.length, imported.every((x) => x.deduct_state === "none" && x.import_id), await count("credit_ledger", W.id)], [3, true, 0], JSON.stringify(imported.map((x) => x.deduct_state)));

    const contact = (await contactOf(W.id, "s4@example.com")).id, item = await importedItem(W.id);
    const tk = await mcpToken(W, A, ["term.read", "term.write"]);
    const r = await fetch(`${APP}/api/v1/consents`, { method: "POST", headers: { authorization: `Bearer ${tk}`, "content-type": "application/json" }, body: JSON.stringify({ contact_id: contact, item: item.id, action: "grant", source: "import" }) });
    assert.equal(r.status, 201, await r.text());
    const api = (await q("consent_events", W.id)).filter((e) => !e.import_id);
    assert.deepEqual([api.length, api[0].source, api[0].deduct_state, await count("credit_ledger", W.id)], [1, "import", "paid", 1]);
    const [visitor] = await ins("contacts", { workspace_id: W.id, name: "제출자" });
    const [device] = await ins("devices", { workspace_id: W.id, contact_id: visitor.id });
    await rpc("cmd_form_submit", { p_device: device.id, p_form: form.id, p_answers: { email: "s4live@example.com" }, p_body: "b", p_page_url: null, p_email: "s4live@example.com" });
    const live = (await q("form_responses", W.id)).filter((x) => !x.import_id);
    assert.deepEqual([live.length, live[0].deduct_state], [1, "paid"]);
    assert.ok((await q("credit_ledger", W.id)).some((l) => l.ref_id === live[0].id));
  });

  await check("[확인 5] 자동 통지를 켠 곳에 어제 날짜 동의를 가져와도 통지가 없고, 그 뒤 실제 동의에는 한 번 만든다", async () => {
    const W = await mkSpace("s5", A);
    const settings = await armed(W);
    await run(A, W, csv(HEAD, [["가", "s5@example.com", "Y", day(1)]]));
    await loadPlanTable();
    const notice = () => noticeWorkspace({ id: W.id, plan: "partner", settings }, new Date(Date.now() + 60_000));
    assert.deepEqual(await notice(), { sent: 0, skipped: 0 });
    assert.equal(await count("consent_notices", W.id), 0);
    const contact = (await contactOf(W.id, "s5@example.com")).id, item = await importedItem(W.id);
    await consent(W.id, "grant", { contact_id: contact, item_id: item.id, source: "form" });
    assert.equal((await notice()).sent, 1);
    assert.equal((await notice()).sent, 0);
    assert.equal(await count("consent_notices", W.id), 1);
  });

  await check("[확인 6] 수신 거부한 고객은 파일의 동의 날짜가 이르든 늦든 거부 그대로다", async () => {
    const W = await mkSpace("s6", A);
    await run(A, W, csv(HEAD, [["가", "s6@example.com", "거부", day(100)], ["나", "s6b@example.com", "거부", day(100)]]));
    const r = await run(A, W, csv(HEAD, [["가", "s6@example.com", "Y", day(200)], ["나", "s6b@example.com", "Y", day(1)]]));
    assert.deepEqual([r.view.numbers.opted_out, r.view.numbers.ad_mail], [2, 0], JSON.stringify(r.view.numbers));
    for (const email of ["s6@example.com", "s6b@example.com"]) assert.deepEqual(Object.values(await statusOf(W.id, (await contactOf(W.id, email)).id)), ["withdrawn"], email);
    assert.equal((await q("consent_events", W.id)).filter((e) => e.history_only).length, 2);
  });

  await check("[확인 7] 섞지 않는 세 경우가 모두 건너뛰는 줄로 나온다", async () => {
    const W = await mkSpace("s7", A);
    const head = ["이름", "이메일", "휴대폰", "회원 번호"];
    await run(A, W, csv(head, [["번", "", "", "M1"], ["메", "s7@example.com", "", ""], ["두", "s7two@example.com", "", "M2"], ["폰", "", "010-1111-2222", ""]]));
    const before = await snapshot(W.id);
    const r = await run(A, W, csv(head, [["번", "s7@example.com", "", "M1"], ["두", "s7two@example.com", "", "M3"], ["남", "", "010-1111-2222", ""], ["새", "s7new@example.com", "", ""]]));
    assert.deepEqual([r.view.numbers.skipped, r.view.skipped.map((x: any) => x.row), r.view.numbers.contacts], [3, [2, 3, 4], 1], JSON.stringify(r.view.skipped));
    assert.ok(r.view.skipped.every((x: any) => x.reason));
    // 건너뛴 줄은 있던 고객을 바꾸지 않고, 함께 올린 새 고객 하나만 더해진다
    const after = await snapshot(W.id);
    assert.deepEqual([after.people.length, before.people.every((x) => after.people.includes(x))], [before.people.length + 1, true]);
  });

  await check("[확인 8] 가져오고, 되돌리고, 다시 가져오면 처음과 같은 상태이고 동의한 사람 수도 맞는다", async () => {
    const W = await mkSpace("s8", A);
    await run(A, W, csv(["이름", "이메일", "광고 수신", "광고 수신에 동의한 날", "메모"], [["있", "s8old@example.com", "Y", day(90), "원래 메모"]]));
    const before = await snapshot(W.id);
    const file = csv([...HEAD, "메모", "태그", "회원 번호", "이용약관 동의일"], [
      ["있", "s8old@example.com", "거부", day(10), "덧붙임", "봄", "E1", day(10)],
      ["새", "s8new@example.com", "Y", day(5), "새 메모", "봄", "E2", day(5)],
      ["둘", "s8two@example.com", "Y", day(5), "", "", "", ""]]);
    const first = await run(A, W, file);
    const after = await snapshot(W.id);
    assert.equal(after.granted, 3, JSON.stringify(after));
    assert.notDeepEqual(after, before);
    await undo(A, W, first.id);
    assert.deepEqual(await snapshot(W.id), before, "되돌리면 가져오기 전");
    const second = await run(A, W, file);
    // 가져오기가 만든 약관 항목은 남으므로(번호 27) 두 번째에는 "새로 만드는 약관"만 비어 있다
    assert.deepEqual(second.view.numbers, { ...first.view.numbers, items_new: [] });
    assert.deepEqual(await snapshot(W.id), after, "다시 가져오면 처음과 같다");
  });

  await check("[확인 9] 되돌리기 전에 메일을 받은 고객, 새로 동의한 고객은 남는다", async () => {
    const W = await mkSpace("s9", A);
    const r = await run(A, W, csv(HEAD, [["메", "s9m@example.com", "Y", day(3)], ["동", "s9c@example.com", "Y", day(3)], ["지", "s9x@example.com", "Y", day(3)]]));
    const mailed = (await contactOf(W.id, "s9m@example.com")).id, agreed = (await contactOf(W.id, "s9c@example.com")).id;
    const [send] = await ins("sends", { workspace_id: W.id, status: "sent", widget_id: W.site });
    await ins("send_recipients", { id: crypto.randomUUID().replaceAll("-", "").slice(0, 20), send_id: send.id, workspace_id: W.id, contact_id: mailed, email: "s9m@example.com", status: "sent", sent_at: new Date().toISOString() });
    const item = await importedItem(W.id);
    await consent(W.id, "grant", { contact_id: agreed, item_id: item.id, source: "form" });
    const pv = await call(A, W, "action=undo_preview", { import_id: r.id });
    assert.deepEqual([pv.j.remove_contacts, pv.j.keep_contacts], [1, 2], JSON.stringify(pv.j));
    await undo(A, W, r.id);
    assert.deepEqual((await q("contacts", W.id)).map((c) => c.id).sort(), [mailed, agreed].sort());
    assert.deepEqual(Object.values(await statusOf(W.id, agreed)), ["granted"], "새로 한 동의는 남는다");
    assert.deepEqual(Object.values(await statusOf(W.id, mailed)), [], "가져온 동의는 되돌린다");
  });

  await check("[확인 10] Free 에서 전체 1,000명이면 되고 1,001명이면 시작하지 않는다. Business 는 된다. 동의한 고객만 가져오기로 맞추면 된다", async () => {
    const fill = (ws: string, n: number) => ins("contacts", Array.from({ length: n }, (_, i) => ({ workspace_id: ws, source: "quiry", source_id: `f${i}`, name: `f${i}` })));
    const F = await mkSpace("s10f", A, "free"), B = await mkSpace("s10b", A, "business");
    await fill(F.id, 998); await fill(B.id, 998);
    const three = csv(HEAD, [["가", "t1@example.com", "Y", day(1)], ["나", "t2@example.com", "Y", day(1)], ["다", "t3@example.com", "N", ""]]);
    const v = await plan(A, F, three);
    const v2 = await answer(A, F, v.token, ANS);
    assert.deepEqual([v2.limit.over, v2.limit.after, v2.limit.consented_only], [true, 1001, { contacts: 2, after: 1000 }], JSON.stringify(v2.limit));
    const no = await apply(A, F, v.token);
    assert.deepEqual([no.status, no.j.error, await count("contacts", F.id), await count("imports", F.id)], [409, "over_limit", 998, 0]);
    await run(A, F, three, { ...ANS, consented_only: true });
    assert.equal(await count("contacts", F.id), 1000, "1,000명까지는 된다");
    await run(A, B, three);
    assert.equal(await count("contacts", B.id), 1001);
  });

  await check("[확인 11] 중간에 끊고 이어서 하면 수가 맞다", async () => {
    const W = await mkSpace("s11", A);
    const v = await plan(A, W, many("z", 450));
    const v2 = await answer(A, W, v.token, ANS);
    const first = await apply(A, W, v.token);
    assert.deepEqual([first.j.done, await count("contacts", W.id) < 450], [false, true], JSON.stringify(first.j));
    const [open] = (await call(A, W, "open=1&kind=contacts")).j.open;
    assert.deepEqual([open.import_id, open.next, open.total], [first.j.import_id, 1, 3]);
    assert.equal((await apply(A, W, open.token, 0, open.import_id)).status, 200, "같은 조각을 다시 보낸다");
    for (let n = open.next; n < open.total; n++) assert.equal((await apply(A, W, open.token, n, open.import_id)).status, 200);
    assert.deepEqual([await count("contacts", W.id), await count("consent_events", W.id), await count("imports", W.id)], [v2.numbers.new, v2.numbers.consents_saved, 1]);
    assert.equal(v2.numbers.new, 450);
  });

  await check("[확인 12] term.write 가 없는 사람, 약관과 동의가 꺼진 워크스페이스에서는 고객만 들어간다", async () => {
    const W = await mkSpace("s12", A), off = await mkSpace("s12off", A);
    await join(W, C, ["contact.edit"]);
    const items = await count("consent_items", W.id); // 사이트를 만들면 기본 항목이 생긴다
    const r1 = await run(C, W, many("n", 2), {});
    assert.equal(r1.view.notices[0].code, "no_term_permission");
    const r2 = await run(A, off, many("n", 2), { ...ANS, enable_term: "skip" });
    for (const w of [W, off]) assert.deepEqual([await count("contacts", w.id), await count("consent_events", w.id), await count("consent_items", w.id), await lib.termOn(w.id)], [2, 0, items, false]);
    assert.equal(r2.view.numbers.consents_saved, 0);
  });

  await check("[확인 13] 거부한 고객에게 파일의 동의를 가져온 뒤 되돌리거나 다른 고객과 합쳐도 거부 그대로다", async () => {
    const W = await mkSpace("s13", A);
    await run(A, W, csv(HEAD, [["가", "s13@example.com", "Y", day(300)]]));
    const contact = (await contactOf(W.id, "s13@example.com")).id, item = await importedItem(W.id);
    // 철회를 100일 전으로 둔다. 파일의 동의(어제)가 더 늦어, 이력에서 다시 계산할 때 history_only 를 빼지 않으면 동의로 바뀐다
    await consent(W.id, "withdraw", { contact_id: contact, item_id: item.id, source: "operator", occurred_at: new Date(Date.now() - 100 * DAY).toISOString() });
    const again = csv(HEAD, [["가", "s13@example.com", "Y", day(1)], ["나", "s13other@example.com", "N", ""]]);
    const r = await run(A, W, again);
    const historyOnly = async () => (await q("consent_events", W.id)).filter((e) => e.history_only && !e.undone_at).length;
    assert.deepEqual([await historyOnly(), Object.values(await statusOf(W.id, contact))], [1, ["withdrawn"]]);
    await undo(A, W, r.id);
    assert.deepEqual(Object.values(await statusOf(W.id, contact)), ["withdrawn"], "되돌린 뒤");
    await run(A, W, again);
    const other = (await contactOf(W.id, "s13other@example.com")).id;
    assert.deepEqual([await historyOnly(), await statusOf(W.id, other)], [1, {}]);
    await rpc("cmd_merge_contacts", { p_account: A.id, p_from: contact, p_into: other });
    assert.deepEqual(Object.values(await statusOf(W.id, other)), ["withdrawn"], "합친 뒤");
  });

  await check("[발송 메일 끄기] send_mail 열 없이 메일 끈 시각만 있는 파일도 끈다", async () => {
    const W = await mkSpace("offat1", A), M = await mkSpace("offat2", A);
    const file = csv(["이름", "이메일", "이메일 광고성 정보 수신 동의일", "수신거부일"], [
      ["가", "at-a@example.com", "2026-03-01", "2026-04-02"],
      ["나", "at-b@example.com", "2026-03-01", "-"],
    ]);
    const answers = { enable_term: "on", no_date: "drop", terms: "none" };
    const dry = await mcp(await mcpToken(M, A, ALL), "import_contacts_csv", { csv: file, ...answers, site_id: M.site });
    assert.equal(dry.error, false, JSON.stringify(dry.body));
    const r = await run(A, W, file, answers);
    assert.deepEqual(dry.body.numbers, r.view.numbers);
    assert.deepEqual([r.view.numbers.mail_off, r.view.numbers.ad_mail], [1, 1], JSON.stringify(r.view.numbers));
    const a = await contactOf(W.id, "at-a@example.com"), b = await contactOf(W.id, "at-b@example.com");
    assert.equal(new Date(a.send_mail_off_at).toISOString(), "2026-04-01T15:00:00.000Z");
    assert.equal(b.send_mail_off_at, null);
    assert.deepEqual(await statusOf(W.id, a.id), {});
    assert.deepEqual((await q("consent_events", W.id)).filter((e) => e.contact_id === a.id).map((e) => [e.kind, e.history_only]), [["granted", true]]);
    assert.deepEqual(Object.values(await statusOf(W.id, b.id)), ["granted"]);
  });

  await check("[발송 메일 끄기] 이번에 끄는 고객의 광고 메일 동의는 이력으로만 남고, 문자와 이용약관 동의는 저장한다", async () => {
    const W = await mkSpace("off1", A), M = await mkSpace("off2", A);
    const head = ["이름", "이메일", "이메일 광고성 정보 수신 동의일", "문자 광고성 정보 수신 동의일", "이용약관 동의일", "수신거부"];
    const d = "2026-03-01";
    // old 는 이 가져오기 전에 이미 동의가 저장된 고객이다
    for (const w of [W, M]) await run(A, w, csv(head, [["옛", "off-old@example.com", "2025-01-01", "", "", ""]]));
    // b 는 동의 줄이 먼저, c 는 끄기 줄이 먼저다. 사이의 채움 줄로 두 줄을 반영 묶음(200명) 너머로 벌린다
    const fill = Array.from({ length: 250 }, (_, i) => [`채${i}`, `off-f${i}@example.com`, "", "", "", ""]);
    const file = csv(head, [
      ["가", "off-a@example.com", d, d, d, "Y"],
      ["나", "off-b@example.com", d, "", "", ""],
      ["다", "off-c@example.com", "", "", "", "Y"],
      ...fill,
      ["나", "off-b@example.com", "", "", "", "Y"],
      ["다", "off-c@example.com", d, "", "", ""],
      ["옛", "off-old@example.com", d, "", "", "Y"],
      ["라", "off-e@example.com", d, "", "", ""],
    ]);
    const answers = { enable_term: "on", no_date: "drop", terms: "none" };
    const tk = await mcpToken(M, A, ALL);
    const dry = await mcp(tk, "import_contacts_csv", { csv: file, ...answers, site_id: M.site });
    assert.equal(dry.error, false, JSON.stringify(dry.body));
    const r = await run(A, W, file, answers);
    const n = r.view.numbers;
    assert.deepEqual(dry.body.numbers, n);
    assert.deepEqual([n.ad_mail, n.ad_sms, n.terms, n.opted_out, n.mail_off], [1, 1, 1, 0, 4], JSON.stringify(n));
    const granted = async (email: string) => Object.keys(await statusOf(W.id, (await contactOf(W.id, email)).id)).sort();
    const check = async (label: string) => {
      assert.deepEqual(await granted("off-a@example.com"), ["문자 광고성 정보 수신", "이용약관"], label);
      assert.deepEqual(await granted("off-b@example.com"), [], label);
      assert.deepEqual(await granted("off-c@example.com"), [], label);
      assert.deepEqual(await granted("off-e@example.com"), ["이메일 광고성 정보 수신"], label);
      assert.deepEqual(await granted("off-old@example.com"), ["이메일 광고성 정보 수신"], `${label}: 전부터 있던 동의`);
      // a, b, c 의 새 동의 셋과 old 의 더 늦은 날짜 하나
      assert.equal((await q("consent_events", W.id)).filter((e) => e.history_only && !e.undone_at).length, 4, label);
    };
    await check("반영");
    assert.equal(r.counts.consents_saved, n.consents_saved, "저장한 동의 수");
    await undo(A, W, r.id);
    await run(A, W, file, answers);
    await check("되돌리고 다시 가져온 뒤");
    const a = (await contactOf(W.id, "off-a@example.com")).id, f = (await contactOf(W.id, "off-f0@example.com")).id;
    await rpc("cmd_merge_contacts", { p_account: A.id, p_from: a, p_into: f });
    assert.deepEqual(Object.keys(await statusOf(W.id, f)).sort(), ["문자 광고성 정보 수신", "이용약관"], "합친 뒤");

    // 스티비 파일을 수신 거부한 사람의 것으로 답한 경우
    const S = await mkSpace("off3", A);
    const s = await run(A, S, csv(["이메일 주소", "광고성 정보 수신 동의", "광고성 정보 수신동의일", "광고성 정보 수신거부일", "구독일", "마지막 업데이트일"], [["off-st@example.com", "동의함", d, "", "", d]]), { ...ANS, stibee_mail: "off" });
    assert.deepEqual([s.view.numbers.ad_mail, s.view.numbers.opted_out, s.view.numbers.mail_off, s.view.numbers.consents_saved], [0, 0, 1, 1], JSON.stringify(s.view.numbers));
    assert.deepEqual(await statusOf(S.id, (await contactOf(S.id, "off-st@example.com")).id), {});
    assert.deepEqual((await q("consent_events", S.id)).map((e) => [e.kind, e.history_only]), [["granted", true]]);
  });

  await check("[확인 14] 이미 쓰는 이용약관이 있으면 문구를 붙여넣어도 공개 약관 화면의 문구가 그대로다", async () => {
    const W = await mkSpace("s14", A);
    const item = (await consent(W.id, "item_create", { site_id: W.site, name: "이용약관" })).id;
    const text = (await consent(W.id, "text_create", { item_id: item, effective_on: "2025-06-01", body: "지금 쓰는 약관 본문" })).id;
    await consent(W.id, "text_publish", { text_id: text, deploy_note: "qa" });
    const settings = { services: { term: true } };
    must(await db().from("workspaces").update({ settings }).eq("id", W.id).select("id"));
    const view = async () => {
      const api = await (await fetch(`${APP}/api/v1/terms/${item}?t=${Math.random()}`, { cache: "no-store" })).json();
      const page = await fetch(`${APP}/term/p/${W.slug}/${item}`, { cache: "no-store" });
      const html = await page.text();
      return [api.current?.text_id, page.status, html.includes("지금 쓰는 약관 본문"), html.includes("옮겨온 옛 약관 본문")];
    };
    assert.deepEqual(await view(), [text, 200, true, false]);
    const file = csv(["이름", "이메일", "이용약관 동의일"], [["가", "s14@example.com", "2025-03-01"]]);
    await run(A, W, file, { terms: "text", terms_texts: [{ body: "옮겨온 옛 약관 본문", effective_on: "2025-01-01" }] });
    assert.equal(await count("consent_texts", W.id), 2);
    assert.deepEqual(await view(), [text, 200, true, false]);
  });

  await check("[확인 15] \"수신거부: Y\" 파일을 가져오면 발송 메일을 받지 않고, 웹훅은 나가지 않는다", async () => {
    const W = await mkSpace("s15", A);
    await armed(W);
    await run(A, W, csv(["이름", "이메일", "수신거부"], [["가", "s15@example.com", "Y"], ["나", "s15b@example.com", "N"]]), { site: W.site });
    const off = await contactOf(W.id, "s15@example.com");
    assert.ok(off.send_mail_off_at);
    assert.equal((await contactOf(W.id, "s15b@example.com")).send_mail_off_at, null);
    await consume(W.id);
    assert.deepEqual(await sentRecords(W.id), NOTHING);
  });

  await check("[확인 16] credits_unlock 뒤에도 가져온 동의의 크레딧은 0이다", async () => {
    const W = await mkSpace("s16", A, "free");
    const [bucket] = await ins("credit_buckets", { workspace_id: W.id, kind: "grant", amount: 1000, remaining: 0 });
    await run(A, W, csv(HEAD, [["가", "s16@example.com", "Y", day(3)]]));
    const contact = (await contactOf(W.id, "s16@example.com")).id, item = await importedItem(W.id);
    await consent(W.id, "grant", { contact_id: contact, item_id: item.id, source: "form" }); // 잔액이 없어 잠긴다
    const before = await q("consent_events", W.id);
    assert.deepEqual(before.map((e) => [!!e.import_id, e.deduct_state]).sort(), [[false, "pending"], [true, "none"]]);
    must(await db().from("credit_buckets").update({ remaining: 1000 }).eq("id", bucket.id).select("id"));
    await rpc("credits_unlock", { p_ws: W.id });
    const events = await q("consent_events", W.id), ledger = await q("credit_ledger", W.id);
    assert.deepEqual(events.map((e) => [!!e.import_id, e.deduct_state]).sort(), [[false, "paid"], [true, "none"]], "잠긴 실제 동의만 뺀다");
    const imported = events.find((e) => e.import_id)!;
    assert.ok(ledger.length === 1 && ledger[0].ref_id !== String(imported.id), JSON.stringify(ledger));
  });

  await check("[확인 17] 상태가 빈 대화는 종료로 들어간다", async () => {
    const W = await mkSpace("s17", A);
    const pv = await call(A, W, "action=preview&kind=conversations&name=c.csv", csv(["Conversation ID", "Customer email", "Sender", "Sent at", "Message", "Status"], [["1", "s17@example.com", "customer", "2026-03-01 10:00", "안녕", ""]]));
    assert.equal(pv.status, 200, JSON.stringify(pv.j));
    const r = await apply(A, W, pv.j.token);
    assert.deepEqual([r.status, r.j.done, r.j.counts.conversations], [200, true, 1], JSON.stringify(r.j));
    assert.deepEqual((await q("conversations", W.id)).map((c) => c.status), ["closed"]);
  });

  // ---- 콘솔 API, MCP, DB 의 수 ----
  await check("[콘솔, MCP] 같은 파일과 같은 답에 같은 수를 돌려주고, 반영한 뒤 DB 에서 센 수와 같다", async () => {
    const make = async (name: string) => {
      const w = await mkSpace(name, A);
      // 있던 고객 둘: 하나는 거부해 둔다(전에 거부), 하나는 같은 동의가 이미 있다
      await run(A, w, csv(HEAD, [["옛", "cm-old@example.com", "거부", "2026-01-01"], ["있", "cm-have@example.com", "Y", "2026-02-01"]]));
      return w;
    };
    const file = csv(["이름", "이메일", "광고 수신", "광고 수신에 동의한 날", "이용약관 동의일", "태그", "수신거부", "참여 동기"], [
      ["가", "cm-a@example.com", "Y", "2026-03-01", "2026-03-01", "봄", "N", "궁금"],
      ["나", "cm-b@example.com", "N", "", "", "가을", "Y", ""],
      ["옛", "cm-old@example.com", "Y", "2026-04-01", "", "", "", ""],
      ["있", "cm-have@example.com", "Y", "2026-02-01", "", "", "", ""],
      ["틀", "bad", "Y", "2026-03-01", "", "", "", ""]]);
    const answers = { enable_term: "on", ad_channel: "mail", no_date: "join", terms: "text", terms_texts: [{ body: "약관", effective_on: "2025-01-01" }], extra: { "참여 동기": "field" } };
    const W = await make("cm1"), M = await make("cm2");
    const seen = async (w: Space) => ({
      contacts: (await q("contacts", w.id)).length, events: (await q("consent_events", w.id)).length, items: await count("consent_items", w.id), texts: await count("consent_texts", w.id),
      tags: await count("contact_tags", w.id), fields: await count("contact_field_defs", w.id),
    });
    const [b1, b2] = [await seen(W), await seen(M)];
    assert.deepEqual(b1, b2);

    const con = await run(A, W, file, answers);
    const tk = await mcpToken(M, A, ALL);
    const { extra, ...rest } = answers;
    const args = { csv: file, ...rest, extra_columns: extra, site_id: M.site };
    const dry = await mcp(tk, "import_contacts_csv", args);
    assert.equal(dry.error, false, JSON.stringify(dry.body));
    assert.deepEqual(dry.body.numbers, con.view.numbers);
    const done = await mcp(tk, "import_contacts_csv", { ...args, dry_run: false });
    assert.equal(done.error, false, JSON.stringify(done.body));
    for (const k of ["contacts_new", "consents_saved", "consents_existing", "items_created", "texts_created", "skipped"]) assert.equal(done.body.applied[k] ?? 0, con.counts[k] ?? 0, k);

    const n = con.view.numbers;
    for (const [w, before] of [[W, b1], [M, b2]] as const) {
      const now = await seen(w);
      const links = await q("import_contacts", w.id).catch(() => null);
      const ids = links ?? (must(await db().from("import_contacts").select("contact_id,import_id").in("import_id", (await q("imports", w.id, "id")).map((i) => i.id))) as any[]);
      const last = (await q("imports", w.id)).sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1)!;
      assert.equal(ids.filter((x) => x.import_id === last.id).length, n.contacts, "가져온 고객");
      assert.equal(now.contacts - before.contacts, n.new, "새 고객");
      assert.equal(n.contacts - n.new, n.existing);
      assert.equal(now.contacts, n.total_after, "가져온 뒤 전체");
      assert.equal(now.events - before.events - n.mail_off * 0, n.consents_saved, "저장한 동의");
      assert.equal(now.items - before.items, n.items_new.length, "새 약관");
      assert.equal(now.texts - before.texts, n.texts_new, "새 문구");
      assert.equal(now.tags - before.tags, n.tags_new, "새 태그");
      assert.equal(now.fields - before.fields, n.fields_new.length, "새 추가 필드");
      const contacts = await q("contacts", w.id), items = await q("consent_items", w.id), consents = await q("consents", w.id);
      assert.equal(contacts.filter((c) => c.send_mail_off_at).length, n.mail_off, "발송 메일 안 받음");
      const ad = items.find((i) => i.template_key === "marketing_email")!.id, terms = items.find((i) => i.name === "이용약관")!.id;
      assert.equal(consents.filter((c) => c.item_id === ad && c.status === "granted").length, n.ad_mail, "광고 메일 받는 고객");
      assert.equal(consents.filter((c) => c.item_id === terms && c.status === "granted").length, n.terms, "이용약관 동의");
      assert.equal((await q("consent_events", w.id)).filter((e) => e.history_only).length, n.opted_out, "전에 거부한 고객");
    }
    assert.deepEqual([n.new, n.existing, n.skipped, n.opted_out, n.consents_existing], [2, 2, 1, 1, 1], JSON.stringify(n));
  });

  await check("[번호 14] 거부한 날을 읽을 수 없어도 거부로 저장하고, 모르는 수신거부 값은 고객만 가져오고 이유를 준다", async () => {
    const W = await mkSpace("n14", A);
    await run(A, W, csv(["이름", "이메일"], [["옛", "n14-old@example.com"], ["켬", "n14-keep@example.com"]]));
    const since = Date.now() - 60_000; // DB 와 시험 기계의 시계 차이
    const offNow = async (email: string) => {
      const at = Date.parse((await contactOf(W.id, email)).send_mail_off_at);
      assert.ok(at >= since && at <= Date.now() + 60_000, `${email}: 가져온 시각 ${at}`);
    };
    const file = csv(["이름", "이메일", "수신거부", "수신거부일"], [
      ["옛", "n14-old@example.com", "Y", "어제쯤"], ["새", "n14-new@example.com", "Y", "어제쯤"],
      ["켬", "n14-keep@example.com", "모름", ""], ["모", "n14-unknown@example.com", "모름", ""]]);
    const r = await run(A, W, file);
    assert.deepEqual(r.view.skipped, []);
    assert.deepEqual(r.view.unread.map((u: any) => u.row), [4, 5]);
    assert.match(r.view.unread[0].reason, /모름/);
    await offNow("n14-old@example.com");
    await offNow("n14-new@example.com");
    for (const e of ["n14-keep@example.com", "n14-unknown@example.com"]) assert.equal((await contactOf(W.id, e)).send_mail_off_at, null, e);
    const res = await lib.result(A, W, r.id);
    assert.deepEqual(res.rows.map((x) => /모름/.test(x[2])), [false, false, true, true], JSON.stringify(res.rows));

    // 지금 화면의 preview 도 고객을 가져오는 줄로 이유를 보인다
    const pv = await call(A, W, "action=preview&kind=contacts&name=t.csv", csv(["이름", "이메일", "수신거부"], [["화", "n14-pv@example.com", "모름"]]));
    assert.equal(pv.status, 200, JSON.stringify(pv.j));
    assert.deepEqual([pv.j.summary.new, pv.j.skips.map((k: any) => [k.row, /모름/.test(k.reason)])], [1, [[2, true]]]);

    // 스티비 구독자 파일에 stibee_mail 을 off 로 답한 경우
    const stibee = csv(["이메일 주소", "광고성 정보 수신 동의", "광고성 정보 수신동의일", "광고성 정보 수신거부일", "구독일", "마지막 업데이트일"], [["n14-st@example.com", "", "", "", "", "어제쯤"]]);
    const s = await run(A, W, stibee, { ...ANS, stibee_mail: "off" });
    assert.deepEqual(s.view.skipped, []);
    await offNow("n14-st@example.com");
  });

  await check("[수신 거부 파일] 콘솔과 MCP dry_run 모두 광고 메일 받는 고객은 0명이고 발송 메일 안 받는 고객은 그대로다", async () => {
    const W = await mkSpace("stoff", A);
    const file = csv(["이메일 주소", "이름", "회사", "그룹", "광고성 정보 수신 동의", "광고성 정보 수신동의일", "구독 해지 사유", "추가 경로", "구독일", "마지막 업데이트일"],
      [1, 2, 3, 4].map((i) => [`stoff${i}@example.com`, `고객${i}`, "", "뉴스레터", i < 3 ? "동의함" : "", i < 3 ? "2026-03-01" : "", "", "", "2026-01-02", "2026-04-01"]));
    const tk = await mcpToken(W, A, ALL);
    for (const [stibee_mail, want] of [["on", [2, 0]], ["off", [0, 4]]] as const) {
      const con = await answer(A, W, (await plan(A, W, file, "")).token, { ...ANS, stibee_mail });
      const dry = await mcp(tk, "import_contacts_csv", { csv: file, ...ANS, stibee_mail, site_id: W.site });
      assert.deepEqual([con.numbers.ad_mail, con.numbers.mail_off], want, stibee_mail);
      assert.deepEqual(dry.body.numbers, con.numbers);
    }
  });

  await check("[철회 낱말] 수신거부 열의 거부함, 철회 같은 값은 발송 메일을 끄고, 동의안함, 미동의, 모름은 바꾸지 않는다", async () => {
    const W = await mkSpace("wd", A);
    const off = ["거부함", "철회", "철회함", "withdrawn", "withdraw", "revoked", "revoke"], keep = ["동의안함", "미동의", "모름"];
    const rows = [...off, ...keep].map((v, i) => [`w${i}`, `wd${i}@example.com`, v]);
    await run(A, W, csv(["이름", "이메일"], rows.map((r) => r.slice(0, 2)))); // 이미 메일을 받던 고객
    const r = await run(A, W, csv(["이름", "이메일", "수신거부"], rows));
    assert.deepEqual(r.view.skipped, []);
    assert.deepEqual(r.view.unread.map((u: any) => u.row), keep.map((_, i) => off.length + i + 2));
    for (const [i, u] of r.view.unread.entries()) assert.ok(u.reason.includes(keep[i]), u.reason);
    for (const [i, [, email, v]] of rows.entries()) assert.equal(!!(await contactOf(W.id, email)).send_mail_off_at, i < off.length, v);
  });

  // ---- 번호 30 ----
  await check("[번호 30] 가져오기, 되돌리기, 다시 가져오기 동안 알림, 발송, 웹훅 전달 기록이 0건이다", async () => {
    const W = await mkSpace("s30", A);
    const settings = await armed(W);
    await loadPlanTable();
    await run(A, W, csv(HEAD, [["옛", "n-old@example.com", "Y", day(200)]]));
    const file = csv([...HEAD, "수신거부", "태그", "메모", "회원 번호"], [
      ["옛", "n-old@example.com", "거부", day(5), "Y", "봄", "덧붙임", "N1"],
      ["새", "n-a@example.com", "Y", day(1), "N", "봄", "", ""],
      ["둘", "n-b@example.com", "Y", day(1), "Y", "", "", ""]]);
    const step = async (what: string) => {
      await consume(W.id);
      await noticeWorkspace({ id: W.id, plan: "partner", settings }, new Date(Date.now() + 60_000));
      assert.deepEqual(await sentRecords(W.id), NOTHING, what);
    };
    const first = await run(A, W, file);
    await step("가져오기");
    await undo(A, W, first.id);
    await step("되돌리기");
    await run(A, W, file);
    await step("다시 가져오기");
    // 시험이 기록을 볼 수 있는지 확인: 가져오기가 아닌 변경은 웹훅 전달 기록이 남는다
    const contact = (await contactOf(W.id, "n-a@example.com")).id;
    await rpc("emit_event", { p_ws: W.id, p_type: "contact.send_pref_changed", p_agg_type: "contact", p_agg_id: contact, p_actor: { type: "operator" }, p_payload: { contact_id: contact, off: true, channel: "mail", via: "operator" } });
    await consume(W.id);
    const sent = await sentRecords(W.id);
    assert.deepEqual([sent.notifications, sent.deliveries], [1, 1], JSON.stringify(sent));
  });
} finally {
  await cleanup();
}
console.log(lib.fail ? `${lib.fail}건 실패` : "모두 통과");
process.exit(lib.fail ? 1 : 0);
