// /send 발신자 저장과 설정 화면 저장이 같은 workspace.settings_updated 인자를 쓰고, 같은 입력은 같은 결과를 내는지. 깨지면 exit 1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { settingsUpdatedArgs } from "../src/lib/send-data";

const a = settingsUpdatedArgs("ws1", "acc1", ["send_sender"]);
assert.deepEqual(a, settingsUpdatedArgs("ws1", "acc1", ["send_sender"])); // 같은 입력은 같은 이벤트(두 번 받아도 같다)
assert.equal(a.p_type, "workspace.settings_updated");
assert.deepEqual(a.p_payload, { keys: ["send_sender"], visibility: "internal" });
// 두 경로가 모두 이 함수를 거친다
const send = readFileSync("src/app/send/actions.ts", "utf8");
const settings = readFileSync("src/app/console/[ws]/settings/app/[app]/[item]/actions.ts", "utf8");
assert.match(send, /emitSettingsUpdated\(ctx\.workspace\.id, ctx\.account\.id, \["send_sender"\]\)/);
assert.match(settings, /emitSettingsUpdated\(wsId, account, keys\)/);
console.log("settings-event ok");
