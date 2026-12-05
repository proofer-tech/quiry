// quiry link UTM 규칙 시험: 필수 키, 예약어, qlk, 세 편집 방식 변환, 주소 붙여 넣기, 도착 주소 만들기
import assert from "node:assert/strict";
import { buildTarget, normTarget, parseJson, parseQuery, pickTracking, toJson, toQuery, validate, withRequired, type Pair } from "../src/lib/link-utm";

const base: Pair[] = [["utm_source", "linkedin"], ["utm_medium", "social"], ["utm_campaign", "quiry_launch"]];
assert.deepEqual(validate(base), []);
// 필수 키가 비거나 빠지면
assert.equal(validate([["utm_source", ""], ["utm_medium", "a"], ["utm_campaign", "b"]])[0].code, "empty");
assert.deepEqual(validate([["utm_source", "a"]]).map((e) => e.key), ["utm_medium", "utm_campaign"]);
// 예약 UTM 키는 쿼리·JSON 에서는 받지만, 표에서 직접 입력한 자리(custom)면 막는다
assert.deepEqual(validate([...base, ["utm_content", "x"]]), []);
assert.equal(validate([...base, ["utm_content", "x"]], [false, false, false, true])[0].code, "reserved_utm");
// 모르는 utm_ 이름과 qlk 는 언제나 막는다
assert.equal(validate([...base, ["utm_foo", "x"]])[0].code, "reserved_utm");
assert.equal(validate([...base, ["QLK", "x"]])[0].code, "qlk");
assert.equal(validate([...base, ["branch", "a"], ["branch", "b"]])[0].code, "duplicate");
assert.equal(validate([...base, ["a b", "x"]])[0].code, "bad_key");
// 필수 키는 맨 앞 순서로
assert.deepEqual(withRequired([["branch", "g"], ["utm_campaign", "c"]]).map((p) => p[0]), ["utm_source", "utm_medium", "utm_campaign", "branch"]);
// 쿼리: 주소 전체를 붙여 넣으면 ? 뒤만, # 뒤는 버린다
assert.deepEqual(parseQuery("https://x.com/a?utm_source=li&utm_medium=social+ad&x=%ED%95%9C#top"), [["utm_source", "li"], ["utm_medium", "social ad"], ["x", "한"]]);
assert.deepEqual(parseQuery(toQuery([...base, ["k", "a&b"]])), [...base, ["k", "a&b"]]);
// JSON
assert.deepEqual("pairs" in parseJson(toJson(base)) && (parseJson(toJson(base)) as { pairs: Pair[] }).pairs, base);
const bad = parseJson('{\n  "a": 1,\n  "b"\n}');
assert.ok("error" in bad && bad.line >= 3, JSON.stringify(bad));
assert.ok("error" in parseJson("[1]"));
// 도착 주소: 링크 값이 이기고 qlk 는 맨 끝
assert.equal(buildTarget("https://proofer.tech/?utm_source=old&a=1", base, "abcDEF123456"), "https://proofer.tech/?utm_source=linkedin&a=1&utm_medium=social&utm_campaign=quiry_launch&qlk=abcDEF123456");
// 줄일 주소: 스킴이 없으면 https, ? 뒤는 따로
assert.deepEqual(normTarget("proofer.tech/ax?utm_source=x"), { url: "https://proofer.tech/ax", pairs: [["utm_source", "x"]] });
assert.equal(normTarget("javascript:alert(1)"), null);
assert.equal(normTarget("ftp://a.com"), null);
assert.equal(normTarget("nodot"), null);
// 클릭에 남기는 값
assert.deepEqual(pickTracking([["utm_source", "a"], ["utm_id", "9"], ["gclid", "g"], ["n_media", "27758"], ["branch", "x"]]), { utm: { utm_source: "a", utm_id: "9" }, clickIds: { gclid: "g", n_media: "27758" } });
console.log("test-link-utm ok");
