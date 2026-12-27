// 설문 가져오기 만들기 시험(권한, 사이트 범위, Free 한도, 미리 보기는 쓰지 않음, imports 기록 명령, 되돌리기 요청). DB 불필요:
// 작은 가짜 PostgREST 서버(메모리)에 실제 form-ops.ts 와 form-import route 를 붙이고 로그인(console-auth)만 대신한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-import-create.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const SITE = "22222222-2222-2222-2222-222222222222", FORM = "11111111-1111-1111-1111-111111111111", IMP = "33333333-3333-3333-3333-333333333333";
let undoErr = "";
const rpcs: { fn: string; args: Record<string, any> }[] = [], writes: string[] = [];
let siteExists = true, limit = false;
const srv = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks), p = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    const json = (v: unknown, st = 200) => { res.statusCode = st; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (req.method !== "GET") writes.push(`${req.method} ${p}`);
    if (p.includes("/rpc/")) {
      const fn = p.split("/rpc/")[1]; rpcs.push({ fn, args: raw.length ? JSON.parse(raw.toString()) : {} });
      if (fn === "cmd_form_import" && limit) return json({ message: "form_limit", code: "P0001" }, 400);
      if (fn === "cmd_import_undo" && undoErr) return json({ message: undoErr, code: "P0001" }, 400);
      return json(fn === "cmd_form_import" ? { form_id: FORM, count: 2, import_id: IMP } : fn === "cmd_import_undo" ? { removed_forms: 1, questions: 2 } : null);
    }
    const one = (req.headers.accept ?? "").includes("pgrst.object"), rows = (a: unknown[]) => json(one ? a[0] ?? null : a);
    if (p.split("/").pop() === "widgets") return rows(siteExists ? [{ id: SITE }] : []);
    if (p.split("/").pop() === "imports") return rows([{ form_id: FORM }]);
    if (p.split("/").pop() === "forms") return rows([{ widget_id: SITE }]);
    rows([]);
  });
});
(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  let keys = ["form.manage"];
  class Forbidden extends Error { constructor(public key: string) { super(`forbidden:${key}`); } }
  const ctx = () => ({ account: { id: "a" }, locale: "ko", workspace: { id: "w", slug: "acme", deleted_at: null }, isOwner: false, permissions: new Set(keys), can: (k: string) => keys.includes(k) });
  const authPath = require.resolve("../src/lib/console-auth.ts");
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: {
    Forbidden, requireAccount: async () => ctx(),
    assertCan: (c: any, k: string) => { if (!c.can(k)) throw new Forbidden(k); },
    canSite: async (c: any, k: string) => c.can(k),
    assertCanSite: async (c: any, k: string) => { if (!c.can(k)) throw new Forbidden(k); },
  } } as never;
  const sitePath = require.resolve("../src/lib/site-scope.ts");
  require.cache[sitePath] = { id: sitePath, filename: sitePath, loaded: true, exports: { Forbidden, canSite: async (c: any, k: string) => c.can(k), assertCanSite: async (c: any, k: string) => { if (!c.can(k)) throw new Forbidden(k); } } } as never;
  const route = require("../src/app/api/console/[ws]/form-import/route.ts");
  const CSV = "질문,유형,키,필수,선택지\n이름,이름,name,예,\n만족도,하나 고르기,,,좋음|보통\n";
  const call = (qs: string, body: string = CSV) => route.POST(new Request(`http://x/api/console/acme/form-import?${qs}`, { method: "POST", body }), { params: Promise.resolve({ ws: "acme" }) }) as Promise<Response>;
  const mk = `action=create&site_id=${SITE}&title=${encodeURIComponent("새 설문")}`;
  const events = () => rpcs.filter((r) => r.fn === "emit_event");

  // 미리 보기는 아무것도 쓰지 않는다(rpc 도 쓰기도 없다)
  const pv = await call(`action=preview&site_id=${SITE}`);
  assert.equal(pv.status, 200); const pj = (await pv.json()) as { total: number; required: number };
  assert.equal(pj.total, 2); assert.equal(pj.required, 1);
  assert.deepEqual(rpcs.map((r) => [r.fn, r.args.p_type]), [["emit_event", "import.previewed"]], "미리 보기는 이벤트만 남긴다");
  assert.deepEqual(rpcs[0].args.p_payload, { kind: "form", via: "console", questions: 2, visibility: "internal" });
  // 경고는 50개를 넘어도 모두 표의 행(from)이나 건너뛰는 줄로 나온다
  const many = "질문,유형\n" + "생일,날짜\n".repeat(60) + ",이름\n".repeat(60);
  const mj = (await (await call(`action=preview&site_id=${SITE}`, many)).json()) as { questions: { kind: string; from: string | null }[]; warnings: unknown[] };
  assert.equal(mj.questions.filter((x) => x.from === "날짜" && x.kind === "short_text").length, 60); assert.equal(mj.warnings.length, 60);

  // 만들기: 명령 하나(한 트랜잭션)로 설문과 질문, form.created 의 payload 에 via import
  const ok = await call(mk);
  assert.equal(ok.status, 200); assert.equal(((await ok.json()) as { form_id: string }).form_id, FORM);
  const cmd = rpcs.find((r) => r.fn === "cmd_form_import")!;
  assert.equal(cmd.args.p_site, SITE); assert.equal(cmd.args.p_title, "새 설문");
  assert.deepEqual(cmd.args.p_questions.map((q: any) => `${q.key}:${q.kind}`), ["name:name", "q2:single_choice"].map((s) => s.replace("q2", cmd.args.p_questions[1].key)));
  assert.equal(cmd.args.p_account, "a"); assert.equal(cmd.args.p_via, "console"); assert.equal(cmd.args.p_import, null);
  assert.ok(events().every((e) => e.args.p_type === "import.previewed"), "form.created 는 SQL 이 내고 앱은 또 내지 않는다");
  assert.equal(rpcs.filter((r) => r.fn === "cmd_form_import").length, 1);

  // 권한 403, 다른 워크스페이스 사이트 404, Free 한도는 새 설문과 같은 form_limit 403, 거절 때는 이벤트 없음
  const before = events().length;
  keys = [];
  assert.equal((await call(mk)).status, 403, "form.manage 없으면 만들기 거절"); assert.equal((await call(`action=preview&site_id=${SITE}`)).status, 403, "미리 보기도 거절");
  keys = ["form.manage"]; siteExists = false;
  assert.equal((await call(mk)).status, 404, "다른 워크스페이스 사이트"); siteExists = true;
  limit = true;
  const lim = await call(mk); assert.equal(lim.status, 403); assert.equal(((await lim.json()) as { error: string }).error, "form_limit");
  limit = false;
  assert.equal(events().length, before, "거절된 만들기는 이벤트를 내지 않는다");
  assert.equal((await call(`action=create&site_id=${SITE}`)).status, 400, "이름 없음");
  assert.equal((await call(mk, "질문\nx\n")).status, 422, "유형 열 없음");

  // 되돌리기: form.manage, 거절 이유
  const un = await call(`action=undo&import_id=${IMP}`);
  assert.equal(un.status, 200); assert.equal(((await un.json()) as { removed_forms: number }).removed_forms, 1);
  for (const [code, error] of [["import_form_has_responses", "form_has_responses"], ["import_form_published", "form_published"], ["import_form_edited", "form_edited"], ["import_undo_expired", "undo_expired"]]) {
    undoErr = code;
    const r = await call(`action=undo&import_id=${IMP}`), j = (await r.json()) as { error: string; message: string };
    assert.equal(r.status, 409); assert.equal(j.error, error); assert.match(j.message, /[가-힣]/);
  }
  undoErr = ""; keys = [];
  assert.equal((await call(`action=undo&import_id=${IMP}`)).status, 403, "form.manage 없으면 되돌리기 거절");
  srv.close();
  console.log("test-form-import-create ok");
})().catch((e) => { console.error(e); process.exit(1); });
