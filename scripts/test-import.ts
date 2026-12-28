// 데이터 가져오기 시험: CSV 읽기(UTF-8 BOM 유무, CP949, 영어 머리글, 열 순서), 계획(미리보기)과 반영의 수가 같은지, 이벤트, 되돌리기, Free 한도, 왕복.
// 준비: 로컬 QA DB(scripts/qa-local.sh up)에 supabase/migrations/20261201070000_data_import.sql 까지 적용되어 있어야 한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import.ts
// DB 는 SUPABASE_URL 이 로컬이면 그 값을, 아니면 quiry-qa 컨테이너(54421)를 쓴다. 둘 다 없으면 건너뛴다(운영 DB 에는 붙지 않는다). 만든 워크스페이스는 끝에 지운다.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { db, must, rpc } from "../src/lib/db";
import { consentTemplateCsv, decodeCsv, isParseError, parseLocalTime, readImport, templateCsv, toCsv } from "../src/lib/import-csv";
import { applyChunk, applyAll, buildPlan, isFail, undoImport, type Plan } from "../src/lib/import";
import { contactsCsv, exportContacts } from "../src/lib/privacy";
import { onOperatorEvent } from "../src/lib/notify/operator";
import { onContactEvent } from "../src/lib/notify/contact";

if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.SUPABASE_URL ?? "")) {
  try {
    const env = execFileSync("docker", ["inspect", "supabase_storage_quiry-qa", "--format", "{{range .Config.Env}}{{println .}}{{end}}"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    process.env.SUPABASE_URL = "http://127.0.0.1:54421";
    process.env.SUPABASE_SECRET_KEY = /^SERVICE_KEY=(.+)$/m.exec(env)![1];
  } catch { console.log("SKIP test-import: 로컬 QA DB(quiry-qa)가 떠 있지 않다"); process.exit(0); }
}
const fx = (n: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
let fail = 0;
const check = (name: string, f: () => void | Promise<void>) => Promise.resolve().then(f).then(() => console.log("PASS", name), (e) => { fail++; console.log("FAIL", name, e instanceof Error ? e.message : e); });
const ins = async (t: string, row: Record<string, unknown> | Record<string, unknown>[]) => must(await db().from(t).insert(row).select("*")) as any[];
const plan = async (ws: string, kind: "contacts" | "conversations", bytes: Uint8Array, L: "ko" | "en" = "ko"): Promise<Plan> => {
  const p = await buildPlan(ws, kind, decodeCsv(bytes), L, "t.csv", "Asia/Seoul");
  if (isFail(p)) throw new Error(p.message);
  return p;
};

// ---- 1. 읽기 ----
await check("UTF-8 BOM, UTF-8, CP949 가 같은 내용으로 읽힌다", () => {
  const a = readImport("contacts", decodeCsv(fx("contacts-ko-utf8-bom.csv"))), b = readImport("contacts", decodeCsv(fx("contacts-ko-utf8.csv"))), c = readImport("contacts", decodeCsv(fx("contacts-ko-cp949.csv")));
  assert.ok(!isParseError(a) && !isParseError(b) && !isParseError(c));
  assert.deepEqual(a.rows, b.rows); assert.deepEqual(a.rows, c.rows);
  assert.equal(a.rows.length, 7, "예시 두 줄과 빈 줄은 건너뜀"); assert.equal(a.rows[0].v.name, "김하나");
  assert.ok(a.rows[0].v.memo.includes("\n"), "따옴표 안 줄바꿈 유지");
});
await check("영어 머리글, 열 순서 무관", () => {
  const r = readImport("contacts", decodeCsv(fx("contacts-en-reordered.csv")));
  assert.ok(!isParseError(r)); assert.equal(r.rows.length, 2); assert.equal(r.rows[0].v.email, "HANA@example.com"); assert.equal(r.rows[1].v.external_id, "x-77");
});
await check("필수 열이 없으면 오류, 줄 수 한도", () => {
  const e = readImport("contacts", "foo,bar\r\n1,2\r\n"); assert.ok(isParseError(e) && e.error === "missingColumn");
  const big = "이름,이메일\r\n" + Array.from({ length: 10_001 }, (_, i) => `a,a${i}@x.com`).join("\r\n");
  const t = readImport("contacts", big); assert.ok(isParseError(t) && t.error === "tooManyRows");
});
await check("템플릿: BOM, 예시 두 줄이 읽을 때 건너뛰어진다(ko, en)", () => {
  for (const L of ["ko", "en"] as const) for (const k of ["contacts", "conversations"] as const) {
    const csv = templateCsv(k, L); assert.ok(csv.startsWith("﻿"));
    const r = readImport(k, csv); assert.ok(!isParseError(r)); assert.equal(r.rows.length, 0, `${L} ${k}`);
  }
});
await check("템플릿의 동의일 열: 고객, 약관 템플릿 모두 제자리로 읽힌다(ko, en)", () => {
  for (const L of ["ko", "en"] as const) {
    for (const csv of [templateCsv("contacts", L), consentTemplateCsv(L, ["야간 광고성 정보 수신", "개인정보 수집 및 이용"])]) {
      const r = readImport("contacts", csv);
      assert.ok(!isParseError(r)); assert.equal(r.rows.length, 0, "예시 줄은 건너뛴다");
      const roles = r.columns.map((c) => `${c.role}:${c.channel ?? c.item ?? ""}`);
      for (const want of ["terms_at:", "ad_at:mail", "ad_at:sms"]) assert.ok(roles.includes(want), `${L} ${want} ${roles.join()}`);
    }
    const term = readImport("contacts", consentTemplateCsv(L, ["야간 광고성 정보 수신", "개인정보 수집 및 이용"], ["직책"]));
    assert.ok(!isParseError(term));
    assert.deepEqual(term.columns.slice(0, 9).map((c) => c.role), ["name", "email", "phone", "external_id", "terms_at", "ad_at", "ad_at", "consent_at_for", "consent_at_for"]);
    assert.deepEqual(term.columns.flatMap((c) => c.item ?? []), ["야간 광고성 정보 수신", "개인정보 수집 및 이용"]);
    assert.equal(term.columns.some((c) => c.role === "site" || c.role === "consent_item"), false, "사이트와 한 줄에 동의 하나인 열은 없다");
    assert.deepEqual(term.columns.filter((c) => c.role === "extra").map((c) => c.header), ["직책"]);
  }
});
await check("예전 템플릿으로 만든 파일이 읽힌다", () => {
  const old = "\uFEFF이름,이메일,휴대폰,외부 ID,메모,사이트,태그,발송 메일 받기,메일 끈 시각,동의 항목,동의 상태,동의 시각,문구 버전\r\n(예시) 김하나,hana@example.com,,,,,,,,,,,\r\n홍길동,hong@example.com,010-1111-2222,,,,,받음,,이메일 광고성 정보 수신,동의,2025-03-02 14:30,\r\n";
  const r = readImport("contacts", old);
  assert.ok(!isParseError(r)); assert.equal(r.rows.length, 1);
  assert.deepEqual([r.rows[0].v.email, r.rows[0].v.consent_item, r.rows[0].v.consent_at, r.extras.length], ["hong@example.com", "이메일 광고성 정보 수신", "2025-03-02 14:30", 0]);
});
await check("내려받은 CSV 의 수식 막기 따옴표는 다시 읽을 때 뗀다", () => {
  const r = readImport("contacts", toCsv([["이름", "휴대폰", "메모"], ["@a", "+821012345678", "- 메모"]]));
  assert.ok(!isParseError(r)); assert.deepEqual([r.rows[0].v.name, r.rows[0].v.phone, r.rows[0].v.memo], ["@a", "+821012345678", "- 메모"]);
});
await check("시각을 워크스페이스 시간대로 읽는다", () => {
  assert.equal(parseLocalTime("2026-11-27 13:52", "Asia/Seoul"), "2026-11-27T04:52:00.000Z");
  assert.equal(parseLocalTime("2026-07-01 09:00", "America/New_York"), "2026-07-01T13:00:00.000Z");
  assert.equal(parseLocalTime("2026-02-31 09:00", "UTC"), null); assert.equal(parseLocalTime("어제", "UTC"), null);
  // 한국어 날짜 형식과 8자리 날짜
  const seoul = (v: string) => parseLocalTime(v, "Asia/Seoul");
  for (const v of ["2026. 3. 1.", "2026. 3. 1", "2026.03.01.", "2026년 3월 1일", "20260301", "2026년 3월 1일".normalize("NFD")]) assert.equal(seoul(v), "2026-02-28T15:00:00.000Z", v);
  for (const [v, want] of [["오전 12:00", "2026-02-28T15:00:00.000Z"], ["오후 12:00", "2026-03-01T03:00:00.000Z"], ["오후 3:05:09", "2026-03-01T06:05:09.000Z"], ["오전 9:05", "2026-03-01T00:05:00.000Z"], ["15:05", "2026-03-01T06:05:00.000Z"], ["15:05:09", "2026-03-01T06:05:09.000Z"]]) {
    assert.equal(seoul(`2026. 3. 1. ${v}`), want, v); assert.equal(seoul(`2026년 3월 1일 ${v}`), want, v);
  }
  for (const v of ["3/1/2026", "2026년 2월 31일", "2026. 2. 31.", "20261301", "202631", "20260301 09:00", "2026. 3. 1. 오후 13:00", "2026. 3. 1. 오전 0:00", "2026년 3월 1"]) assert.equal(seoul(v), null, v);
});

// ---- 2. DB ----
const mkAccount = async (name: string) => {
  const email = `imp-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const u = await db().auth.admin.createUser({ email, email_confirm: true });
  if (u.error) throw u.error;
  await db().from("accounts").upsert({ id: u.data.user.id, email, name });
  return u.data.user.id;
};
const owner = await mkAccount("이지원"); const extra: string[] = [];
const slug = `test-imp-${Date.now().toString(36)}`;
const [W] = await ins("workspaces", { slug, name: slug, owner_account_id: owner });
const WS = W.id as string;
await ins("memberships", { workspace_id: WS, account_id: owner, status: "active" });
const [site] = await ins("widgets", { workspace_id: WS, key: `k${slug}`, name: "site", show_in_app: true, page_slug: slug });
const [C0] = await ins("contacts", { workspace_id: WS, name: "Old", memo: "m0" });
await ins("contact_identities", { workspace_id: WS, contact_id: C0.id, kind: "email", value: "old@example.com" });
const cnt = async (t: string, f?: (q: any) => any) => { const q = db().from(t).select("*", { count: "exact", head: true }); return (await (f ? f(q) : q)).count ?? 0; };
const evs = async (type: string, imp?: string) => must(await db().from("events").select("payload,type").eq("workspace_id", WS).eq("type", type)) .filter((e: any) => !imp || e.payload.import_id === imp) as { payload: any }[];

let contactImportId = "";
await check("고객 계획(미리보기): 새, 바뀜, 건너뜀 수와 이유", async () => {
  const p = await plan(WS, "contacts", fx("contacts-ko-cp949.csv"));
  assert.deepEqual([p.summary.new, p.summary.updated, p.summary.skipped], [2, 1, 4], JSON.stringify(p.summary));
  assert.ok(p.skips.some((s) => s.reason.includes("seoyeon@example")) && p.skips.some((s) => s.reason.includes("010-123-45")));
  assert.ok(p.skips.some((s) => s.reason.includes("모두 비어")), "메모만 있는 줄");
  assert.equal(await cnt("contacts", (q) => q.eq("workspace_id", WS)), 1, "미리보기는 DB 에 쓰지 않는다");
});
await check("고객 반영: 미리보기와 같은 수, import_id, 이벤트, 메모 덧붙임", async () => {
  const p = await plan(WS, "contacts", fx("contacts-ko-utf8-bom.csv"));
  const r = await applyAll(WS, owner, "console", p) as any;
  contactImportId = r.import_id;
  assert.equal(r.contacts_new, p.summary.new); assert.equal(r.contacts_updated, p.summary.updated); assert.equal(r.skipped, p.summary.skipped);
  assert.equal(await cnt("contacts", (q) => q.eq("workspace_id", WS).eq("import_id", contactImportId)), 2);
  const hana = must(await db().from("contacts").select("*").eq("workspace_id", WS).eq("import_id", contactImportId).eq("name", "김하나").maybeSingle()) as any;
  assert.ok(hana.memo.includes("둘째 줄")); 
  const old = must(await db().from("contacts").select("*").eq("id", C0.id).maybeSingle()) as any;
  assert.equal(old.name, "Old", "있는 이름은 덮지 않는다"); assert.equal(old.memo, "m0\n새 메모");
  const ids = must(await db().from("contact_identities").select("kind,value").eq("contact_id", C0.id)) as any[];
  assert.ok(ids.some((i) => i.value === "+821099990000"), "휴대폰 추가");
  assert.equal((await evs("contact.created", contactImportId)).length, 2); assert.equal((await evs("contact.updated", contactImportId)).length, 1);
  assert.ok((await evs("contact.created", contactImportId)).every((e) => e.payload.imported === true));
  const ap = await evs("import.applied", contactImportId); assert.equal(ap.length, 1);
  assert.deepEqual([ap[0].payload.contacts_new, ap[0].payload.contacts_updated, ap[0].payload.skipped, ap[0].payload.kind], [2, 1, 4, "contacts"]);
  assert.ok(!JSON.stringify(ap[0].payload).includes("@"), "payload 에 개인정보 없음");
});
await check("같은 파일을 다시 올리면 새로 만들거나 고치는 고객이 없다(중복 메모 없음)", async () => {
  const p = await plan(WS, "contacts", fx("contacts-ko-utf8.csv"));
  assert.deepEqual([p.summary.new, p.summary.updated], [0, 0], JSON.stringify(p.summary));
  assert.ok(p.chunks.flat().some((o) => o.t === "c_same"));
});
await check("왕복: 내보낸 고객 CSV 를 그대로 다시 올리면 바뀌는 것이 없다(ko, en 머리글)", async () => {
  for (const L of ["ko", "en"] as const) {
    const csv = contactsCsv(await exportContacts(WS), L);
    const p = await plan(WS, "contacts", new TextEncoder().encode(csv), L);
    assert.deepEqual([p.summary.new, p.summary.updated], [0, 0], `${L} ${JSON.stringify(p.summary)}`);
  }
});
await check("영어 머리글 파일: 대소문자 다른 이메일도 같은 고객(메모가 다르면 바뀜, 같은 값은 그대로)", async () => {
  const p = await plan(WS, "contacts", fx("contacts-en-reordered.csv"), "en");
  assert.deepEqual([p.summary.new, p.summary.updated, p.summary.skipped], [0, 1, 0], JSON.stringify(p.summary));
});

// 대화 기록
let convImportId = "";
await check("대화 계획: 새 대화, 메시지, 새 고객, 건너뜀(이유)", async () => {
  const p = await plan(WS, "conversations", fx("conversations-ko-cp949.csv"));
  const s = p.summary;
  assert.deepEqual([s.conversations, s.messages, s.contacts_created], [2, 5, 1], JSON.stringify(s));
  assert.equal(s.first?.conv, "A-1"); assert.equal(s.first?.msgs.length, 3); assert.equal(s.first?.status, "종료"); assert.deepEqual(s.first?.msgs.map((m) => m.who), ["Old", "알수없는 사람", "메모"]); // 고객 줄은 있는 고객의 이름(없으면 이메일, 휴대폰)
  const reasons = p.skips.map((k) => k.reason).join("|");
  for (const x of ["보낸 시각을 읽을 수 없어요", "보낸 사람은", "고객 이메일, 휴대폰, 회원 번호가 모두 비어", "대화 번호가 비어"]) assert.ok(reasons.includes(x), x);
});
await check("대화 반영: 매칭, 새 고객, 상태, 시각, 사이트, import_id, 알림 소비자 건너뜀", async () => {
  const before = await cnt("contacts", (q) => q.eq("workspace_id", WS));
  const p = await plan(WS, "conversations", fx("conversations-ko-utf8-bom.csv"));
  const r = await applyAll(WS, owner, "console", p) as any;
  convImportId = r.import_id;
  assert.deepEqual([r.conversations, r.messages, r.contacts_new], [2, 5, 1]);
  assert.equal(await cnt("contacts", (q) => q.eq("workspace_id", WS)), before + 1);
  const convs = must(await db().from("conversations").select("*").eq("workspace_id", WS).eq("import_id", convImportId).order("created_at")) as any[];
  assert.equal(convs[0].contact_id, C0.id, "이메일이 같은 기존 고객"); assert.equal(convs[0].status, "closed"); assert.equal(convs[1].status, "open");
  assert.equal(convs[0].created_at, "2026-11-27T04:52:00+00:00"); assert.equal(convs[0].widget_id, site.id);
  assert.equal(convs[0].last_message_sender, "operator"); assert.equal(convs[0].operator_unread_count, 0); assert.equal(convs[0].contact_unread_count, 0);
  const msgs = must(await db().from("messages").select("*").eq("conversation_id", convs[0].id).order("created_at")) as any[];
  assert.deepEqual(msgs.map((m) => [m.sender_type, m.kind]), [["contact", "message"], ["operator", "message"], ["operator", "note"]]);
  assert.ok(msgs[2].body.includes("=SUM(A1)"), "내용은 데이터로만 저장");
  assert.ok(msgs.every((m) => m.import_id === convImportId));
  const mc = await evs("message.created", convImportId); assert.equal(mc.length, 5); assert.ok(mc.every((e) => e.payload.imported === true));
  assert.equal((await evs("conversation.opened", convImportId)).length, 2);
  // 알림 소비자는 imported 이벤트를 건너뛴다
  const ev = { id: 1, workspace_id: WS, type: "message.created", aggregate_type: "conversation", aggregate_id: convs[0].id, actor: {}, created_at: new Date().toISOString(), payload: mc[0].payload } as any;
  assert.equal((await onOperatorEvent(ev)).result, "ignored"); assert.equal((await onContactEvent({ ...ev, payload: { ...mc[1].payload, sender_type: "operator" } })).result, "ignored");
  assert.equal(await cnt("notifications", (q) => q.eq("workspace_id", WS)), 0, "알림 기록 없음");
});
await check("조각 재전송은 한 번만 반영된다", async () => {
  const p = await plan(WS, "contacts", new TextEncoder().encode("이름,이메일\r\nr1,r1@example.com\r\nr2,r2@example.com\r\n"));
  p.chunks = [p.chunks[0].slice(0, 1), p.chunks[0].slice(1)];
  const a = await applyChunk({ ws: WS, account: owner, via: "console", plan: p, importId: null, n: 0 });
  await applyChunk({ ws: WS, account: owner, via: "console", plan: p, importId: a.import_id, n: 0 });
  const b = await applyChunk({ ws: WS, account: owner, via: "console", plan: p, importId: a.import_id, n: 1 });
  assert.ok(b.done); assert.equal(await cnt("contacts", (q) => q.eq("import_id", a.import_id)), 2);
  const again = await applyChunk({ ws: WS, account: owner, via: "console", plan: p, importId: a.import_id, n: 1 });
  assert.ok(again.done, "마지막 조각 재전송은 결과만 돌려준다");
  await undoImport(WS, owner, a.import_id);
});
await check("권한 없는 계정은 시작할 수 없다", async () => {
  const other = await mkAccount("다른 멤버"); extra.push(other);
  await ins("memberships", { workspace_id: WS, account_id: other, status: "active" });
  await assert.rejects(rpc("cmd_import_begin", { p_account: other, p_ws: WS, p_kind: "contacts", p_file: "x" }), /forbidden:contact.edit/);
  await assert.rejects(rpc("cmd_import_begin", { p_account: other, p_ws: WS, p_kind: "conversations", p_file: "x" }), /forbidden:workspace.settings/);
});
await check("되돌리기: 대화 가져오기. 사람이 답한 대화는 남는다", async () => {
  const convs = must(await db().from("conversations").select("id").eq("import_id", convImportId).order("created_at")) as any[];
  await rpc("cmd_operator_send", { p_account: owner, p_conversation: convs[0].id, p_body: "사람이 쓴 답장" });
  const r = await undoImport(WS, owner, convImportId) as any;
  assert.equal(r.removed_conversations, 1); assert.equal(r.kept_conversations, 1); assert.equal(r.removed_messages, 5);
  assert.equal(await cnt("messages", (q) => q.eq("conversation_id", convs[0].id)), 1, "사람이 쓴 답장만 남음");
  assert.equal(r.removed_contacts, 1, "대화가 없어진 새 고객 1명은 지워지고 기존 고객과 대화가 남은 고객은 남는다");
}).catch(() => 0);
await check("되돌리기: 고객 가져오기. 지금 값이 다르면 남긴다, 같으면 이전 값으로", async () => {
  await db().from("contacts").update({ memo: "m0\n새 메모\n사람이 더함" }).eq("id", C0.id); // 사람이 바꾼 칸
  const r = await undoImport(WS, owner, contactImportId) as any;
  const old = must(await db().from("contacts").select("*").eq("id", C0.id).maybeSingle()) as any;
  assert.equal(old.name, "Old", "이름은 가져오기가 바꾸지 않았다"); assert.equal(old.memo, "m0\n사람이 더함", "가져오기가 덧붙인 부분만 뺀다");
  const ids = must(await db().from("contact_identities").select("value").eq("contact_id", C0.id)) as any[];
  assert.ok(!ids.some((i) => i.value === "+821099990000"), "더한 연락처는 뺌");
  assert.equal(await cnt("contacts", (q) => q.eq("import_id", contactImportId)), 0);
  assert.equal(r.removed_contacts, 2); assert.equal((await evs("import.undone", contactImportId)).length, 1);
  await assert.rejects(undoImport(WS, owner, contactImportId), /import_already_undone/);
});
await check("24시간이 지나면 되돌릴 수 없다", async () => {
  const p = await plan(WS, "contacts", new TextEncoder().encode("이름,이메일\r\nz,z@example.com\r\n"));
  const r = await applyAll(WS, owner, "console", p) as any;
  await db().from("imports").update({ applied_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", r.import_id);
  await assert.rejects(undoImport(WS, owner, r.import_id), /import_undo_expired/);
});
await check("Free 한도: 가져온 뒤 1,000명을 넘으면 시작하지 않는다", async () => {
  const [F] = await ins("workspaces", { slug: `${slug}-f`, name: "f", owner_account_id: owner, plan: "free" });
  await db().from("contacts").insert(Array.from({ length: 998 }, (_, i) => ({ workspace_id: F.id, source: "quiry", source_id: `s${i}`, name: `s${i}` })));
  const csv = "이름,이메일\r\n" + [1, 2, 3, 4].map((i) => `n${i},n${i}@example.com`).join("\r\n") + "\r\n";
  const p = await plan(F.id, "contacts", new TextEncoder().encode(csv));
  await assert.rejects(applyAll(F.id, owner, "console", p), /over_limit:1002:1000/);
  assert.equal(await cnt("contacts", (q) => q.eq("workspace_id", F.id)), 998);
  await db().from("workspaces").delete().eq("id", F.id);
});

await db().from("workspaces").delete().eq("id", WS);
for (const id of [owner, ...extra]) await db().auth.admin.deleteUser(id);
console.log(fail ? `${fail}건 실패` : "모두 통과");
process.exit(fail ? 1 : 0);
