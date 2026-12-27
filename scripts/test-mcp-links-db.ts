// MCP 링크 도구 시험(로컬 QA DB): 만들기(규칙 위반 거절 포함), 고치기, 목록, 클릭 조회, QR, 지우기, 권한, 다른 워크스페이스 범위.
// 시험용 워크스페이스를 만들고 끝나면 지운다(다른 워커 데이터는 건드리지 않는다).
// 실행(로컬 QA DB): SUPABASE_URL=<로컬 API> SUPABASE_SECRET_KEY=<로컬 secret> npx -y tsx --conditions=react-server scripts/test-mcp-links-db.ts
import assert from "node:assert/strict";
import { db, must, rpc } from "../src/lib/db";
import { registerLinks } from "../src/lib/mcp/links";

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL ?? "")) throw new Error("local SUPABASE_URL only");
const WA = "66666666-6666-4666-8666-666666666666", WB = "77777777-7777-4777-8777-777777777777";
type R = { isError?: boolean; content: { type: string; text?: string; data?: string }[] };
const tools: Record<string, (a: unknown, c: unknown) => Promise<R>> = {};
registerLinks({ registerTool: (n: string, _d: unknown, h: never) => { tools[n] = h; } } as never);
const ctx = (ws: string, keys: string[]) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: ws, accountId: "a", keys: new Set(keys) } } } } });
const ALL = ["link.read", "link.manage"];
const call = async (name: string, a: object, ws = WA, keys = ALL) => tools[name](a, ctx(ws, keys));
const body = (r: R) => JSON.parse(r.content[0].text!);

const wipe = async () => { await db().from("workspaces").delete().in("id", [WA, WB]); };
await wipe();
must(await db().from("workspaces").insert([{ id: WA, slug: "mcp-link-a", name: "A" }, { id: WB, slug: "mcp-link-b", name: "B" }]).select("id"));
try {
  const P = [["utm_source", "LinkedIn"], ["utm_medium", "social"], ["utm_campaign", "launch"]];
  // 규칙 위반: 필수 키 빠짐, utm_ 직접 이름, qlk
  assert.ok((await call("create_link", { name: "x", target_url: "https://a.com", params: P.slice(0, 2) })).isError);
  assert.ok((await call("create_link", { name: "x", target_url: "https://a.com", params: [...P, ["utm_foo", "1"]] })).isError);
  assert.ok((await call("create_link", { name: "x", target_url: "https://a.com", params: [...P, ["qlk", "1"]] })).isError);
  assert.ok((await call("create_link", { name: "x", target_url: "javascript:alert(1)", params: P })).isError);
  // 권한: 읽기만 있으면 만들 수 없다
  assert.ok((await call("create_link", { name: "x", target_url: "https://a.com", params: P }, WA, ["link.read"])).isError);
  const made = body(await call("create_link", { name: "출시 글", target_url: "a.com/p?ref=1", params: [...P, ["branch", "Gangnam"]] }));
  assert.match(made.short_url, /\/[A-Za-z0-9]{6}$/);
  assert.equal(made.target_url, "https://a.com/p");
  assert.deepEqual(made.params, [["utm_source", "linkedin"], ["utm_medium", "social"], ["utm_campaign", "launch"], ["ref", "1"], ["branch", "Gangnam"]], "UTM 값만 소문자, 주소의 ? 뒤는 params 로");
  const id = made.id;
  const up = body(await call("update_link", { link_id: id, name: "새 이름", status: "paused", qr_logo: "none" }));
  assert.equal(up.name, "새 이름"); assert.equal(up.status, "paused"); assert.equal(up.qr_logo, "none");
  // 다른 워크스페이스 토큰에는 없는 링크
  assert.ok((await call("update_link", { link_id: id, name: "x" }, WB)).isError);
  assert.ok((await call("list_link_clicks", { link_id: id }, WB)).isError);
  assert.deepEqual(body(await call("list_links", {}, WB)), []);
  await call("update_link", { link_id: id, status: "active" });
  await rpc("cmd_link_click", { p_link: id, p_id: "mcpClick0001", p_row: { utm: { utm_source: "linkedin" }, device: "mobile", visitor: "v", qr: true } });
  const list = body(await call("list_links", { query: "linkedin" }));
  assert.equal(list.length, 1); assert.equal(list[0].clicks, 1);
  const clicks = body(await call("list_link_clicks", { link_id: id }, WA, ["link.read"]));
  assert.equal(clicks[0].id, "mcpClick0001"); assert.equal(clicks[0].qr, true);
  const png = await call("get_link_qr", { link_id: id, size: 256 });
  assert.equal(png.content[0].type, "image"); assert.ok(Buffer.from(png.content[0].data!, "base64").subarray(1, 4).toString() === "PNG");
  assert.match(png.content[1].text!, /\?q=1\nqr_url: .+\/qr\.png$/);
  const svg = await call("get_link_qr", { link_id: id, format: "svg" });
  assert.match(svg.content[0].text!, /^<svg /);
  assert.ok((await call("delete_link", { link_id: id }, WA, ["link.read"])).isError);
  assert.deepEqual(body(await call("delete_link", { link_id: id })), { ok: true });
  assert.deepEqual(body(await call("list_links", {})), []);
  // 지운 링크도 클릭 기록은 남는다
  assert.equal(body(await call("list_link_clicks", { link_id: id })).length, 1);
  const ev = must(await db().from("events").select("type").eq("aggregate_id", id).order("id")) as { type: string }[];
  assert.deepEqual([...new Set(ev.map((e) => e.type))], ["link.created", "link.updated", "link.clicked", "link.deleted"]);
  console.log("test-mcp-links-db ok");
} finally {
  await wipe();
}
