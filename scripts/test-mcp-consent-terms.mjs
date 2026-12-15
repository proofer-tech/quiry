// MCP 약관 작성 도구 권한과 배포 확인 시험(DB 불필요). 실행: npx -y tsx --conditions=react-server scripts/test-mcp-consent-terms.mjs
import assert from "node:assert/strict";
import { registerConsent } from "../src/lib/mcp/consent.ts";

const tools = {};
registerConsent({ registerTool: (n, _d, h) => { tools[n] = h; } });
for (const n of ["list_consent_items", "get_consent_item", "create_consent_draft", "update_consent_draft", "publish_consent_text"]) assert.ok(tools[n], n + " registered");
const ctx = (keys) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "w", accountId: "a", keys: new Set(keys) } } } } });
const u = "00000000-0000-4000-8000-000000000000";
const isDenied = (r) => r?.isError && /permission/.test(r.content[0].text);
const args = { create_consent_draft: { item_id: u, effective_on: "2026-01-01", body: "x" }, update_consent_draft: { text_id: u, body: "x" }, publish_consent_text: { text_id: u, deploy_note: "n", agreed: true } };
for (const n of Object.keys(args)) {
  assert.ok(isDenied(await tools[n](args[n], ctx(["term.read"]))), n + " denied with term.read only");
  assert.ok(!isDenied(await tools[n](args[n], ctx(["term.write"])).catch((e) => e)), n + " allowed with term.write"); // DB 없음 오류까지 가면 통과
}
for (const n of ["list_consent_items", "get_consent_item"]) assert.ok(isDenied(await tools[n]({ item_id: u }, ctx(["term.write"]))), n + " needs term.read");
// 배포 확인: 거절은 DB 전에 일어나므로 DB 없이 판정된다. 키 검사 뒤 workspace 잠금 조회가 먼저라 DB 오류도 가능하다
const pub = async (a) => tools.publish_consent_text({ text_id: u, ...a }, ctx(["term.write"])).catch((e) => e);
const needs = (r) => r?.isError && /agreed/.test(r.content?.[0]?.text ?? "");
assert.ok(needs(await pub({ deploy_note: "n" })), "no agreed rejected");
assert.ok(needs(await pub({ deploy_note: "n", agreed: false })), "agreed false rejected");
assert.ok(needs(await pub({ deploy_note: "  ", agreed: true })), "blank note rejected");
assert.ok(!needs(await pub({ deploy_note: "n", agreed: true })), "agreed + note passes the check");
console.log("ok");
