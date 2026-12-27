// 가져온 동의의 읽기: 동의한 때, 처리 결과 통지, 2년 재확인, 처음 동의한 때, 되돌림 표시, 웹훅, 한도 알림(티켓 c19d9223, 번호 4, 6, 24, 27, 30).
// 로컬 QA DB(README "로컬 QA DB")에 자기 워크스페이스를 만들어 쓰고 지운다. DB 가 꺼져 있으면 SKIP. 127.0.0.1 이 아닌 주소에는 붙지 않는다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-import-consent-read.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const sh = (cmd: string, args: string[], o: { cwd?: string; input?: string } = {}) => execFileSync(cmd, args, { ...o, encoding: "utf8", stdio: "pipe" });

async function local(): Promise<{ api: string; key: string; dbUrl: string } | null> {
  try {
    const env = sh("supabase", ["status", "-o", "env"], { cwd: process.env.QA_DIR || "/tmp/quiry-qa" });
    const get = (k: string) => env.match(new RegExp(`^${k}="(.*)"$`, "m"))?.[1] ?? "";
    const key = get("SECRET_KEY"), dbUrl = get("DB_URL");
    // status 의 API_URL 이 실제 포트와 다른 스택이 있어 54421 도 본다
    for (const api of [process.env.QA_API_URL, get("API_URL"), "http://127.0.0.1:54421"]) {
      if (!api || !/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) continue;
      const r = await fetch(`${api}/rest/v1/consents?select=event_id&limit=1`, { headers: { apikey: key, authorization: `Bearer ${key}` } }).catch(() => null);
      if (r?.ok && /@(127\.0\.0\.1|localhost):/.test(dbUrl)) return { api, key, dbUrl };
    }
  } catch { /* 스택이 없다 */ }
  return null;
}

(async () => {
  // 웹훅: 가져온 발송 받기 변경은 DB 를 읽기 전에 끝난다
  process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SECRET_KEY = "x";
  const { onSendWebhookEvent } = await import("../src/lib/notify/send");
  assert.equal((await onSendWebhookEvent({ id: 1, workspace_id: "w", type: "contact.send_pref_changed", aggregate_id: "c", payload: { imported: true, off: true, channel: "mail", via: "import" } } as never)).result, "ignored", "가져온 수신 거부는 웹훅이 없다");

  const q = await local();
  if (!q) { console.log("SKIP test-import-consent-read: 로컬 QA DB 가 꺼져 있어요(웹훅 검사만 통과)"); return; }
  process.env.SUPABASE_URL = q.api; process.env.SUPABASE_SECRET_KEY = q.key;
  const { db, must, rpc } = await import("../src/lib/db");
  const { contactConsent, consentCsv } = await import("../src/lib/contact-consent");
  const { consentStatus, dbDeps } = await import("../src/lib/consent-api");
  const { noticeWorkspace } = await import("../src/lib/consent-result-job");
  const { reconfirmDeps } = await import("../src/lib/consent-reconfirm-job");
  const { dueOn, reconfirmCycle } = await import("../src/lib/consent-reconfirm");
  const { latestGrant } = await import("../src/lib/legal-data");
  const { loadPlanTable } = await import("../src/lib/plan-load");
  const sql = (s: string) => sh("psql", [q.dbUrl, "-qAt", "-v", "ON_ERROR_STOP=1"], { input: s }).trim();

  const ws = randomUUID(), freeWs = randomUUID(), imp = randomUUID(), legacy = randomUUID();
  const DAY = 86400_000, ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
  const settings = { services: { send: true, term: true }, term: { auto_notice: { on: true, by: "qa", at: ago(10) }, result_when: "now" } };
  try {
    sql(`insert into workspaces (id, slug, name, plan, settings) values ('${ws}', 'qa-c19d-${ws.slice(0, 8)}', 'qa c19d9223', 'partner', '${JSON.stringify(settings)}');
      insert into widgets (workspace_id, key, name, allowed_origins) values ('${ws}', 'c19d${ws.slice(0, 8)}', 'qa', '{}');
      insert into imports (id, workspace_id, kind, created_at) values ('${legacy}', '${ws}', 'contacts', '2026-01-02T00:00:00Z');`);
    const dom = must(await db().from("send_mail_domains").insert({ workspace_id: ws, domain: `c19d-${ws.slice(0, 8)}.example.com`, status: "verified", verified_at: ago(0) }).select("id").single()) as { id: string };
    must(await db().from("workspaces").update({ send_domain_id: dom.id }).eq("id", ws));
    await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "item_seed", p_args: {} });
    const items = must(await db().from("consent_items").select("id,template_key").eq("workspace_id", ws)) as { id: string; template_key: string }[];
    const item = items.find((i) => i.template_key === "marketing_email")!.id;
    const contact = async (name: string) => {
      const c = must(await db().from("contacts").insert({ workspace_id: ws, name, draft: false }).select("id").single()) as { id: string };
      must(await db().from("contact_identities").insert({ workspace_id: ws, contact_id: c.id, kind: "email", value: `${c.id.slice(0, 8)}@example.com` }));
      return c.id;
    };
    const a = await contact("가져온 손님"), old = await contact("2년 손님");
    // import_apply_extras 가 하듯 설정 quiry.import_id 를 켜고 cmd_consent 를 부른다
    const imported = (cid: string, at: string, meta: object = {}) => sql(`begin; select set_config('quiry.import_id', '${imp}', true);
      select cmd_consent('${ws}', null, 'grant', jsonb_build_object('contact_id', '${cid}', 'item_id', '${item}', 'source', 'import', 'occurred_at', '${at}', 'meta', '${JSON.stringify(meta)}'::jsonb)); commit;`);

    // 동의한 때: 가져온 때가 아니라 이벤트의 시각
    const yesterday = ago(1);
    imported(a, yesterday, { imported: true, import_id: imp, imported_at: ago(0) });
    const at = async () => (await consentStatus(dbDeps(async () => true), ws, { contact_id: a }, item) as { items: { status: string; at: string }[] }).items[0];
    assert.equal(Date.parse((await at()).at), Date.parse(yesterday), "API 와 MCP 의 시각은 occurred_at");
    let v = await contactConsent(ws, a);
    assert.equal(Date.parse(v.status.get(item)!.at), Date.parse(yesterday), "고객 상세");
    assert.ok(v.events[0].imported_at && Date.now() - Date.parse(v.events[0].imported_at) < DAY / 2, "가져온 시각은 이력에 따로");

    // 통지: 가져온 이벤트(새 열, 열이 생기기 전의 meta) 600건 뒤의 진짜 동의
    sql(`begin; select set_config('quiry.import_id', '${imp}', true);
      select cmd_consent('${ws}', null, 'grant', jsonb_build_object('contact_id', '${a}', 'item_id', '${item}', 'source', 'import', 'occurred_at', (now() - interval '1 day' - n * interval '1 second')::text)) from generate_series(1, 600) n; commit;
      select cmd_consent('${ws}', null, 'grant', jsonb_build_object('contact_id', '${old}', 'item_id', '${item}', 'source', 'import', 'occurred_at', (now() - interval '1 day')::text, 'meta', jsonb_build_object('imported', true, 'import_id', '${legacy}')));`);
    await loadPlanTable();
    const run = () => noticeWorkspace({ id: ws, plan: "partner", settings }, new Date(Date.now() + 60_000));
    assert.deepEqual(await run(), { sent: 0, skipped: 0 }, "가져온 동의에는 통지가 없다");
    v = await contactConsent(ws, old);
    assert.equal(v.events[0].imported_at && Date.parse(v.events[0].imported_at), Date.parse("2026-01-02T00:00:00Z"), "열이 생기기 전의 가져오기는 만든 시각");
    await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "grant", p_args: { contact_id: a, item_id: item, source: "form" } });
    assert.equal((await run()).sent, 1, "그 뒤 실제 동의는 통지 한 번");
    assert.equal((await run()).sent, 0, "다시 보내지 않는다");
    assert.equal((must(await db().from("consent_notices").select("id").eq("workspace_id", ws)) as unknown[]).length, 1);

    // 2년 재확인은 원래 동의한 날로 센다
    const c2 = await contact("재확인 손님");
    const granted = new Date(Date.now() - (2 * 365 - 10) * DAY).toISOString();
    imported(c2, granted);
    const cand = async (cid: string) => (await reconfirmDeps.candidates(ws)).find((x) => x.contact_id === cid);
    const k = (await cand(c2))!;
    assert.equal(k.granted_at.getTime(), Date.parse(granted));
    assert.equal(reconfirmCycle(k.granted_at, new Date(), 30), dueOn(new Date(granted)), "원래 동의한 날의 2년째가 주기");

    // 되돌린 이력과 history_only 는 재확인, 처음 동의한 때에서 빠진다
    const c3 = await contact("되돌림 손님");
    imported(c3, "2024-03-01T00:00:00Z");
    await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "grant", p_args: { contact_id: c3, item_id: item, source: "form", occurred_at: "2025-06-01T00:00:00Z" } });
    sql(`begin; select set_config('quiry.import_undo', '1', true), set_config('quiry.consent_cmd', '1', true);
      update consent_events set undone_at = now() where workspace_id = '${ws}' and contact_id = '${c3}' and import_id = '${imp}';
      select consent_recompute('${ws}', '${c3}', '${item}'); commit;`);
    v = await contactConsent(ws, c3);
    assert.equal(Date.parse(v.first.get(item)!), Date.parse("2025-06-01T00:00:00Z"), "처음 동의한 때에서 되돌린 이력은 뺀다");
    assert.equal(v.events.filter((e) => e.undone_at).length, 1, "되돌린 이력은 기록에 남는다");
    assert.ok(consentCsv(v, ["at"], "되돌림", "거부 그대로").includes(",되돌림"), "CSV 에 되돌림");
    assert.equal((await cand(c3))!.granted_at.getTime(), Date.parse("2025-06-01T00:00:00Z"));
    await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "withdraw", p_args: { contact_id: c3, item_id: item, source: "operator" } });
    imported(c3, "2024-04-01T00:00:00Z"); // 거부한 고객의 동의: 이력으로만
    v = await contactConsent(ws, c3);
    assert.equal(v.events.filter((e) => e.history_only).length, 1);
    assert.equal(Date.parse(v.first.get(item)!), Date.parse("2025-06-01T00:00:00Z"), "history_only 도 뺀다");
    assert.equal(v.status.get(item)!.status, "withdrawn");
    assert.ok(consentCsv(v, ["at"], "되돌림", "거부 그대로").includes(",거부 그대로,"), "CSV 에 거부 그대로");
    assert.equal(await cand(c3), undefined);

    // 약관 화면의 최근 동의(legal-data): 쓴 순서가 아니라 동의한 때
    const text = await rpc<{ id: string }>("cmd_consent", { p_ws: ws, p_actor: null, p_action: "text_create", p_args: { item_id: item, effective_on: "2024-01-01", body: "qa", deploy_note: "qa" } });
    const l1 = await contact("동의 먼저 씀"), l2 = await contact("나중에 씀");
    for (const [cid, when] of [[l1, ago(3)], [l2, ago(30)]]) await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "grant", p_args: { contact_id: cid, item_id: item, text_id: text.id, source: "form", occurred_at: when } });
    const last = (await latestGrant([l1, l2], item, text.id))!;
    assert.equal(last.contact_id, l1);
    assert.ok(Math.abs(Date.now() - Date.parse(last.at) - 3 * DAY) < 60_000);

    // 한도 알림: 가져온 고객으로 한도에 닿으면 운영자 메일 이벤트가 없고, 다음에 직접 들어온 고객 때 한 번 남는다
    const reached = () => Number(sql(`select count(*) from events where workspace_id = '${freeWs}' and type = 'workspace.contact_limit_reached';`));
    sql(`insert into workspaces (id, slug, name, plan) values ('${freeWs}', 'qa-c19f-${freeWs.slice(0, 8)}', 'qa c19d9223 free', 'free');
      insert into imports (id, workspace_id, kind) values ('${imp}', '${freeWs}', 'contacts');
      insert into contacts (workspace_id, name, import_id) select '${freeWs}', 'n' || n, '${imp}' from generate_series(1, (select plan_value('${freeWs}', 'contact_limit'))) n;`);
    assert.equal(reached(), 0, "가져오기만으로는 알리지 않는다");
    sql(`insert into contacts (workspace_id, name) values ('${freeWs}', 'direct');`);
    assert.equal(reached(), 1);
    console.log("ok test-import-consent-read");
  } finally {
    for (const w of [ws, freeWs]) sql(`set statement_timeout = 0; delete from contacts where workspace_id = '${w}' and name like 'n%'; delete from workspaces where id = '${w}';`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
