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
