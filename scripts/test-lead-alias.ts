// 고객 서비스(lead) MCP 별칭 시험(DB 없이): 기존 도구 이름과 lead_ 이름이 둘 다 등록되고 같은 핸들러를 부른다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-lead-alias.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SECRET_KEY = "x";
const { leadAlias } = await import("../src/lib/mcp/guard");
const { registerContacts } = await import("../src/lib/mcp/contacts");
const { registerContactAdmin } = await import("../src/lib/mcp/contact-admin");
const tools: Record<string, unknown> = {};
const fake = { registerTool: (n: string, _c: unknown, h: unknown) => { tools[n] = h; } } as never;
registerContacts(leadAlias(fake)); registerContactAdmin(leadAlias(fake));
const old = ["search_contacts", "get_contact", "update_contact", "add_contact_tags", "remove_contact_tags", "list_contact_fields", "list_merge_candidates", "merge_contacts", "delete_contact", "list_saved_searches", "save_search", "delete_search"];
for (const n of old) { assert.equal(typeof tools[n], "function", n); assert.equal(tools[`lead_${n}`], tools[n], `lead_${n} 은 같은 핸들러`); }
assert.equal(Object.keys(tools).length, old.length * 2, "그 밖의 도구는 없다");
console.log("lead-alias: ok");
