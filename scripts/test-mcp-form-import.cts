// MCP 설문 응답 가져오기 도구 시험(get_form_import_template, import_form_responses_csv, undo_import). DB 불필요:
// 작은 가짜 PostgREST+Storage 서버(메모리)에 실제 도구 코드를 붙이고 사이트 범위 판정(site-scope)만 대신한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-mcp-form-import.cts   (.cts: require.cache 로 site-scope 를 바꾸려고 CJS 로 돈다)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const FORM = "11111111-1111-1111-1111-111111111111", SITE = "22222222-2222-2222-2222-222222222222", IMP = "33333333-3333-3333-3333-333333333333";
const QS = [
  { key: "name", kind: "name", label: "이름", required: true, hidden: false, options: [] },
  { key: "email", kind: "email", label: "이메일", required: true, hidden: false, options: [] },
  { key: "phone", kind: "phone", label: "휴대폰", required: false, hidden: false, options: [] },
  { key: "grade", kind: "single_choice", label: "만족도", required: false, hidden: false, options: ["좋음", "보통"] },
  { key: "tags", kind: "multi_choice", label: "관심사", required: false, hidden: false, options: ["x", "y", "z"] },
  { key: "note", kind: "short_text", label: "메모", required: false, hidden: false, options: [] },
];
const store = new Map<string, Buffer>(), rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let formExists = true, importRow: Record<string, unknown> = {};
const srv = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks), u = new URL(req.url!, "http://x"), p = decodeURIComponent(u.pathname);
    const json = (v: unknown, st = 200) => { res.statusCode = st; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const one = (req.headers.accept ?? "").includes("pgrst.object");
    const rows = (a: unknown[]) => json(one ? a[0] ?? null : a);
    if (p.startsWith("/storage/v1/object/")) {
      const key = p.replace("/storage/v1/object/", "");
      if (req.method === "POST") { store.set(key, raw); return json({ Key: key }); }
      if (req.method === "DELETE") { for (const k of (JSON.parse(raw.toString()).prefixes ?? []) as string[]) store.delete(`attachments/${k}`); return json([]); }
      const b = store.get(key);
      if (!b) return json({ error: "not_found" }, 404);
      res.end(b); return;
    }
    if (p.includes("/rpc/")) {
      const fn = p.split("/rpc/")[1], args = raw.length ? JSON.parse(raw.toString()) : {};
      rpcs.push({ fn, args });
      return json(fn === "cmd_import_begin" ? IMP : fn === "cmd_import_finish" ? { responses: 2, skipped: 5 } : fn === "cmd_import_undo" ? { removed_contacts: 1 } : fn === "cmd_import_undo_preview" ? { remove_contacts: 1, keep_contacts: 0, revert_contacts: 0, void_consents: 0 } : fn === "cmd_import_chunk" ? {} : fn === "cmd_form_import" ? { form_id: FORM, count: (args.p_questions as unknown[]).length } : null);
    }
    const t = p.split("/").pop();
    if (req.method !== "GET") return json(null);
    if (t === "forms") return rows(formExists ? [{ id: FORM, widget_id: SITE }] : []);
    if (t === "widgets") return rows([{ id: SITE }]);
    if (t === "form_questions") return rows(QS);
    if (t === "workspaces") return rows([{ id: "w", slug: "acme", plan: "pro", widget_locale: "ko", business_hours: null, owner_account_id: "o", deleted_at: null, locked_at: null }]);
    if (t === "accounts") return rows([{ id: "a", email: "a@x.com", name: "a", locale: "ko" }]);
    if (t === "imports") return rows([{ id: IMP, kind: "form_responses", form_id: FORM, status: "applied", counts: {}, ...importRow, created_at: new Date().toISOString(), applied_at: new Date().toISOString() }]);
    rows([]);
  });
});
(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  let siteOk = true;
  const sp = require.resolve("../src/lib/site-scope.ts");
  class Forbidden extends Error {}
  require.cache[sp] = { id: sp, filename: sp, loaded: true, exports: { Forbidden, canSite: async () => siteOk, assertCanSite: async () => { if (!siteOk) throw new Forbidden("form.manage"); } } } as never;
  const { registerImport } = require("../src/lib/mcp/import.ts");
  const tools = new Map<string, (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>>();
  registerImport({ registerTool: (n: string, c: { description: string }, cb: never) => tools.set(n, Object.assign(cb, { desc: c.description })) });
  assert.ok(tools.has("get_form_import_template") && tools.has("import_form_responses_csv"), "도구 목록에 둘 다 나온다");
  const call = (n: string, keys: string[], args: object) => tools.get(n)!(args, { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", apiTokenName: "t", workspaceId: "w", accountId: "a", keys: new Set(keys) } } } } });
  const K = ["form.manage"];
  const csv = "제출 시각,이름,이메일\r\n2026-11-20 10:00,철수,a@example.com\r\n2026-11-21 10:00,영희,b@example.com\r\n2026-11-21 10:00,민수,not-mail\r\n";
  const written = () => rpcs.some((r) => r.fn === "cmd_import_begin" || r.fn === "cmd_import_chunk");

  // 설명: 한글과 영어를 같이 적었는지(도구 설명은 영어 T(), 한글은 사전)
  const { t: tr } = require("../src/lib/i18n.ts");
  for (const k of ["mcp.getFormImportTemplate.description", "mcp.importFormResponsesCsv.description"]) {
    assert.match(tr("ko", k), /[가-힣]/); assert.match(tr("en", k), /^[\x20-\x7e]+$/);
  }

  const tpl = await call("get_form_import_template", K, { form_id: FORM });
  assert.ok(!tpl.isError && tpl.content[0].text.includes("제출 시각,이름,이메일"), "템플릿");
  assert.equal((await call("get_form_import_template", [], { form_id: FORM })).isError, true, "form.manage 없으면 거절");
  siteOk = false; assert.equal((await call("get_form_import_template", K, { form_id: FORM })).isError, true, "사이트 범위 밖"); siteOk = true;
  formExists = false; assert.equal((await call("import_form_responses_csv", K, { form_id: FORM, csv, dry_run: true })).isError, true, "다른 워크스페이스 설문"); formExists = true;

  // dry_run: 기본값(true)이면 수만 나오고 쓰지 않는다
  const dry = await call("import_form_responses_csv", K, { form_id: FORM, csv, dry_run: true });
  const dj = JSON.parse(dry.content[0].text);
  assert.equal(dj.dry_run, true); assert.equal(dj.responses, 2); assert.equal(dj.skipped, 1); assert.equal(dj.skipped_rows.length, 1);
  assert.ok(!written(), "미리 보기는 쓰지 않는다");
  assert.ok(rpcs.some((r) => r.fn === "emit_event" && r.args.p_type === "import.previewed"));

  // 반영 -> import_id, undo_import 로 되돌림
  const ap = await call("import_form_responses_csv", K, { form_id: FORM, csv, dry_run: false });
  const aj = JSON.parse(ap.content[0].text);
  assert.equal(aj.dry_run, false); assert.equal(aj.import_id, IMP);
  assert.ok(rpcs.some((r) => r.fn === "cmd_import_begin" && r.args.p_kind === "form_responses" && r.args.p_form === FORM));
  assert.equal((await call("import_form_responses_csv", [], { form_id: FORM, csv, dry_run: false })).isError, true);
  const un = await call("undo_import", K, { import_id: IMP });
  assert.ok(!un.isError && JSON.parse(un.content[0].text).undone === true);
  assert.ok(rpcs.some((r) => r.fn === "cmd_import_undo" && r.args.p_import === IMP));
  siteOk = false; assert.equal((await call("undo_import", K, { import_id: IMP })).isError, true, "사이트 범위 밖은 되돌리기도 거절"); siteOk = true;

  // 설문 질문 가져오기: 템플릿, dry_run 계획(콘솔 미리 보기와 같은 readQuestionPlan), dry_run=false 는 cmd_form_import 와 form.created via import
  const { readQuestionPlan, decodeCsv } = require("../src/lib/import-csv.ts");
  for (const k of ["mcp.getFormQuestionTemplate.description", "mcp.importFormCsv.description"]) {
    assert.match(tr("ko", k), /[가-힣]/); assert.match(tr("en", k), /^[\x20-\x7e]+$/);
  }
  const qt = await call("get_form_question_template", K, {});
  assert.ok(!qt.isError); const qrows = qt.content[0].text.trim().split(/\r?\n/); assert.equal(qrows.length, 3, "머리글과 예시 두 줄"); assert.ok(qrows[1].includes("(예시)"));
  assert.equal((await call("get_form_question_template", [], {})).isError, true, "form.manage 없으면 거절");
  const qcsv = "질문,유형,필수,선택지\r\n이름,이름,예,\r\n만족도,하나 고르기,,좋음|보통\r\n기타,모름,,\r\n";
  const nRpc = rpcs.length;
  const qd = JSON.parse((await call("import_form_csv", K, { site_id: SITE, title: "새 설문", csv: qcsv, dry_run: true })).content[0].text);
  const want = readQuestionPlan(decodeCsv(Buffer.from(qcsv)));
  assert.equal(qd.dry_run, true); assert.deepEqual(qd.questions, want.questions); assert.equal(qd.total, 3); assert.equal(qd.changed, 1);
  assert.ok(qd.warnings[0].text.length > 0, "짧은 글로 바꿈과 이유");
  assert.ok(!rpcs.slice(nRpc).some((r) => r.fn === "cmd_form_import"), "dry_run 은 만들지 않는다");
  const qa = JSON.parse((await call("import_form_csv", K, { site_id: SITE, title: "새 설문", csv: qcsv, dry_run: false })).content[0].text);
  assert.equal(qa.dry_run, false); assert.equal(qa.form_id, FORM); assert.equal(qa.count, 3);
  assert.ok(rpcs.some((r) => r.fn === "cmd_form_import" && r.args.p_title === "새 설문"));
  assert.ok(rpcs.some((r) => r.fn === "cmd_form_import" && r.args.p_via === "mcp" && (r.args.p_meta as { token_id?: string }).token_id === "t" && r.args.p_account === "a"), "MCP 표시와 계정");
  assert.ok(!rpcs.some((r) => r.fn === "emit_event" && r.args.p_type === "form.created"), "form.created 는 SQL 이 낸다");
  assert.ok(rpcs.some((r) => r.fn === "emit_event" && r.args.p_type === "import.previewed" && (r.args.p_payload as { kind: string; questions: number }).kind === "form"));
  // 가져온 설문 되돌리기: dry_run 은 설문과 질문 수, 실행은 같은 cmd_import_undo
  importRow = { kind: "form", counts: { questions: 3 } };
  const ud = JSON.parse((await call("undo_import", K, { import_id: IMP, dry_run: true })).content[0].text);
  assert.equal(ud.removed_forms, 1); assert.equal(ud.questions, 3);
  assert.ok(JSON.parse((await call("undo_import", K, { import_id: IMP, dry_run: false })).content[0].text).undone);
  assert.equal((await call("undo_import", [], { import_id: IMP })).isError, true);
  assert.equal((await call("import_form_csv", [], { site_id: SITE, title: "x", csv: qcsv, dry_run: false })).isError, true);
  siteOk = false; assert.equal((await call("import_form_csv", K, { site_id: SITE, title: "x", csv: qcsv, dry_run: false })).isError, true, "사이트 범위 밖"); siteOk = true;

  srv.close();
  console.log("test-mcp-form-import ok");
})().catch((e) => { console.error(e); process.exit(1); });
