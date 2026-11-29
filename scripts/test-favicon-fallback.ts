// 파비콘이 비면 워크스페이스 로고를 쓴다. 실행: npx -y tsx scripts/test-favicon-fallback.ts
import assert from "node:assert/strict";
import { agentSubject } from "../src/lib/site-view";

const ws = { name: "W", theme: { logo: { light: "https://x/logo.png" } }, settings: null };
const site = (favicon_url: string | null) => ({ agent_source: "site", name: "s", display_name: "S", favicon_url });
assert.equal(agentSubject(ws, site(null)).theme.logo.light, "https://x/logo.png");
assert.equal(agentSubject(ws, site("")).theme.logo.light, "https://x/logo.png");
assert.equal(agentSubject(ws, site("https://x/f.ico")).theme.logo.light, "https://x/f.ico");
console.log("test-favicon-fallback: ok");
