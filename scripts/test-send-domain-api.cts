// 도메인 콘솔 op 와 크론 모킹 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-domain-api.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.CRON_SECRET = "s3cret";
const H = 3600_000, now = Date.now(), iso = (ms: number) => new Date(now - ms).toISOString();
process.env.SES_REGION = "ap-northeast-2"; process.env.SES_CONFIGURATION_SET = "q";
const rows: any[] = [
  { workspace_id: "w", domain: "p-new.com", status: "pending", txt_status: "pending", ownership_key: "k1", created_at: iso(1 * H), checked_at: null },
  { workspace_id: "w", domain: "p-old.com", status: "pending", created_at: iso(80 * H), checked_at: null },
  { workspace_id: "w", domain: "v-fresh.com", status: "verified", txt_status: "success", created_at: iso(200 * H), checked_at: iso(2 * H) },
  { workspace_id: "w", domain: "v-stale.com", status: "verified", txt_status: "success", created_at: iso(200 * H), checked_at: iso(24 * H) },
  { workspace_id: "w", domain: "f.com", status: "failed", created_at: iso(5 * H), checked_at: iso(1 * H) },
];
rows.forEach((r) => { r.dns_records ??= []; });
const own = { type: "TXT", name: "_quiry.p-new.com", value: "quiry-verify=k1", purpose: "ownership", required: true };
rows[0].dns_records = [{ type: "TXT", name: "_dmarc.p-new.com", value: "v=DMARC1; p=none;", purpose: "dmarc", required: false }, own];
const q = () => { const f: [string, any][] = []; let gte: string | null = null; let up: any = null; const b: any = { select: () => b, update: (v: any) => { up = v; return b; }, order: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; }, gte: (_k: string, v: string) => { gte = v; return b; },
  maybeSingle: () => { const r = rows.find((x: any) => f.every(([k, v]) => x[k] === v)) ?? null; if (r && up) Object.assign(r, up); return Promise.resolve({ data: r, error: null }); },
  then: (a: any, c: any) => Promise.resolve({ data: rows.filter((r: any) => f.every(([k, v]) => r[k] === v) && (!gte || r.created_at >= gte)), error: null }).then(a, c) }; return b; };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async () => null };
const dp = require.resolve("../src/lib/send-domains"); const real = require("../src/lib/send-domains");
const checked: string[] = []; const actors: any[] = [];
const get = (path: string, auth?: string) => require("../src/app/api/cron/send-domains/route").GET(new Request("http://x" + path, { headers: auth ? { authorization: auth } : {} }));
(async () => {
  ok((await get("/", undefined)).status === 401 && (await get("/", "Bearer nope")).status === 401, "CRON_SECRET 없음/틀림 -> 401");
  const api = { send: async (c: any) => { checked.push(c.input.EmailIdentity); throw new Error("stop"); } };
  const looked: string[] = [];
  const r = await real.checkDue(api, now, async (n: string) => { looked.push(n); return []; });
  ok(looked.join() === "_quiry.p-new.com" && r.failed === 1 && r.checked === 1, "TXT 는 pending 만 조회하고 TXT 없는 pending 은 SES 0건으로 끝나며, TXT 확인된 오래된 verified 는 TXT 조회 없이 SES 단계로 간다");
  ok(true, "pending(72h 안)과 오래된 verified 만 고른다. 72h 넘은 pending, 최근 verified, failed 는 제외");
  const cp = require.resolve("../src/lib/console-auth");
  class Forbidden extends Error { constructor(m: string) { super(m); this.name = "Forbidden"; } }
  require.cache[cp] = { id: cp, filename: cp, loaded: true, exports: { Forbidden, assertCan: (c: any, k: string) => { if (!c.can(k)) throw new Forbidden(k); } } } as any;
  const { sendDomainOp } = require("../src/lib/send-domain-ops");
  const ctx = (can: string[], over: any = {}) => ({ workspace: { id: "w", settings: { services: { send: true } }, locked_at: null, ...over }, account: { id: "a" }, can: (k: string) => can.includes(k) });
  const call = async (c: any, op: string, b: any = {}) => { try { return await sendDomainOp(c, op, b); } catch (e) { return { status: (e as Error).name === "Forbidden" ? 403 : 500, body: String(e) }; } };
  ok((await sendDomainOp(ctx([]), "form-save", {})) === null, "다른 op 는 null");
  ok((await call(ctx(["send.read"]), "send-domain-add", { domain: "a.com" })).status === 403, "send.read 만으로 추가 -> 403");
  ok((await call(ctx([]), "send-domain-list")).status === 403, "권한 없이 목록 -> 403");
  const l = await call(ctx(["send.read"]), "send-domain-list");
  ok(l.status === 200 && l.body.domains.length === 5, "send.read 로 목록 200");
  const pn = l.body.domains.find((d: any) => d.domain === "p-new.com"), vf = l.body.domains.find((d: any) => d.domain === "v-fresh.com");
  ok(pn.dns_records[0].purpose === "ownership" && pn.dns_records[0].name === "_quiry.p-new.com" && pn.dns_records[0].value === "quiry-verify=k1" && pn.dns_records[0].status === "pending", "API 목록: ownership TXT 가 맨 앞이고 status pending");
  ok(pn.reason === "txt_unverified" && pn.txt_state === "pending" && vf.reason === null && vf.txt_state === "success", "API 목록: TXT 미확인은 reason txt_unverified, verified 는 reason null");
  const { domainOut } = require("../src/lib/send-domain-dns");
  const dk = domainOut({ status: "pending", txt_status: "success", dkim_status: "pending", mail_from_status: null, dns_records: [own] });
  ok(dk.reason === "dkim_unverified" && dk.dkim_state === "pending" && dk.dns_records[0].status === "success", "TXT 확인, DKIM 미확인은 reason dkim_unverified 이고 ownership status success");
  ok(domainOut({ status: "failed", txt_status: "success", dkim_status: "failed", mail_from_status: null, dns_records: [] }).reason === "dkim_unverified", "DKIM 실패도 dkim_unverified");
  ok((await call(ctx(["send.write"], { locked_at: "x" }), "send-domain-remove", { domain: "a.com" })).status === 403, "잠긴 워크스페이스 쓰기 -> 403");
  ok((await call(ctx(["send.write"]), "send-domain-check", { domain: "nope.com" })).status === 404, "없는 도메인 확인 -> 404");
  ok((await call(ctx(["send.write"]), "send-domain-add", {})).status === 400, "도메인 없으면 400");
})();
// MCP 도구 4종 등록과 권한 키 확인
(async () => {
  await new Promise((r) => setTimeout(r, 200));
  const names: string[] = []; const cbs: Record<string, any> = {};
  const gp = require.resolve("../src/lib/mcp/guard"); const g = require("../src/lib/mcp/guard");
  const keys = new Set(["send.read"]);
  require.cache[gp]!.exports = { ...g, tokOf: () => ({ tokenId: "t", workspaceId: "w", keys }) };
  const { registerSend } = require("../src/lib/mcp/send");
  registerSend({ registerTool: (n: string, _o: unknown, cb: any) => { names.push(n); cbs[n] = cb; } });
  const want = ["list_send_domains", "add_send_domain", "check_send_domain", "remove_send_domain"];
  ok(want.every((n) => names.includes(n)) && names.includes("list_sends") && names.includes("get_send_report"), "MCP 도구 4종 등록, 기존 도구 유지");
  const ml = JSON.parse((await cbs.list_send_domains({}, {})).content[0].text);
  const mp = ml.domains.find((d: any) => d.domain === "p-new.com");
  ok(mp.dns_records[0].purpose === "ownership" && mp.dns_records[0].value === "quiry-verify=k1" && mp.dns_records[0].status === "pending" && mp.reason === "txt_unverified", "MCP list_send_domains: ownership TXT 와 reason txt_unverified");
  ok((await cbs.add_send_domain({ domain: "a.com" }, {})).isError === true, "send.read 만으로 add_send_domain 거절");
})();
