// term 권한 시험: 공개 동의 API 의 권한 판정은 term.read, term.write 만 본다. send 권한만 가진 토큰은 거절된다.
// 실행: npx -y tsx --conditions=react-server scripts/test-term-perms.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authorize } from "../src/lib/consent-api";

const tok = (keys: string[]) => async () => ({ keys: new Set(keys) });
const sendOnly = tok(["send.read", "send.write", "contact.read", "contact.edit"]);
for (const k of ["term.read", "term.write"]) {
  const r = await authorize(sendOnly, "Bearer x", k);
  assert.ok(!("t" in r) && r.status === 403, `send 만 있으면 ${k} 는 403`);
  assert.ok("t" in (await authorize(tok([k]), "Bearer x", k)), `${k} 가 있으면 통과`);
}
// 판정 지점이 send, contact 권한으로 돌아가지 않게 고정한다
// 동의한 고객 가져오기는 고객도 만들어서 term.write 에 contact.edit 를 더 요구한다. 이 조건 하나만 빼고 본다
const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8").replace('write && ctx.can("contact.edit")', "");
for (const p of ["app/term/actions.ts", "app/term/[ws]/page.tsx", "app/term/[ws]/i/[id]/page.tsx", "app/api/v1/consents/route.ts", "lib/mcp/consent.ts", "app/lead/[ws]/contacts/[id]/consent.csv/route.ts"]) {
  assert.ok(/term\.(read|write)/.test(src(p)) && !/(?<![/\w])(send|contact)\.(read|write|edit)"/.test(src(p)), `${p} 는 term 권한으로만 판정한다`);
}
console.log("ok test-term-perms");
