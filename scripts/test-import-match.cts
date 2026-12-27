// 고객 맞추기 시험: 찾는 순서, 섞지 않는 세 경우(기존 고객, 같은 파일의 앞줄), 빈칸만 채우기, c_same, 다시 올리기, 지운 고객, 빈 상태의 대화.
// DB 불필요(메모리 가짜 PostgREST). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-match.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", F = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const tables: Record<string, Row[]> = {
  widgets: [], contact_tags: [], contact_tag_links: [], contact_sites: [], memberships: [],
  contact_field_defs: [{ id: F, name: "직책", kind: "text", options: null, position: 0, created_at: "2026-01-01", deleted_at: null }],
  contact_field_values: [{ contact_id: A, field_id: F, value: "개발자" }],
  contacts: [
    { id: A, name: "김하나", memo: "m0", external_id: "m-1" },
    { id: B, name: null, memo: null, external_id: null },
  ],
  contact_identities: [
    { contact_id: A, kind: "email", value: "a@x.co" }, { contact_id: A, kind: "phone", value: "+821011112222" },
    { contact_id: B, kind: "email", value: "b@x.co" },
  ],
  workspaces: [{ id: "w", plan: "partner" }],
};
const seen: URL[] = [];
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); seen.push(u);
  let rows = tables[u.pathname.split("/").pop()!] ?? [];
  if (u.searchParams.get("send_mail_off_at") === "not.is.null") rows = rows.filter((r) => r.send_mail_off_at);
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(rows));
});

// 반영 흉내: 계획의 작업을 표에 옮긴다(다시 올리기 시험용)
let n = 0;
function apply(ops: Row[]) {
  for (const o of ops) {
    if (o.t === "c_same") continue;
    const id = o.t === "c_new" ? `0000000${++n}-0000-0000-0000-000000000000` : o.id;
    let c = tables.contacts.find((x) => x.id === id);
    if (!c) tables.contacts.push((c = { id, name: null, memo: null, external_id: null }));
    for (const k of ["name", "memo", "external_id"]) if (o[k]) c[k] = o[k];
    for (const [kind, vals] of [["email", o.emails], ["phone", o.phones]] as const) for (const value of vals) tables.contact_identities.push({ contact_id: id, kind, value });
    for (const [field_id, value] of Object.entries(o.fields ?? {})) tables.contact_field_values.push({ contact_id: id, field_id, value });
  }
}

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { buildPlan, isFail } = await import("../src/lib/import");
  const run = async (lines: string[], kind: "contacts" | "conversations" = "contacts") => {
    const p = await buildPlan("w", kind, lines.join("\r\n"), "ko", "t.csv", "Asia/Seoul", {});
    assert.ok(!isFail(p));
    return { p, ops: p.chunks.flat() as Row[], why: new Map(p.skips.map((s) => [s.row, s.reason])) };
  };
  const HEAD = "회원 ID,이름,이메일,휴대폰,메모,직책";

  // 섞지 않는 세 경우: 기존 고객
  let r = await run([HEAD,
    "m-1,김하나,b@x.co,,,",          // 2: 회원 번호는 A, 이메일은 B
    "m-9,김하나,a@x.co,,,",          // 3: 이메일은 A, 회원 번호가 다름
    ",박둘,,010-1111-2222,,",        // 4: 휴대폰만 같고 이름이 다름
  ]);
  assert.equal(r.ops.length, 0);
  assert.match(r.why.get(2)!, /서로 다른 고객/);
  assert.match(r.why.get(3)!, /회원 번호가 달라요/);
  assert.match(r.why.get(4)!, /이름이 달라요/);

  // 섞지 않는 세 경우: 같은 파일의 앞줄
  r = await run([HEAD,
    "n-1,하늘,c@x.co,010-3333-4444,,",
    "n-2,바다,d@x.co,,,",
    "n-1,하늘,d@x.co,,,",            // 4
    "n-3,하늘,c@x.co,,,",            // 5
    ",구름,,010-3333-4444,,",        // 6
  ]);
  assert.equal(r.ops.length, 2);
  assert.match(r.why.get(4)!, /서로 다른 고객/);
  assert.match(r.why.get(5)!, /회원 번호가 달라요/);
  assert.match(r.why.get(6)!, /이름이 달라요/);

  // 회원 번호가 먼저다: 휴대폰이 A 의 것이어도 회원 번호가 새것이 아니면 그 고객
  r = await run([HEAD, "m-1,,new@x.co,,,"]);
  assert.equal(r.ops[0].id, A); assert.deepEqual(r.ops[0].emails, ["new@x.co"]);

  // 빈칸만 채운다. 메모는 덧붙인다
  const file = [HEAD,
    "m-1,다른이름,a@x.co,010-5555-6666,새 메모,대표",
    "m-2,이둘,b@x.co,,둘째,팀장",
    ",셋,e@x.co,,셋째,",
  ];
  r = await run(file);
  const a = r.ops.find((o) => o.id === A)!, b = r.ops.find((o) => o.id === B)!;
  assert.deepEqual([a.t, a.fill, a.name, a.external_id, a.memo, a.memo_add, a.fields], ["c_upd", true, undefined, undefined, "m0\n새 메모", "새 메모", undefined], JSON.stringify(a)); // 직책은 값이 있어 덮지 않는다
  assert.deepEqual(a.phones, ["+821055556666"]);
  assert.deepEqual([b.fill, b.name, b.external_id, b.memo_add, b.fields], [true, "이둘", "m-2", "둘째", { [F]: "팀장" }]);
  assert.deepEqual([r.p.summary.new, r.p.summary.updated, r.p.summary.skipped], [1, 2, 0]);

  // 같은 파일을 다시 올리면 c_same 만
  apply(r.ops);
  r = await run(file);
  assert.deepEqual(r.ops.map((o) => o.t), ["c_same", "c_same", "c_same"], JSON.stringify(r.ops));
  assert.deepEqual([r.p.summary.new, r.p.summary.updated, r.p.summary.skipped], [0, 0, 0]);

  // 사람이 메모의 다른 부분을 고친 뒤에도 늘지 않는다(덧붙인 글이 여러 줄이어도)
  const multi = [`${HEAD},회차`, "m-1,,,,새 메모,,"];
  tables.contacts.find((c) => c.id === A)!.memo = "m0 고침\n새 메모\n사람이 더함";
  r = await run(multi);
  assert.equal(r.ops[0].t, "c_same");
  r = await run([HEAD, 'm-1,,,,"새 메모\n또 다른 줄",']);
  assert.equal(r.ops[0].memo_add, "또 다른 줄", "있는 줄은 빼고 덧붙인다");

  // 지운 고객은 색인 조회에서 뺀다
  const q = seen.filter((u) => u.pathname.endsWith("/contacts") && u.searchParams.has("merged_into"));
  assert.ok(q.length && q.every((u) => u.searchParams.get("deleted_at") === "is.null"));

  // 상태가 빈 대화는 종료로 저장하고 미리 보기와 같다
  const c = await run(["대화 번호,고객 이메일,보낸 사람,보낸 시각,내용,상태", "1,a@x.co,고객,2026-11-27 13:52,안녕,"], "conversations");
  assert.equal(c.ops.find((o) => o.t === "conv")!.status, "closed");
  assert.equal(c.p.summary.first!.status, "종료");

  console.log("ok import match");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
