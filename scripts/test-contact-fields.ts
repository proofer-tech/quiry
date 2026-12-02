// 연락처 카드 필수 규칙 시험(DB 없이). 실행: npx -y tsx scripts/test-contact-fields.ts
import assert from "node:assert/strict";
import { checkFields, contactFields, parseRequired } from "../src/lib/contact-fields";
import { normIdentity } from "../src/lib/identity";
import { effectiveSite, sectionBlank } from "../src/lib/site-view";

const valid = (k: "email" | "phone", s: string) => !!normIdentity(k, s);
const V = (o: Partial<Record<"name" | "email" | "phone", string>> = {}) => ({ name: "", email: "", phone: "", ...o });

// 기본값: 이름 필수, 이메일 선택, 휴대폰 선택. 알림 채널 email 이 기본이라 이메일도 필수로 잠긴다
let f = contactFields(undefined, ["email"]);
assert.deepEqual([f.name, f.email, f.phone], [{ required: true, locked: false }, { required: true, locked: true }, { required: false, locked: false }]);
// 알림이 모두 꺼지면 저장 값만
f = contactFields(undefined, []);
assert.deepEqual([f.name.required, f.email.required, f.phone.required], [true, false, false]);
// sms 채널은 휴대폰을 잠근다. 저장 값 true 는 잠금 없이 필수
f = contactFields({ name: false, phone: false }, ["sms"]);
assert.deepEqual([f.name.required, f.email.required, f.phone], [false, false, { required: true, locked: true }]);
assert.equal(contactFields({ email: true }, []).email.locked, false);
assert.equal(parseRequired({ name: "x" }), undefined);
assert.equal(parseRequired({ foo: true }), undefined);

// 검증: 비움, 형식 오류, 필수가 없을 때 하나는 채워야 한다
f = contactFields(undefined, ["email"]);
assert.deepEqual(checkFields(f, V(), valid), { name: "empty", email: "empty" });
assert.deepEqual(checkFields(f, V({ name: "a", email: "x" }), valid), { email: "invalid" });
assert.deepEqual(checkFields(f, V({ name: "a", email: "a@b.co", phone: "123" }), valid), { phone: "invalid" });
assert.deepEqual(checkFields(f, V({ name: "a", email: "a@b.co" }), valid), {});
assert.deepEqual(checkFields(f, V({ email: "a@b.co" }), valid, ["name"]), {}, "이름을 숨기면 검사하지 않는다");
f = contactFields({ name: false }, []);
assert.deepEqual(checkFields(f, V(), valid), { none: true });
assert.deepEqual(checkFields(f, V({ phone: "010-1234-5678" }), valid), {});

// 사이트 상속: 섹션 contact 를 따르면 워크스페이스 값, 따로면 사이트 값
const ws = { defaults_seeded_at: "x", contact_required: { name: false, email: true, phone: true } };
assert.deepEqual(effectiveSite(ws as never, { contact_required: { name: true }, overrides: [] }).contact_required, ws.contact_required);
assert.deepEqual(effectiveSite(ws as never, { contact_required: { name: true }, overrides: ["contact"] }).contact_required, { name: true });
assert.equal(sectionBlank({ contact_required: { name: true, email: false, phone: false } }, "contact"), true, "기본값 그대로면 비어 있다고 본다");
assert.equal(sectionBlank({ contact_required: { name: false } }, "contact"), false);
console.log("contact-fields ok");
