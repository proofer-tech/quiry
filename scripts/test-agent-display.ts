// 실행: npx -y tsx scripts/test-agent-display.ts
import assert from "node:assert/strict";
import { customerView, readAgentDisplay } from "../src/lib/agent-display";

const real = { name: "이지원", avatar_url: "https://x/me.png", avatar_animal: "fox", avatar_color: "blue" };
const ws = (settings: Record<string, unknown>, logo: string | null = "https://x/logo.png") =>
  ({ name: "프루퍼", theme: { name: "프루퍼 상담", logo: { light: logo } }, settings });

assert.deepEqual(readAgentDisplay({}), { name: "name", avatar: "member" });
assert.deepEqual(readAgentDisplay({ agent_display: "bogus", agent_avatar: "x" }), { name: "name", avatar: "member" });
// 이름 3방식
assert.equal(customerView(ws({}), real).name, "이지원");
assert.equal(customerView(ws({ agent_display: "company" }), real).name, "프루퍼 상담");
assert.equal(customerView(ws({ agent_display: "company_name" }), real).name, "프루퍼 상담 (이지원)");
// 회사명 방식에서는 실명이 응답 어디에도 없다
assert.ok(!JSON.stringify(customerView(ws({ agent_display: "company" }), real)).includes("이지원"));
// 테마 이름이 없으면 워크스페이스 이름
assert.equal(customerView({ name: "프루퍼", theme: {}, settings: { agent_display: "company" } }, real).name, "프루퍼");
// 사진 방식은 이름과 독립
const logo = customerView(ws({ agent_avatar: "logo" }), real);
assert.equal(logo.name, "이지원"); assert.equal(logo.avatar, "https://x/logo.png");
assert.ok(!JSON.stringify(logo).includes("me.png"));
const noLogo = customerView(ws({ agent_avatar: "logo" }, null), real);
assert.equal(noLogo.avatar, null); assert.equal(noLogo.letter, "프");
assert.equal(customerView(ws({}), real).avatar, "https://x/me.png");
console.log("ok");
