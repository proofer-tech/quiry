// 위젯 첫 메시지 첨부 이벤트: message.updated 에 첨부가 들어 있고 같은 입력은 같은 이벤트이며, 첨부 없는 경로는 이벤트를 더 내지 않는다. 깨지면 exit 1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { messageUpdatedArgs } from "../src/lib/attachments";

const att = [{ type: "file", name: "a.pdf" }] as never;
const a = messageUpdatedArgs("w", "c", "cv", "m", att);
assert.deepEqual(a, messageUpdatedArgs("w", "c", "cv", "m", att)); // 두 번 받아도 같다
assert.equal(a.p_type, "message.updated");
assert.deepEqual(a.p_payload.attachments, att);
assert.equal(a.p_payload.message_id, "m");
const src = readFileSync("src/app/api/widget/[op]/route.ts", "utf8");
assert.equal(src.split("messageUpdatedArgs(").length - 1, 1); // 첨부를 뒤에 붙이는 분기 한 곳에서만 낸다(첨부 없는 첫 메시지는 message.created 한 번)
console.log("widget-attach-event ok");
