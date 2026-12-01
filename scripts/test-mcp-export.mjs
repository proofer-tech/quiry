// MCP 내보내기와 접속 표시 시험(DB 불필요). 실행: npx -y tsx --conditions=react-server scripts/test-mcp-export.mjs
import assert from "node:assert/strict";
import { registerExport } from "../src/lib/mcp/export.ts";

// 권한: 도구를 가짜 서버에 등록해 부른다. 키가 없으면 DB 전에 거부되고, 있으면 거부가 아닌 다음 단계(여기선 DB 없음 오류)로 간다.
const tools = {};
registerExport({ registerTool: (n, _d, h) => { tools[n] = h; } });
const ctx = (keys) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: "w", accountId: "a", keys: new Set(keys) } } } } });
const u = "00000000-0000-4000-8000-000000000000";
const isDenied = (r) => r?.isError && /permission/.test(r.content[0].text);
for (const n of ["export_workspace", "export_contacts_csv"]) {
  assert.ok(isDenied(await tools[n]({}, ctx(["conversation.read.all"]))), n + " denied");
  assert.ok(!isDenied(await tools[n]({}, ctx(["workspace.export"])).catch((e) => e)), n + " allowed");
}
for (const n of ["set_presence", "clear_presence"]) {
  assert.ok(isDenied(await tools[n]({ conversation_id: u }, ctx(["workspace.export"]))), n + " denied");
  assert.ok(!isDenied(await tools[n]({ conversation_id: u }, ctx(["conversation.read.assigned"])).catch((e) => e)), n + " allowed");
}
console.log("ok");
