// 게시할 때 알리기 기본값 시험(가짜 PostgREST, DB 와 메일 없음): 조건 3개를 하나씩 어긴 경우, 모두 만족, 이관, MCP 의 notify 생략과 명시.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-term-notify-default.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const TEXT = "00000000-0000-4000-8000-000000000001", ITEM = "00000000-0000-4000-8000-000000000002";
const day = (n: number) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
let granted = 3, draftBody = "새 본문", draftEff = day(20);
const published: Record<string, unknown>[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) { if (last === "cmd_consent") published.push(JSON.parse(raw).p_args); return json({ id: TEXT, notify_at: null }); }
    if (req.method === "HEAD") { res.setHeader("content-range", `*/${last === "consents" ? granted : 0}`); return res.end(); }
    if (last === "workspaces") { const r = { id: "w", slug: "w", name: "w", plan: "partner", settings: {}, locked_at: null, deleted_at: null }; return json(single ? r : [r]); }
    if (last === "consent_items") return json([{ id: ITEM, name: "이용약관", template_key: null, widget_id: "g" }]);
    if (last === "consent_texts") {
      if (u.searchParams.get("id")) return json({ item_id: ITEM, effective_on: draftEff, body: draftBody, published_at: null });
      return json([{ id: "p1", version: "v1", effective_on: day(-30), seq: 1, body: "옛 본문\n", published_at: "2026-01-01T00:00:00Z", published_by: null, notify_at: null }]);
    }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

// 1. 공통 함수
const { notifyByDefault, priorVers } = await import("../src/lib/term-notice-rule");
const { pickCompare } = await import("../src/lib/term-notify");
const now = new Date("2026-12-26T12:00:00+09:00");
const vs = [{ effective_on: "2027-03-01", body: "먼 미래" }, { effective_on: "2027-01-10", body: "새 본문" }, { effective_on: "2026-12-09", body: "옛 본문" }];
const base = { consenters: 1, effectiveOn: "2027-01-10", prior: priorVers(vs, "새 본문") };
assert.equal(notifyByDefault(base, now), true, "모두 만족(같은 시행일 판은 비교하지 않는다)");
assert.equal(notifyByDefault({ ...base, consenters: 0 }, now), false, "동의자 없음");
assert.equal(notifyByDefault({ ...base, effectiveOn: "2027-01-01" }, now), false, "시행일 7일 안쪽");
assert.equal(notifyByDefault({ ...base, effectiveOn: "2027-01-02" }, now), true, "딱 7일은 보낼 수 있다");
assert.equal(notifyByDefault({ ...base, prior: priorVers(vs, "옛 본문 \r\n") }, now), false, "본문 같음(줄바꿈, 끝 공백 무시)");
assert.equal(notifyByDefault({ ...base, prior: [] }, now), false, "첫 판");
assert.equal(notifyByDefault({ ...base, postedOn: "2026-12-01" }, now), false, "이관(posted_on)");
assert.equal(notifyByDefault({ ...base, effectiveOn: "2026-12-01" }, now), false, "이관(지난 시행일)");
// 비교 판이 메일의 pickCompare 와 같다
const versions = vs.map((v, i) => ({ id: `v${i}`, version: v.effective_on, effectiveOn: v.effective_on }));
for (const eff of ["2027-01-10", "2027-02-01", "2027-04-01"]) assert.equal(pickCompare({ textId: "n", effectiveOn: eff, versions, prevVersion: null }, null), vs.find((v) => v.effective_on < eff)!.effective_on);

// 2. MCP publish_consent_text
const { registerConsent } = await import("../src/lib/mcp/consent");
type H = (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerConsent({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const ctx = { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", workspaceId: "w", accountId: "a", keys: new Set(["term.write"]) } } } } };
const pub = (a: Record<string, unknown> = {}) => tools.publish_consent_text({ text_id: TEXT, deploy_note: "메모", agreed: true, ...a }, ctx);

const r = await pub();
assert.ok(r.isError && r.content[0].text.startsWith("notify_required:"), r.content[0].text);
assert.ok(r.content[0].text.includes("3명") && r.content[0].text.includes("consenters로 알리거나 none으로 알리지 않겠다고 명시하세요"), r.content[0].text);
assert.equal(published.length, 0, "멈추면 게시하지 않는다");
for (const notify of ["none", "consenters"]) assert.ok(!(await pub({ notify })).isError, notify);
assert.deepEqual(published.map((p) => p.notify), ["none", "consenters"]);
// 조건이 아니면 지금처럼 none
const passes = async (why: string, a: Record<string, unknown> = {}) => { published.length = 0; const x = await pub(a); assert.ok(!x.isError, `${why}: ${x.content[0].text}`); assert.equal(published[0].notify, "none", why); };
granted = 0; await passes("동의자 없음"); granted = 3;
await passes("7일 안쪽", { effective_on: day(3) });
draftBody = "옛 본문"; await passes("본문 같음"); draftBody = "새 본문";
await passes("이관(지난 시행일)", { effective_on: day(-10), posted_on: day(-12) });
await passes("이관(posted_on)", { posted_on: day(-1) });
draftEff = day(-5); await passes("초안의 지난 시행일");
console.log("ok");
srv.close();
