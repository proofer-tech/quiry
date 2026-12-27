// API, MCP 가 source=import 로 적은 동의는 크레딧이 지금처럼 빠지고, 경로, 증빙, IP 는 meta 에 남는다(가져오기 번호 5, 32).
// 로컬 QA DB(README)에서 트랜잭션 하나로 돌리고 rollback 한다. DB 가 꺼져 있으면 SKIP.
// 실행: npx -y tsx --conditions=react-server scripts/test-consent-api-credit.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeConsents, type ConsentApiDeps } from "../src/lib/consent-api";

const URL_ = process.env.QA_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const psql = (sql: string) => execFileSync("psql", [URL_, "-XqAt", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });

async function main() {
  try { psql("select 1"); } catch { console.log("SKIP consent api credit (로컬 QA DB 가 꺼져 있어요)"); return; }
  // writeConsents 가 cmd_consent 에 넘기는 인자를 그대로 받는다
  let args: Record<string, unknown> = {};
  const d: ConsentApiDeps = {
    async contact() { return "00000000-0000-0000-0000-0000000fb3a2"; },
    async item() { return { id: "00000000-0000-0000-0000-0000000fb3a3" }; },
    async text() { return null; },
    async write(_ws, _actor, _action, a) { args = a; return { event_id: 1 }; },
  };
  const ws = "00000000-0000-0000-0000-0000000fb3a1";
  const [r] = await writeConsents(d, ws, null, [{ external_id: "u", item: "i", action: "grant", source: "import", path: "가입 화면", evidence: "체크박스", ip: "203.0.113.7" }], { via: "api" });
  assert.equal(r.ok, true);
  const json = JSON.stringify(args).replaceAll("'", "''");
  const out = psql(`begin;
insert into workspaces (id, slug, name) values ('${ws}', 't-fb3a46aa', 't');
insert into credit_buckets (workspace_id, kind, amount, remaining) values ('${ws}', 'grant', 1000, 1000);
insert into widgets (id, workspace_id, key, name, page_slug, allowed_origins) values ('00000000-0000-0000-0000-0000000fb3a4', '${ws}', 'main', 't', 't-fb3a46aa', '{}');
insert into contacts (id, workspace_id, external_id) values ('00000000-0000-0000-0000-0000000fb3a2', '${ws}', 'u');
select set_config('quiry.consent_cmd', '1', true);
insert into consent_items (id, workspace_id, widget_id, name) values ('00000000-0000-0000-0000-0000000fb3a3', '${ws}', '00000000-0000-0000-0000-0000000fb3a4', 't');
select cmd_consent('${ws}', null, 'grant', '${json}'::jsonb);
select json_build_object('source', source, 'deduct', deduct_state, 'meta', meta,
  'used', (select count(*) from credit_ledger l where l.workspace_id = '${ws}' and l.ref_id = e.id::text)) from consent_events e where workspace_id = '${ws}';
rollback;`);
  const row = JSON.parse(out.trim().split("\n").at(-1)!) as { source: string; deduct: string; meta: Record<string, string>; used: number };
  assert.equal(row.source, "import");
  assert.equal(row.deduct, "paid");
  assert.ok(row.used > 0, "크레딧 장부에 차감이 남는다");
  assert.deepEqual(row.meta, { via: "api", path: "가입 화면", evidence: "체크박스", subject_ip: "203.0.113.7" });
  console.log("consent api credit ok");
}
main().catch((e) => { console.error(e); process.exit(1); });
