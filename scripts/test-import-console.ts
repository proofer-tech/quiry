// 가져오기 콘솔 API(/api/console/[ws]/import)를 실제 앱 서버와 로컬 QA DB 로 시험한다: plan, answer, not_ready, over_limit, 올린 사람만 열기,
// 다른 멤버가 이어서 하기, 약관과 동의 켜기, 되돌리기, 파기, 지금 화면의 preview. MCP 가져오기(/api/mcp)가 콘솔과 같은 질문과 숫자를 내는지,
// questions_left, over_limit, 되돌리기 미리 보기도 본다. 만든 워크스페이스와 계정은 끝에 지운다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고(CRON_SECRET 도 준다)
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. CRON_SECRET=.. npx -y tsx --conditions=react-server scripts/test-import-console.ts
// CONSOLE_URL 이 없으면 SKIP. 운영에는 절대 돌리지 않는다(주소가 로컬이 아니면 중단).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-console: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const { db, must } = await import("../src/lib/db");
const { parseCsv } = await import("../src/lib/import-csv");
const ins = async (t: string, row: Record<string, unknown> | Record<string, unknown>[]) => must(await db().from(t).insert(row).select("*")) as any[];
let fail = 0;
const check = (name: string, f: () => Promise<void>) => f().then(() => console.log("PASS", name), (e) => { fail++; console.log("FAIL", name, e instanceof Error ? e.message : e); });

const tag = `imc-${Date.now().toString(36)}`;
const users: string[] = [], spaces: string[] = [];
async function mkUser(name: string) {
  const email = `${tag}-${name}@example.com`, password = `pw-${crypto.randomUUID()}`;
  const u = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  must(await db().from("accounts").upsert({ id: u.data.user.id, email, name }).select("id"));
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const session = await r.json();
  assert.ok(session.access_token, JSON.stringify(session));
  return { id: u.data.user.id, email, password, cookie: `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` };
}
type User = Awaited<ReturnType<typeof mkUser>>;
async function mkSpace(name: string, owner: User, plan = "partner") {
  const slug = `${tag}-${name}`;
  const [w] = await ins("workspaces", { slug, name: slug, owner_account_id: owner.id, plan });
  spaces.push(w.id);
  await ins("memberships", { workspace_id: w.id, account_id: owner.id, status: "active" });
  const [site] = await ins("widgets", { workspace_id: w.id, key: `k-${slug}`, name: "site", page_slug: slug });
  return { id: w.id as string, slug, site: site.id as string };
}
type Space = Awaited<ReturnType<typeof mkSpace>>;
async function join(w: Space, u: User, keys: string[]) {
  await ins("memberships", { workspace_id: w.id, account_id: u.id, status: "active" });
  const [g] = await ins("permission_groups", { workspace_id: w.id, name: `g-${u.id.slice(0, 8)}` });
  await ins("permission_group_items", keys.map((permission_key) => ({ group_id: g.id, permission_key })));
  await ins("membership_groups", { workspace_id: w.id, account_id: u.id, group_id: g.id });
}

async function call(u: User, w: Space, query: string, body?: unknown) {
  const raw = typeof body === "string";
  const r = await fetch(`${APP}/api/console/${w.slug}/import?${query}`, {
    method: body === undefined ? "GET" : "POST", redirect: "manual",
    headers: { cookie: u.cookie, ...(body === undefined || raw ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch { j = text; }
  return { status: r.status, j };
}
const plan = async (u: User, w: Space, csv: string, q = "") => {
  const r = await call(u, w, `action=plan&kind=contacts&name=t.csv${q}`, csv);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j;
};
const answer = async (u: User, w: Space, token: string, answers: unknown) => {
  const r = await call(u, w, "action=answer", { token, answers });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j;
};
const apply = (u: User, w: Space, token: string, n = 0, import_id: string | null = null) => call(u, w, "action=apply", { token, n, import_id });

const csv = (head: string[], rows: string[][]) => [head, ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n";
const many = (p: string, n: number) => csv(["이름", "이메일", "가입일", "광고 수신"], Array.from({ length: n }, (_, i) => [`${p}${i}`, `${p}${i}@example.com`, "2026-03-01", "Y"]));
const count = async (t: string, ws: string) => (await db().from(t).select("*", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;
const files = async (ws: string) => ((await db().storage.from("attachments").list(`${ws}/imports`)).data ?? []).map((f) => f.name).sort();
// 결과 CSV: {status, bom, rows: [줄 번호, 결과, 이유, 저장한 동의, 이메일 또는 휴대폰]}
async function result(u: User, w: Space, id: string) {
  const r = await fetch(`${APP}/api/console/${w.slug}/import?result=${id}`, { headers: { cookie: u.cookie }, redirect: "manual" });
  const bytes = new Uint8Array(await r.arrayBuffer());
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const rows = r.status === 200 ? parseCsv(new TextDecoder().decode(bytes)).filter((x) => x.length > 1) : [];
  return { status: r.status, bom, head: rows[0], rows: rows.slice(1) };
}
const tally = (rows: string[][]) => {
  const one = (v: string) => rows.filter((x) => x[1] === v && !x[2].includes("번 줄과 같은 고객")).length;
  return { new: one("새 고객"), existing: one("이미 있는 고객"), skipped: rows.filter((x) => x[1] === "건너뜀").length, consents: rows.flatMap((x) => (x[3] ? x[3].split(" / ") : [])).filter((x) => !x.endsWith("(거부)")).length };
};
const imp = async (id: string) => must(await db().from("imports").select("*").eq("id", id).single()) as any;
const termOn = async (ws: string) => !!(must(await db().from("workspaces").select("settings").eq("id", ws).single()) as any).settings?.services?.term;

// 로컬 QA DB 는 스키마만 떠 와서 권한 목록 일부가 비어 있다. MCP 토큰은 목록에 있는 키만 갖는다. 넣은 것만 끝에 지운다
const catalog = must(await db().from("permissions").upsert(
  [{ key: "workspace.settings", area: "workspace", description: "test", scope: "workspace" }, { key: "form.manage", area: "form", description: "test", scope: "site" }],
  { onConflict: "key", ignoreDuplicates: true },
).select("key")) as { key: string }[];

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
    await answer(A, W, v.token, ANS);
    const first = await apply(A, W, v.token);
    assert.deepEqual([first.status, first.j.done, first.j.total], [200, false, 3], JSON.stringify(first.j));
    const again = await apply(A, W, v.token); // 응답을 못 받고 0번을 다시 보낸 경우
    assert.equal(again.j.import_id, first.j.import_id, "새 가져오기를 또 만들지 않는다");
    assert.equal((await call(A, W, "action=answer", { token: v.token, answers: ANS })).status, 409, "시작한 계획은 바꾸지 않는다");
    const cOpen = (await call(C, W, "open=1&kind=contacts")).j.open;
    assert.ok(!cOpen.some((o: any) => o.token === v.token), "term.write 가 없으면 동의가 든 가져오기는 보이지 않는다");
    assert.equal((await apply(C, W, v.token, 1, first.j.import_id)).status, 403);
    const o = (await call(B, W, "open=1&kind=contacts")).j.open.find((x: any) => x.token === v.token);
    assert.deepEqual([o.import_id, o.next, o.total, o.by, o.file_name], [first.j.import_id, 1, 3, "a", "t.csv"]);
    assert.equal((await apply(D, X, v.token, 1, first.j.import_id)).status, 410);
    assert.equal((await apply(B, W, v.token, 1, first.j.import_id)).status, 200);
    const last = await apply(B, W, v.token, 2, first.j.import_id);
    assert.deepEqual([last.j.done, last.j.counts.contacts_new, last.j.counts.consents_saved], [true, 450, 450], JSON.stringify(last.j));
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
  const mcpToken = async (w: Space, u: User, keys: string[]) => {
    const token = `qry_${crypto.randomUUID()}`;
    await ins("api_tokens", { workspace_id: w.id, name: "t", token_hash: createHash("sha256").update(token).digest("hex"), permission_keys: keys, created_by: u.id });
    return token;
  };
  const mcp = async (token: string, name: string, args: Record<string, unknown>) => {
    const r = await fetch(`${APP}/api/mcp`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await r.text();
    const msg = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    const res = msg.result;
    assert.ok(res, text);
    let body: any = res.content[0].text;
    try { body = JSON.parse(body); } catch { /* 사람용 문구 */ }
    return { error: !!res.isError, body };
  };
  const ALL = ["contact.edit", "term.write", "workspace.settings", "form.manage"];
  const state = async (ws: string) => [await count("contacts", ws), await count("imports", ws), await count("consent_events", ws), await count("consent_items", ws), await termOn(ws)];
  // 콘솔은 token, expires_at 을, MCP 는 dry_run 을 더 준다. 파일 이름은 MCP 가 받지 않는다
  const same = ({ token, expires_at, dry_run, ...v }: any) => ({ ...v, file: { ...v.file, name: "" } });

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
    assert.deepEqual(left.body.questions.map((q: any) => q.id), ["enable_term", "ad_channel", "no_date", "extra:참여 동기"].filter((id) => first.questions.some((q: any) => q.id === id)));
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
} finally {
  for (const id of spaces) {
    for (;;) { // 고객이 많으면 한 번에 지울 때 statement timeout 에 걸려 나눠 지운다
      const rows = must(await db().from("contacts").select("id").eq("workspace_id", id).limit(100)) as { id: string }[];
      if (!rows.length) break;
      const r = await db().from("contacts").delete().in("id", rows.map((x) => x.id));
      if (r.error) { console.log("cleanup", r.error.message); break; }
    }
    const names = await files(id);
    if (names.length) await db().storage.from("attachments").remove(names.map((n) => `${id}/imports/${n}`));
    const r = await db().from("workspaces").delete().eq("id", id);
    if (r.error) console.log("cleanup", r.error.message);
  }
  for (const id of users) await db().auth.admin.deleteUser(id);
  if (catalog.length) await db().from("permissions").delete().in("key", catalog.map((x) => x.key));
}
console.log(fail ? `${fail}건 실패` : "모두 통과");
process.exit(fail ? 1 : 0);
