import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// D24: 배포 메모와 책임 확인이 없으면 서버 액션이 cmd_consent 를 부르기 전에 거절한다.
// D25(공개 화면과 응답에 메모가 없다)는 test-term-public.ts 가 확인한다. DB 쪽 거절은 test-consent-publish.sql.
const act = readFileSync("src/app/term/actions.ts", "utf8");
const body = act.slice(act.indexOf("export async function publishTextAction"));
assert.ok(body.indexOf("!n || agreed !== true") > 0 && body.indexOf("!n || agreed !== true") < body.indexOf("cmdConsent"), "검증이 cmd_consent 앞에 없다");
assert.match(body, /deploy_note: n/);
console.log("term-note ok");
