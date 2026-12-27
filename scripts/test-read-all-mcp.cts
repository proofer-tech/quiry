// scripts/test-read-all-misc.sh 가 같은 시드로 부른다. MCP list_conversations 가 가장 오래된 문의를 이름(q 만)과 메시지 본문(상세 조건)으로 찾는지 본다.
import assert from "node:assert/strict";

// react-server 조건에서는 next/navigation 이 깨지고, 조건 없이는 server-only 가 던진다: server-only 만 빈 모듈로 바꾼다
require.cache[require.resolve("server-only")] = { id: "server-only", filename: "server-only", loaded: true, exports: {}, children: [], paths: [] } as never;

const tok = { tokenId: "t", workspaceId: "e1000000-0000-4000-8000-000000000001", accountId: "e3000000-0000-4000-8000-000000000003", keys: new Set(["conversation.read.all"]) };

async function main() {
  const { registerConversations } = require("../src/lib/mcp/conversations") as typeof import("../src/lib/mcp/conversations");
  let tool!: (a: unknown, c: unknown) => Promise<{ content: { text: string }[] }>;
  registerConversations({ registerTool: (n: string, _c: unknown, h: typeof tool) => { if (n === "list_conversations") tool = h; } } as never);
  const found = async (a: object) => (JSON.parse((await tool({ status: "all", unread_only: false, date_by: "last_message", limit: 50, ...a }, { http: { authInfo: { extra: { tok } } } })).content[0].text) as unknown[]).length;
  assert.equal(await found({ q: "long" }), 1, "q 만: 옛 문의의 고객 이름");
  assert.equal(await found({ q: "x1100", search_in: ["message"] }), 1, "본문 검색: 옛 문의의 메시지");
  console.log("ok test-read-all-mcp");
}
main().catch((e) => { console.error(e); process.exit(1); });
