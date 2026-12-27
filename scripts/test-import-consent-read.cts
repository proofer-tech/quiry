// 가져오기의 동의 해석(src/lib/import-consent.ts) 시험: 사이트마다의 항목, 초안 제외, 버전, 만들 항목과 문구, 권한과 서비스, 증빙, 전에 거부한 고객. DB 불필요: 가짜 PostgREST 서버.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-consent-read.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Answers } from "../src/lib/import-consent";

const id = (n: number) => `${String(n).repeat(8)}-0000-0000-0000-000000000000`;
const [A, B, NEWS_A, NEWS_B, MAIL_A, SMS_A, TERMS_A, OLD, MAILOFF] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const item = (i: string, widget_id: string, name: string, template_key: string | null = null) => ({ id: i, workspace_id: "w", widget_id, name, template_key, created_at: "2025-01-01" });
const text = (i: string, item_id: string, effective_on: string, seq = 1, published_at: string | null = "2025-01-01") => ({ id: i, workspace_id: "w", item_id, effective_on, seq, version: published_at ? `${effective_on.replaceAll("-", "")}-${seq}` : "", body: `본문 ${i}`, published_at });
const tables: Record<string, Record<string, unknown>[]> = {
  workspaces: [{ id: "w", plan: "partner", settings: { services: { term: true } } }],
  widgets: [{ id: A, workspace_id: "w", name: "가게", display_name: null, allowed_origins: [] }, { id: B, workspace_id: "w", name: "학교", display_name: null, allowed_origins: [] }],
  consent_items: [item(NEWS_B, B, "소식지"), item(NEWS_A, A, "소식지"), item(MAIL_A, A, "메일 소식", "marketing_email"), item(SMS_A, A, "문자 광고성 정보 수신", "marketing_sms"), item(TERMS_A, A, "이용약관")],
  consent_texts: [text("d1", NEWS_A, "2024-01-01", 1, null), text("t1", TERMS_A, "2024-01-01"), text("t2", TERMS_A, "2025-01-01"), text("t3", TERMS_A, "2025-01-01", 2), text("t4", TERMS_A, "2026-01-01")],
  contact_identities: [{ workspace_id: "w", contact_id: OLD, kind: "email", value: "old@x.co" }, { workspace_id: "w", contact_id: MAILOFF, kind: "email", value: "off@x.co" }],
  contacts: [OLD, MAILOFF].map((c) => ({ id: c, workspace_id: "w", name: "기존", memo: null, external_id: null, merged_into: null, deleted_at: null, send_mail_off_at: c === MAILOFF ? "2025-01-01" : null })),
  consents: [{ workspace_id: "w", contact_id: OLD, item_id: SMS_A, status: "withdrawn" }, { workspace_id: "w", contact_id: OLD, item_id: MAIL_A, status: "granted" }],
};
// PostgREST 의 eq, in, is, not.is 만 흉내 낸다
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x");
  const rows = (tables[u.pathname.split("/").pop()!] ?? []).filter((r) => [...u.searchParams].every(([k, v]) => {
    if (["select", "order", "limit", "offset"].includes(k)) return true;
    const x = r[k] ?? null;
    if (v.startsWith("eq.")) return String(x) === v.slice(3);
    if (v.startsWith("in.")) return v.slice(4, -1).split(",").map((y) => y.replace(/^"|"$/g, "")).includes(String(x));
    return v === "is.null" ? x === null : v === "not.is.null" ? x !== null : true;
  }));
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(rows));
});

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { buildPlan, isFail } = await import("../src/lib/import");
  const can = { term: true, settings: true };
  const plan = async (lines: string[], answers?: Answers, c = can) => {
    const p = await buildPlan("w", "contacts", lines.join("\n"), "ko", "t.csv", "Asia/Seoul", { can: c, ...(answers ? { answers } : {}) });
    assert.ok(!isFail(p));
    const ops = p.chunks.flat() as any[];
    return { p, c: p.consent!, setup: ops.find((o) => o.t === "setup"), of: (e: string) => ops.find((o) => o.emails?.includes(e) || (o.id && o.id === ({ "old@x.co": OLD, "off@x.co": MAILOFF } as Record<string, string>)[e])) };
  };
  const T = "이메일,사이트,동의 항목,동의 상태,동의 시각,문구 버전";

  // 1, 2: 줄의 사이트에만, 처음 적힌 곳만, 못 찾으면 동의만 뺀다. 초안에는 붙지 않는다
  let r = await plan([T, "a@x.co,가게,소식지,동의,2025-03-02,", "b@x.co,학교,소식지,동의,2025-03-02,", 'c@x.co,"학교,가게",소식지,동의,2025-03-02,', "d@x.co,없는곳,소식지,동의,2025-03-02,", 'e@x.co,"없는곳,가게",소식지,동의,2025-03-02,', "f@x.co,,소식지,동의,2025-03-02,"], { site: A });
  assert.deepEqual(["a", "b", "c", "f"].map((e) => r.of(`${e}@x.co`).consents.map((x: any) => [x.item_id, x.text_id])), [[[NEWS_A, null]], [[NEWS_B, null]], [[NEWS_B, null]], [[NEWS_A, null]]]);
  assert.deepEqual(r.of("c@x.co").sites, [B, A], "고객은 적힌 사이트 모두에 넣는다");
  assert.deepEqual(r.c.no_consent.map((x) => x.row), [5, 6]);
  assert.match(r.c.no_consent[0].reason, /없는곳/);
  assert.equal(r.p.skips.length, 0, "답을 받는 방식에서는 건너뛴 줄에 넣지 않는다");
  assert.equal((await plan([T, "a@x.co,,소식지,동의,2025-03-02,"])).c.no_consent.length, 1, "사이트를 모르면 동의를 뺀다");

  // 21: 파일의 이름, 동의한 날에 시행 중이던 문구, 모름
  r = await plan([T, "a@x.co,가게,이용약관,동의,2025-03-02,20240101-1", "b@x.co,가게,이용약관,동의,2025-03-02,", "c@x.co,가게,이용약관,동의,2024-12-31,", "d@x.co,가게,이용약관,동의,2023-05-01,", "e@x.co,가게,이용약관,동의,2025-03-02,v9"], {});
  assert.deepEqual(["a", "b", "c", "d", "e"].map((e) => r.of(`${e}@x.co`).consents[0].text_id), ["t1", "t3", "t1", null, null]);
  assert.equal(r.of("e@x.co").consents[0].meta.version_name, "v9");
  // 붙여넣은 문구도 함께 본다. 이미 있는 같은 문구는 다시 만들지 않는다
  const texts = [{ body: "옛 문구", effective_on: "2023-01-01" }, { body: "본문 t1", effective_on: "2024-01-01" }];
  r = await plan(["이메일,이용약관 동의일", "a@x.co,2023-05-01", "b@x.co,2024-05-01"], { site: A, terms: "text", terms_texts: texts });
  assert.deepEqual(r.setup.texts.map((x: any) => [x.item, x.effective_on, x.body]), [[TERMS_A, "2023-01-01", "옛 문구"]]);
  assert.deepEqual([r.setup.items, r.c.texts_new], [[], 1]);
  assert.equal(r.of("a@x.co").consents[0].text_ref, r.setup.texts[0].ref);
  assert.equal(r.of("b@x.co").consents[0].text_id, "t1");

  // 19: 한 줄의 여러 동의. 없는 항목은 이름과 함께 만들 목록에 나온다(학교에는 템플릿과 이용약관이 없다)
  const W = "이메일,메일 수신 동의,문자 수신 동의,광고 수신에 동의한 날,이용약관 동의일,행사 안내 동의일,동의 IP,동의 경로";
  r = await plan([W, "a@x.co,Y,예,2025-03-02,2025-03-03,2025-03-04,203.0.113.9,가입 화면", "b@x.co,N,거부,2025-03-02,,,이상함,"], { site: B });
  assert.deepEqual(r.setup.items.map((x: any) => [x.widget_id, x.template_key, x.name]), [[B, "marketing_email", "이메일 광고성 정보 수신"], [B, "marketing_sms", "문자 광고성 정보 수신"], [B, null, "이용약관"], [B, null, "행사 안내"]]);
  assert.deepEqual(r.c.items_new, ["이메일 광고성 정보 수신", "문자 광고성 정보 수신", "이용약관", "행사 안내"]);
  const ref = (n: number) => r.setup.items[n].ref;
  assert.deepEqual(r.of("a@x.co").consents.map((x: any) => x.item_ref), [0, 1, 2, 3].map(ref));
  // 22: 증빙
  assert.deepEqual(r.of("a@x.co").consents[2].meta, { path: "가입 화면", date_column: "이용약관 동의일", subject_ip: "203.0.113.9" });
  const b = r.of("b@x.co").consents;
  assert.deepEqual([b.length, b[0].item_ref, b[0].kind, b[0].at_missing, b[0].meta], [1, ref(1), "withdrawn", true, {}], "N 은 기록하지 않고, 철회한 날이 없으면 가져온 시각. 못 읽는 IP 는 남기지 않는다");
  // 가게에는 이미 있어 만들지 않는다. 이름을 바꾼 메일 항목도 template_key 로 찾는다
  r = await plan(["이메일,메일 수신 동의,메일 수신 동의일", "a@x.co,Y,2025-03-02"], { site: A });
  assert.deepEqual([r.setup, r.of("a@x.co").consents[0].item_id], [undefined, MAIL_A]);

  // 14: 날짜가 없거나 못 읽거나 뒤이거나 모르는 값은 동의만 뺀다
  const M = "이메일,가입일,메일 수신 동의,메일 수신 동의일";
  const bad = [M, "a@x.co,2024-02-01,Y,", "b@x.co,,Y,", "c@x.co,2024-02-01,Y,어제", "d@x.co,2024-02-01,Y,2999-01-01", "e@x.co,2024-02-01,글쎄,2025-01-01", "f@x.co,2024-02-01,N,", "g@x.co,2999-01-01,Y,"];
  r = await plan(bad, { site: A, no_date: "drop" });
  assert.deepEqual(r.c.no_consent.map((x) => x.row), [4, 5, 6], "빼기를 고른 고객은 세지 않는다");
  assert.equal(r.c.no_date, 3);
  assert.ok("abcdefg".split("").every((e) => r.of(`${e}@x.co`) && !r.of(`${e}@x.co`).consents?.length), "고객은 모두 가져온다");
  r = await plan(bad, { site: A, no_date: "join" });
  assert.deepEqual([r.of("a@x.co").consents[0].at, r.of("a@x.co").consents[0].meta.date_column], ["2024-01-31T15:00:00.000Z", "가입일"]);
  assert.deepEqual(r.c.no_consent.map((x) => x.row), [3, 4, 5, 6, 8], "가입일마저 비거나 뒤면 뺀다");

  // 지금 템플릿의 동의 상태: n, no, x 는 동의 없음, 거부, 철회, 수신거부만 철회
  const S = ["n", "no", "x", "아니오", "", "거부", "철회", "수신거부"];
  r = await plan([T, ...S.map((v, i) => `s${i}@x.co,가게,소식지,${v},2025-03-02,`)], {});
  assert.deepEqual(S.map((_, i) => r.of(`s${i}@x.co`).consents?.[0]?.kind ?? null), [null, null, null, null, null, "withdrawn", "withdrawn", "withdrawn"]);
  assert.equal(r.c.no_consent.length, 0);

  // 광고 채널: 모르면 답을 따르고, 답이 없으면 뺀다. 모르는 채널의 거부는 메일을 끈다
  const Q = ["이메일,마케팅수신,광고 수신에 동의한 날", "a@x.co,Y,2025-03-02", "b@x.co,거부,"];
  r = await plan(Q, { site: A, ad_channel: "both" });
  assert.deepEqual([r.c.ad_unknown, r.of("a@x.co").consents.map((x: any) => x.item_id)], [false, [MAIL_A, SMS_A]]);
  r = await plan(Q, { site: A, ad_channel: "sms" });
  assert.deepEqual(r.of("a@x.co").consents.map((x: any) => x.item_id), [SMS_A]);
  r = await plan(Q, { site: A });
  assert.deepEqual([r.c.ad_unknown, r.c.no_consent.map((x) => x.row), r.of("b@x.co").mail_off], [true, [2, 3], { at: null }]);

  // 12: 전에 거부한 고객은 항목마다 이력으로만 남는다
  r = await plan(["이메일,메일 수신 동의,문자 수신 동의,광고 수신에 동의한 날", "old@x.co,Y,Y,2026-03-02", "off@x.co,Y,Y,2026-03-02", "new@x.co,Y,Y,2026-03-02"], { site: A });
  const hist = (e: string) => r.of(e).consents.map((x: any) => !!x.history_only);
  assert.deepEqual([hist("old@x.co"), hist("off@x.co"), hist("new@x.co"), r.c.opted_out], [[false, true], [true, false], [false, false], 2]);

  // 23: 권한이 없거나 켜지 않으면 고객만. 메일의 철회는 mail_off 로 남고 문자의 철회는 메일을 끄지 않는다
  const D = ["이메일,메일 수신 동의,메일 수신거부 날짜,문자 수신 동의", "a@x.co,Y,,Y", "b@x.co,거부,2025-04-01,", "c@x.co,,,거부"];
  const only = async (want: string, answers: Answers | undefined, c = can) => {
    const x = await plan(D, answers, c);
    assert.equal(x.c.dropped, want);
    assert.ok(["a", "b", "c"].every((e) => x.of(`${e}@x.co`) && !x.of(`${e}@x.co`).consents?.length) && !x.setup, want);
    assert.deepEqual([x.of("a@x.co").mail_off, x.of("b@x.co").mail_off, x.of("c@x.co").mail_off], [undefined, { at: "2025-03-31T15:00:00.000Z" }, undefined]);
    return x;
  };
  await only("no_term_permission", { site: A }, { term: false, settings: true });
  tables.workspaces[0].settings = {};
  await only("term_off", { site: A, enable_term: "skip" });
  await only("term_off", { site: A, enable_term: "on" }, { term: true, settings: false });
  const old = await only("term_off", undefined); // 지금 화면
  assert.ok(old.p.skips.length === 3 && old.p.skips.every((k) => k.imported && /꺼져/.test(k.reason)));
  assert.equal((await plan(D, { site: A, enable_term: "on", no_date: "drop" })).c.dropped, null, "켜기를 고르고 켤 권한이 있으면 동의를 넣는다");
  console.log("ok import consent read");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
