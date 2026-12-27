// 가져오기 콘솔 API(/api/console/[ws]/import)를 실제 앱 서버와 로컬 QA DB 로 시험한다: plan, answer, not_ready, over_limit, 올린 사람만 열기,
// 다른 멤버가 이어서 하기, 약관과 동의 켜기, 되돌리기, 파기, 지금 화면의 preview. 만든 워크스페이스와 계정은 끝에 지운다.
// 실행: scripts/qa-local.sh 의 DB 에 붙인 next dev 를 띄우고(CRON_SECRET 도 준다)
//   CONSOLE_URL=http://127.0.0.1:<포트> SUPABASE_URL=<로컬> SUPABASE_SECRET_KEY=.. SUPABASE_PUBLISHABLE_KEY=.. CRON_SECRET=.. npx -y tsx --conditions=react-server scripts/test-import-console.ts
// CONSOLE_URL 이 없으면 SKIP. 운영에는 절대 돌리지 않는다(주소가 로컬이 아니면 중단).
import assert from "node:assert/strict";

const APP = process.env.CONSOLE_URL ?? "", SB = process.env.SUPABASE_URL ?? "";
if (!APP) { console.log("SKIP test-import-console: CONSOLE_URL 이 없어요"); process.exit(0); }
for (const u of [APP, SB]) if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) throw new Error("로컬에서만 돌린다");

const { db, must } = await import("../src/lib/db");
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
const imp = async (id: string) => must(await db().from("imports").select("*").eq("id", id).single()) as any;
const termOn = async (ws: string) => !!(must(await db().from("workspaces").select("settings").eq("id", ws).single()) as any).settings?.services?.term;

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
    assert.deepEqual(await files(G.id), []);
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
}
console.log(fail ? `${fail}건 실패` : "모두 통과");
process.exit(fail ? 1 : 0);
