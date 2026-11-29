// MCP 알림 설정 도구 시험(DB 불필요). 실행: npx -y tsx --conditions=react-server scripts/test-mcp-notifications.mjs
import assert from "node:assert/strict";
import { registerNotifications } from "../src/lib/mcp/notifications.ts";
import { isHttpsUrl, clampNum, typesOnly } from "../src/lib/notify/self-service.ts";

assert.ok(isHttpsUrl("https://a.example/x") && !isHttpsUrl("http://a.example") && !isHttpsUrl("https://") && !isHttpsUrl("ftp://a"));
assert.equal(clampNum(999999, 0, 100, 5), 100); assert.equal(clampNum("x", 0, 100, 5), 5);
assert.deepEqual(typesOnly(["message.from_contact", "bad"]), ["message.from_contact"]);

const tools = {};
registerNotifications({ registerTool: (n, _d, h) => { tools[n] = h; } });
const ctx = (keys) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "w", accountId: "a", keys: new Set(keys) } } } } });
const u = "00000000-0000-4000-8000-000000000000";
const A = "notification.adapter.manage", R = "notification.rule.manage", S = "notification.subscribe.self";
const isDenied = (r) => r?.isError && /permission/.test(r.content[0].text);
// [도구, 인자, 필요한 키]
const cases = [
  ["save_notification_rules", {}, R], ["set_adapter_enabled", { id: u, enabled: true }, A], ["add_webhook", { url: "https://a.example", site_id: null }, A],
  ["update_webhook_url", { id: u, url: "https://a.example" }, A], ["save_webhook_config", { id: u, name: "", config: {}, site_id: null }, A],
  ["delete_webhook", { id: u }, A], ["preview_webhook", { config: {}, site_id: null }, A], ["test_webhook", { id: u }, A],
  ["list_webhook_deliveries", { id: u }, A], ["reveal_webhook_secret", { id: u }, A], ["rotate_webhook_secret", { id: u }, A],
  ["set_notify_sites", { site_ids: [] }, S], ["save_email_subscription", { types: [], enabled: true }, S],
  ["update_subscription", { id: u, types: [], enabled: true }, S], ["remove_subscription", { id: u }, S], ["send_test_notification", {}, S],
];
for (const [n, a, key] of cases) {
  const other = [A, R, S].find((k) => k !== key);
  assert.ok(isDenied(await tools[n](a, ctx([other]))), n + " denied");
  assert.ok(!isDenied(await tools[n](a, ctx([key])).catch((e) => e)), n + " allowed");
}
// 조회는 세 키 중 하나, 없으면 거부
assert.ok(isDenied(await tools.list_notification_settings({}, ctx(["audit.read"]))));
assert.ok(!isDenied(await tools.list_notification_settings({}, ctx([S])).catch((e) => e)));
console.log("ok", cases.length + 1, "tools");
