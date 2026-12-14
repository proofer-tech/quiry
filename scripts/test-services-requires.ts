import assert from "node:assert/strict";
import { servicesOn, featureAvailable } from "../src/lib/services-on";
import { SERVICES } from "../src/lib/services";

const t = servicesOn({ services: { send: true, term: true } });
const noTerm = servicesOn({ services: { send: true } });
// 옛 워크스페이스: term 저장값이 없어도 꺼짐
assert.equal(servicesOn(null).term, false);
assert.equal(servicesOn({ services: { form: false } }).term, false);
assert.equal(SERVICES.find((s) => s.id === "term")?.fg, "#4D7C0F");
assert.equal(featureAvailable("send.ad", t), true);
assert.equal(featureAvailable("send.ad", noTerm), false);
assert.equal(featureAvailable("term.auto_notice", noTerm), true);
assert.equal(featureAvailable("term.auto_notice", servicesOn({ services: { term: true } })), false);
// 요구가 없는 기능과 서비스는 막히지 않는다
assert.equal(featureAvailable("send.send", servicesOn(null)), true);
console.log("services-requires ok");

import { enableNeeds, disableStops } from "../src/lib/services-on";
const termOnly = servicesOn({ services: { term: true } });
assert.deepEqual(enableNeeds("term.auto_notice", termOnly), ["send"]); // 발송을 함께 켤지 묻는다
assert.deepEqual(enableNeeds("term.auto_notice", t), []);
assert.deepEqual(enableNeeds("send.ad", noTerm), ["term"]);
assert.deepEqual(enableNeeds("send.send", noTerm), []);
// 광고가 예약된 채 약관을 끄면 광고 보내기가 멈춘다고 알린다
assert.deepEqual(disableStops("term", t, ["send.ad"]), ["send.ad"]);
assert.deepEqual(disableStops("term", t, []), []); // 쓰는 기능이 없으면 확인 없이 끈다
assert.deepEqual(disableStops("term", termOnly, ["send.ad"]), []); // 센드가 꺼져 있으면 멈출 것이 없다
assert.deepEqual(disableStops("send", t, ["term.auto_notice"]), ["term.auto_notice"]);
console.log("services-confirm ok");
