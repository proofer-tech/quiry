import assert from "node:assert/strict";
import { fillNotice, noticeDate } from "../src/lib/consent-notice";

const labels = { sender: "보내는 쪽", request: "요청", requestedOn: "요청한 날", result: "처리 결과" };
const d = new Date("2026-12-14T03:00:00Z");
assert.equal(noticeDate(d), "2026. 12. 14");
const p = (t: string) => ({ type: "p" as const, runs: [{ text: t }] });
const r = fillNotice("consent_result", { subject: "광고 수신 동의 처리 결과", blocks: [p("{이름|고객} 님, 처리했습니다."), p("철회할 수 있습니다.")] }, { site: "프루퍼", company: "(주)프루퍼", requestLabel: "메일 광고 수신 동의", requestedOn: d, resultLabel: "수신 동의 처리 완료", labels });
assert.equal(r.subject, "[프루퍼] 광고 수신 동의 처리 결과");
const text = r.blocks.map((b) => ("runs" in b ? b.runs.map((x) => x.text).join("") : "")).join("\n");
assert.match(text, /보내는 쪽  프루퍼 \(\(주\)프루퍼\)\n요청  메일 광고 수신 동의\n요청한 날  2026\. 12\. 14\n처리 결과  수신 동의 처리 완료\n철회/);
const re = fillNotice("consent_reconfirm", { subject: "확인 안내", blocks: [p("{이름|고객} 님은 {동의일} 에 {사이트} 의 광고 메일 수신에 동의하셨습니다.")] }, { site: "프루퍼", requestLabel: "", requestedOn: new Date("2024-12-20T03:00:00Z"), labels });
assert.equal(re.subject, "[프루퍼] 확인 안내");
assert.match(JSON.stringify(re.blocks), /2024\. 12\. 20 에 프루퍼 의/);
console.log("consent-notice ok");
