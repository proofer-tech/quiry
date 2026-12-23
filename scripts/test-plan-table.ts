// 앱의 플랜 판정(src/lib/plan-table.ts)이 DB 의 plans, features 시드와 plan_value, can_use 와 같은지 고정한다.
// 마이그레이션 SQL 의 insert 값을 읽어 SEED 와 비교한다(눈으로 맞추지 않는다).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEED, hasFeature, planLimit, plansWithFeature, plansWithLimit } from "../src/lib/plan-table";

const dir = new URL("../supabase/migrations/", import.meta.url);
const plansSql = readFileSync(new URL("20261222010000_plans_table.sql", dir), "utf8");
const featSql = readFileSync(new URL("20261222020000_plan_features_seed.sql", dir), "utf8");
const bizSql = readFileSync(new URL("20261222020100_business_features.sql", dir), "utf8"); // 79a236d2: 시드 위에 겹쳐 쓴다

// plans 시드: ('free', 100000, 1000, 1, 1, 1, 1, 0) 꼴(null 포함)
const cols = ["monthly_credits", "contact_limit", "workspace_limit", "form_limit", "webhook_limit", "attach_gb", "rank"] as const;
const seedBlock = plansSql.split("insert into public.plans")[1].split("on conflict")[0];
const rows = [...seedBlock.matchAll(/\('(free|business|partner)',\s*([^)]*)\)/g)];
assert.equal(rows.length, 3, "plans 시드 3줄");
for (const m of rows) {
  const v = m[2].split(",").map((x) => x.trim()).map((x) => (x === "null" ? null : Number(x)));
  const sql = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
  const app = SEED.plans[m[1]];
  for (const c of cols) assert.equal(app[c], sql[c], `${m[1]}.${c}`);
}
// features 시드
const pairs = (sql: string) => [...sql.matchAll(/\('(\w+)',\s*'(\w+)'\)/g)].map((m) => [m[1], m[2]] as const);
const feats: Record<string, string> = Object.fromEntries(pairs(featSql));
for (const k of bizSql.match(/delete from public\.features where key in \(([^)]*)\)/)![1].match(/\w+/g)!.filter((x) => x !== "key")) delete feats[k];
Object.assign(feats, Object.fromEntries(pairs(bizSql.split("insert into public.features")[1]))); // 마이그레이션의 update 는 같은 키의 insert 값과 같다
// 847a3528: 개별팩 마이그레이션이 기능 5개와 app_pack 열을 더한다
const packSql = readFileSync(new URL("20261223010000_app_packs.sql", dir), "utf8");
const trip = (sql: string) => [...sql.matchAll(/\('(\w+)',\s*'(\w+)',\s*'(\w+)'\)/g)].map((m) => [m[1], m[2], m[3]] as const);
const featApp: Record<string, string> = {};
for (const [k, min, app] of trip(packSql.split("insert into public.features")[1].split("on conflict")[0])) { feats[k] = min; featApp[k] = app; }
for (const m of packSql.matchAll(/update public\.features set app_pack = '(\w+)' where key (?:= '(\w+)'|in \(([^)]*)\))/g)) for (const k of (m[2] ?? m[3]).match(/\w+/g)!) featApp[k] = m[1];
assert.deepEqual(feats, SEED.features);
assert.deepEqual(featApp, SEED.featureApp);
// app_packs 시드: ('chat', 'chat', 29000, 590000)
const packRows = [...packSql.split("insert into public.app_packs")[1].split("on conflict")[0].matchAll(/\('(\w+)',\s*'(\w+)',\s*(\d+),\s*(\d+)\)/g)];
assert.equal(packRows.length, Object.keys(SEED.appPacks).length, "app_packs 시드 줄 수");
for (const m of packRows) assert.deepEqual(SEED.appPacks[m[1]], { code: m[1], app: m[2], price_won: Number(m[3]), monthly_credits: Number(m[4]) }, `app_packs ${m[1]}`);
assert.match(packSql, /greatest\(r, 100000\)/); // PACK_CONTACT_LIMIT 과 같다
assert.match(bizSql, /update public\.plans set send_domain_limit = 1 where code = 'free'/);
assert.equal(SEED.plans.free.send_domain_limit, 1);
assert.equal(SEED.plans.business.send_domain_limit, null);

// can_use 와 plan_value 판정(psql 로 확인한 값과 같다)
assert.equal(hasFeature("free", "hide_brand"), false);
assert.equal(hasFeature("business", "hide_brand"), true); // 79a236d2: Business 에 연다
assert.equal(hasFeature("partner", "hide_brand"), true);
assert.equal(hasFeature("partner", "nope"), false); // 모르는 기능
assert.equal(hasFeature(null, "hide_brand"), false);
assert.equal(hasFeature({ plan: "business", plan_override: { features: { hide_brand: true } } }, "hide_brand"), true); // 덮기
assert.equal(hasFeature({ plan: "partner", plan_override: { features: { hide_brand: false } } }, "hide_brand"), false);
assert.equal(planLimit("free", "contact_limit"), 1000);
assert.equal(planLimit("business", "contact_limit"), 100000);
assert.equal(planLimit("partner", "contact_limit"), null);
const pk = (plan: string, ...p: string[]) => ({ plan, workspace_app_packs: p.map((pack) => ({ pack })) });
assert.equal(planLimit(pk("free", "chat"), "monthly_credits"), 590000);
assert.equal(planLimit(pk("free", "chat", "form"), "monthly_credits"), 980000);
assert.equal(planLimit(pk("free"), "monthly_credits"), 100000);
assert.equal(planLimit({ ...pk("free", "chat"), plan_override: { monthly_credits: 7 } }, "monthly_credits"), 7);
assert.equal(planLimit(pk("business", "chat"), "monthly_credits"), planLimit("business", "monthly_credits"));
assert.equal(planLimit({ plan: "business", plan_override: { contact_limit: 5 } }, "contact_limit"), 5);
assert.equal(planLimit({ plan: "free", plan_override: { contact_limit: null } }, "contact_limit"), null); // json null 은 무제한
assert.deepEqual(plansWithLimit("workspace_limit"), ["free"]);
assert.deepEqual(plansWithFeature("consent_notice_mail"), ["business", "partner"]);
console.log("plan-table ok");

// 변경 전 분기와 같은 결과: 예전에는 plan === "partner" 인지로 모든 기능을, plan === "free" 인지로 한도를 갈랐다.
for (const plan of ["free", "partner"]) {
  for (const key of Object.keys(SEED.features)) assert.equal(hasFeature(plan, key), plan === "partner", `${plan} ${key}`);
  const old = plan === "free" ? { contact_limit: 1000, workspace_limit: 1, form_limit: 1, webhook_limit: 1 } : { contact_limit: null, workspace_limit: null, form_limit: null, webhook_limit: null };
  for (const [k, v] of Object.entries(old)) assert.equal(planLimit(plan, k as "contact_limit"), v, `${plan} ${k}`);
}
console.log("plan-table parity with old branches ok");
