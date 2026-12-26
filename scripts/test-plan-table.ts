// 앱의 플랜 판정(src/lib/plan-table.ts)이 DB 의 plans, features 시드와 plan_value, can_use 와 같은지 고정한다.
// 마이그레이션 SQL 의 insert 값을 읽어 SEED 와 비교한다(눈으로 맞추지 않는다).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEED, BUSINESS_PRICE_WON, BUSINESS_BILLED_WON, exceedsBusiness, hasFeature, planLimit, plansWithFeature, plansWithLimit } from "../src/lib/plan-table";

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
// 46bef18a: 설문 임베드와 묶음 발신자를 Business 로 내린다
const embedSql = readFileSync(new URL("20261226130000_business_form_embed_send_senders.sql", dir), "utf8");
for (const k of embedSql.match(/update public\.features set min_plan = 'business' where key in \(([^)]*)\)/)![1].match(/\w+/g)!) feats[k] = "business";
assert.deepEqual(feats, SEED.features);
assert.deepEqual(featApp, SEED.featureApp);
// app_packs 시드: 최초 마이그레이션 값에 20261225060000 의 update 를 덮어 확정 요금과 비교한다
const packRows = [...packSql.split("insert into public.app_packs")[1].split("on conflict")[0].matchAll(/\('(\w+)',\s*'(\w+)',\s*(\d+),\s*(\d+)\)/g)];
assert.equal(packRows.length, Object.keys(SEED.appPacks).length, "app_packs 시드 줄 수");
const dbPacks: Record<string, { code: string; app: string; price_won: number; monthly_credits: number }> = {};
for (const m of packRows) dbPacks[m[1]] = { code: m[1], app: m[2], price_won: Number(m[3]), monthly_credits: Number(m[4]) };
// 0c95aeb4: 확정 요금 마이그레이션이 시드 값을 덮는다
const priceSql = readFileSync(new URL("20261225060000_plan_price_update.sql", dir), "utf8");
for (const m of priceSql.matchAll(/update public\.app_packs set price_won = (\d+),\s*monthly_credits = (\d+) where code (?:= '(\w+)'|in \(([^)]*)\))/g)) for (const k of (m[3] ?? m[4]).match(/\w+/g)!) { dbPacks[k].price_won = Number(m[1]); dbPacks[k].monthly_credits = Number(m[2]); }
for (const k of Object.keys(dbPacks)) assert.deepEqual(SEED.appPacks[k], dbPacks[k], `app_packs ${k}`);
const biz = priceSql.match(/update public\.plans set price_won = (\d+) where code = 'business'/)!;
assert.equal(Number(biz[1]), BUSINESS_BILLED_WON, "plans.business 청구액(VAT 포함)");
assert.equal(BUSINESS_BILLED_WON, 42900);
assert.equal(BUSINESS_PRICE_WON, 39000);
// 개별팩 합 안내: chat + send = 39,800 > Business+ 39,000
assert.equal(exceedsBusiness(SEED.appPacks.chat.price_won + SEED.appPacks.send.price_won), true);
assert.equal(exceedsBusiness(39000), false);
assert.equal(exceedsBusiness(SEED.appPacks.chat.price_won + SEED.appPacks.form.price_won), false);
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
assert.equal(planLimit(pk("free", "chat"), "monthly_credits"), 500000);
assert.equal(planLimit(pk("free", "chat", "form"), "monthly_credits"), 900000);
assert.equal(planLimit(pk("free"), "monthly_credits"), 100000);
assert.equal(planLimit({ ...pk("free", "chat"), plan_override: { monthly_credits: 7 } }, "monthly_credits"), 7);
assert.equal(planLimit(pk("business", "chat"), "monthly_credits"), planLimit("business", "monthly_credits"));
assert.equal(planLimit({ plan: "business", plan_override: { contact_limit: 5 } }, "contact_limit"), 5);
assert.equal(planLimit({ plan: "free", plan_override: { contact_limit: null } }, "contact_limit"), null); // json null 은 무제한
assert.deepEqual(plansWithLimit("workspace_limit"), ["free"]);
assert.deepEqual(plansWithFeature("consent_notice_mail"), ["business", "partner"]);
console.log("plan-table ok");

// Free 는 어떤 기능도 못 쓰고 partner 는 모두 쓴다. 한도는 plan === "free" 인지로 가르던 예전 분기와 같다.
for (const plan of ["free", "partner"]) {
  for (const key of Object.keys(SEED.features)) assert.equal(hasFeature(plan, key), plan === "partner", `${plan} ${key}`);
  const old = plan === "free" ? { contact_limit: 1000, workspace_limit: 1, form_limit: 1, webhook_limit: 1 } : { contact_limit: null, workspace_limit: null, form_limit: null, webhook_limit: null };
  for (const [k, v] of Object.entries(old)) assert.equal(planLimit(plan, k as "contact_limit"), v, `${plan} ${k}`);
}
console.log("plan-table parity with old branches ok");
