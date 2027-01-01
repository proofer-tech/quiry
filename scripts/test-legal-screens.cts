// quiry 약관 공개 API 가 실패해도 문의함 안내는 빠지기만 하고, 설정 > 약관과 개인정보 화면은 열린다. 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-legal-screens.cts
import assert from "node:assert/strict";
import React from "react";

const req = require;
const stub = (id: string, exports: unknown) => { const f = req.resolve(id); req.cache[f] = { id: f, filename: f, loaded: true, exports, children: [], paths: [] } as never; };
require.extensions[".css"] = () => {};
(globalThis as { React?: unknown }).React = React;
const never = async () => { assert.fail("판정에 실패하면 동의 기록을 읽지 않는다"); };
stub("server-only", {});
stub("next/navigation", { redirect: (to: string) => assert.fail(`redirect ${to}`) });
stub("next/cache", { revalidatePath: () => {} });
stub("../src/app/console/[ws]/settings/widgets/CopyButton", { default: () => null });
stub("../src/lib/console-auth", { requireAccount: never });
stub("../src/lib/console-title", { consoleTitle: () => null });
stub("../src/lib/settings", { settingsCtx: async () => ({ locale: "ko", workspace: { id: "w", slug: "s", owner_account_id: null }, account: { id: "a" } }) });
stub("../src/lib/legal-data", { latestAcceptance: never, needsConsentNotice: never, acceptConsent: never });
process.env.PUBLIC_BASE_URL = "http://nonexistent.invalid";
console.error = () => {};
const { default: LegalNotice } = require("../src/components/console/LegalNotice") as typeof import("../src/components/console/LegalNotice");
const { default: Legal } = require("../src/app/console/[ws]/settings/legal/page") as typeof import("../src/app/console/[ws]/settings/legal/page");

async function main() {
  assert.equal(await LegalNotice({ ctx: { account: { id: "a" } } as never }), null);
  assert.ok(await Legal({ params: Promise.resolve({ ws: "s" }) }));
  console.log("ok legal screens");
}
main().catch((e) => { process.stdout.write(`${e.stack}\n`); process.exit(1); });
