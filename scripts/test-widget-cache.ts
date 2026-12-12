// loadWidget 메모리 캐시 무효화 검증. fetch 를 가짜로 바꿔 DB 응답을 돌려준다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-widget-cache.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
let offset = 1, calls = 0;
globalThis.fetch = (async (u: string | URL | Request) => {
  const url = String(u); calls++;
  const body = url.includes("/workspaces") ? { id: "w", slug: "acme", name: "A", theme: {}, settings: {} } : { id: "i", key: "main", theme_override: { launcher: { offsetX: offset } } };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const { loadWidget, forgetWidget, purgeWidgetConfig, widgetCacheTags } = await import("../src/lib/widget");
const off = async () => ((await loadWidget("acme", "main")).widget.theme_override as { launcher: { offsetX: number } }).launcher.offsetX;
assert.equal(await off(), 1); offset = 2;
assert.equal(await off(), 1, "캐시가 살아 있어야 한다");
await purgeWidgetConfig("acme", "main");
assert.equal(await off(), 2, "키 단위 무효화 뒤 새 값");
offset = 3; await purgeWidgetConfig("acme");
assert.equal(await off(), 3, "워크스페이스 단위 무효화 뒤 새 값");
offset = 4; await purgeWidgetConfig("other"); assert.equal(await off(), 3, "다른 워크스페이스는 건드리지 않는다");
// CDN 호출이 던져도 삼킨다
process.env.VERCEL = "1"; offset = 5;
await purgeWidgetConfig("acme", "main"); assert.equal(await off(), 5);
assert.equal(widgetCacheTags("a/b", "k.1"), "qw-a_b,qw-a_b-k_1");
// 잠긴 워크스페이스(locked_at)는 삭제 예약처럼 위젯 로더가 닫는다
const real = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request) => String(u).includes("/workspaces")
  ? new Response(JSON.stringify({ id: "w", slug: "locked", name: "L", theme: {}, settings: {}, locked_at: "2026-12-01T00:00:00Z" }), { status: 200, headers: { "content-type": "application/json" } })
  : real(u)) as typeof fetch;
await assert.rejects(() => loadWidget("locked", "main"), (e: { status?: number }) => e.status === 404, "잠긴 워크스페이스는 404");
// 연락처 1,000명 초과(contact_locked_at)는 위젯을 닫지 않는다: 새 문의를 계속 받아 둔다
globalThis.fetch = (async (u: string | URL | Request) => String(u).includes("/workspaces")
  ? new Response(JSON.stringify({ id: "w", slug: "over", name: "O", theme: {}, settings: {}, locked_at: null, contact_locked_at: "2026-12-13T00:00:00Z" }), { status: 200, headers: { "content-type": "application/json" } })
  : new Response(JSON.stringify({ id: "i", key: "main", theme_override: {} }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
assert.equal((await loadWidget("over", "main")).widget.key, "main", "연락처 초과 워크스페이스도 위젯은 열린다");
console.log("ok");
