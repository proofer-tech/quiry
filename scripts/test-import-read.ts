// 가져오기 파일 읽기 시험(DB 없음): 열 이름과 자리, 채널, 항목별 동의한 날, 값 읽기, 뒤집힌 수신거부, 사람이 바꾼 열 자리.
// 실행: npx -y tsx scripts/test-import-read.ts
import assert from "node:assert/strict";
import { isParseError, readAgree, readImport, readSendMail, WITHDRAWN_WORDS, type ColInfo, type ParsedFile } from "../src/lib/import-csv";

const read = (header: string[], row: string[] = [], columns?: Record<string, string>): ParsedFile => {
  const csv = [header, header.map((_, i) => row[i] ?? "")].map((r) => r.map((c) => `"${c}"`).join(",")).join("\r\n");
  const f = readImport("contacts", header.length && row.length ? csv : `${csv}\r\n${header.map(() => "a@x.co").join(",")}`, columns);
  assert.ok(!isParseError(f), JSON.stringify(f));
  return f;
};
const roleOf = (f: ParsedFile, h: string): ColInfo | undefined => f.columns.find((c) => c.header === h);
const is = (h: string, role: string, extra: Partial<ColInfo> = {}) => {
  const c = roleOf(read(["email", h]), h);
  assert.equal(c?.role, role, h);
  for (const [k, v] of Object.entries(extra)) assert.equal(c[k as keyof ColInfo], v, `${h} ${k}`);
};

// 1. 시안의 회원 목록 파일
const mock = read(["성명", "email", "연락처", "member_no", "가입일시", "마케팅수신", "마케팅수신일", "이용약관동의"], ["김서연", "seoyeon@example.com", "010-0000-0000", "M20418", "2025-03-14 10:22", "Y", "2025-03-14", "Y"]);
assert.deepEqual(mock.columns.map((c) => c.role), ["name", "email", "phone", "external_id", "joined_at", "ad", "ad_at", "terms"]);
assert.deepEqual(mock.rows[0].v, { name: "김서연", email: "seoyeon@example.com", phone: "010-0000-0000", external_id: "M20418" });
assert.equal(mock.columns[5].channel, null); assert.equal(mock.columns[4].example, "2025-03-14 10:22");

// 2. 흔한 한글, 영어 이름과 채널
for (const h of ["고객명", "회원명", "Full Name"]) is(h, "name");
for (const h of ["핸드폰 번호", "전화번호", "Mobile number"]) assert.equal(read([h], ["010-1234-5678"]).cols.phone, 0, h);
for (const h of ["회원번호", "Member Number"]) is(h, "external_id");
for (const h of ["가입일", "Signup date", "Joined at"]) is(h, "joined_at");
is("이메일 수신 동의", "ad", { channel: "mail" });
is("문자 수신 동의", "ad", { channel: "sms" });
is("광고 수신 동의 (SMS, 이메일)", "ad", { channel: "both" });
is("광고성 정보 수신 동의", "ad", { channel: null });
is("마케팅 동의", "ad", { channel: null });
is("Marketing consent", "ad", { channel: null });
is("SMS opt-in", "ad", { channel: "sms" });
is("광고 수신에 동의한 날", "ad_at");
is("SMS 수신 동의일", "ad_at", { channel: "sms" });
is("Email marketing consent date", "ad_at", { channel: "mail" });
is("광고 수신 거부일", "ad_off_at");
is("이용약관 동의일", "terms_at");
is("Terms of service", "terms");
is("동의 IP", "consent_ip");
is("동의 경로", "consent_path");
is("취미", "extra");
// 날짜가 아닌 거부 열은 광고 동의(Y=동의)로 읽지 않는다
for (const h of ["문자 수신거부", "광고 수신 거부", "SMS opt out"]) is(h, "extra");

// 3. "<항목 이름> 동의일", "<항목 이름> 동의한 날"
is("개인정보 수집 이용 동의일", "consent_at_for", { item: "개인정보 수집 이용" });
is("뉴스레터에 동의한 날", "consent_at_for", { item: "뉴스레터" });
is("Newsletter consent date", "consent_at_for", { item: "Newsletter" });
is("카카오 알림 수신 동의일", "consent_at_for", { item: "카카오 알림 수신" });
is("동의 시각", "consent_at");

// 4. 결과 파일의 이유 열은 무시한다
for (const h of ["건너뛴 이유", "Reason skipped"]) {
  const f = read(["email", h]);
  assert.equal(roleOf(f, h)?.role, "reason"); assert.deepEqual(f.extras, []); assert.deepEqual(Object.keys(f.cols), ["email"]);
}

// 5. 값 읽기(번호 14)
for (const v of ["Y", "예", "동의", "동의함", "true", "1", "O", " y "]) assert.equal(readAgree(v), "yes", v);
for (const v of ["N", "아니오", "미동의", "false", "0", "X", "", "  "]) assert.equal(readAgree(v), "no", v);
for (const v of ["거부", "철회", "수신거부"]) assert.equal(readAgree(v), "withdrawn", v);
for (const v of ["몰라요", "2", "constructor"]) assert.equal(readAgree(v), "unknown", v);
// 동의 열이 철회로 읽는 낱말은 발송 메일 받기도 안 받음이다. 두 목록이 어긋나면 여기서 실패한다
for (const v of ["거부함", "철회", "철회함", "withdrawn", "withdraw", "revoked", "revoke"]) assert.ok(WITHDRAWN_WORDS.includes(v), v);
for (const v of WITHDRAWN_WORDS) for (const w of [v, ` ${v.toUpperCase()} `, v.normalize("NFD")]) assert.deepEqual([readAgree(w), readSendMail(w)], ["withdrawn", "off"], w);
// 동의 없음이나 모르는 값은 발송 메일 받기를 바꾸지 않는다
for (const v of ["동의안함", "미동의", "모름"]) assert.equal(readSendMail(v), "bad", v);
// 나머지 발송 메일 받기 읽기는 그대로
assert.deepEqual(["Y", "N", "수신거부", "예", ""].map(readSendMail), ["on", "off", "off", "bad", null]);

// 6. 수신거부 열은 뜻이 뒤집히고, 받음을 묻는 이름은 그대로
const mail = (h: string, v: string) => readSendMail(read(["email", h], ["a@x.co", v]).rows[0].v.send_mail);
for (const h of ["수신거부", "unsubscribed", "Unsubscribed", "이메일 수신거부"]) {
  assert.deepEqual(["Y", "N", "true", "false", "예", "아니오"].map((v) => mail(h, v)), ["off", "on", "off", "on", "off", "on"], h);
  assert.equal(mail(h, "수신거부"), "off"); assert.equal(mail(h, "받음"), "on"); assert.equal(mail(h, ""), null);
}
for (const h of ["구독 상태", "subscribed", "수신 상태", "발송 메일 받기"]) assert.deepEqual(["Y", "N"].map((v) => mail(h, v)), ["on", "off"], h);

// 7. 같은 자리를 두 열이 가리킬 때: 고른 열, 우리 머리글, 별칭 순. 같은 순위면 왼쪽. 밀린 열은 extra
const two = read(["연락처", "휴대폰"], ["010-1111-1111", "010-2222-2222"]);
assert.equal(two.cols.phone, 1, "우리 머리글이 별칭을 이긴다"); assert.equal(roleOf(two, "연락처")?.role, "extra"); assert.deepEqual(two.extras, [{ h: "연락처", i: 0 }]);
assert.equal(read(["연락처", "전화번호"], ["010-1111-1111", "010-2222-2222"]).cols.phone, 0, "같은 순위면 왼쪽");
const picked = read(["연락처", "휴대폰"], ["010-1111-1111", "010-2222-2222"], { "0": "phone" });
assert.equal(picked.rows[0].v.phone, "010-1111-1111"); assert.equal(roleOf(picked, "휴대폰")?.role, "extra");
assert.equal(read(["a", "b"], ["x@x.co", "y@x.co"], { "1": "email", "0": "email" }).cols.email, 0, "둘 다 고르면 왼쪽");
// 광고 열은 채널이 다르면 함께 남고, 항목 동의일은 항목이 다르면 함께 남는다
const many = read(["email", "메일 수신 동의", "문자 수신 동의", "마케팅수신", "A 동의일", "B 동의일"]);
assert.deepEqual(many.columns.slice(1).map((c) => c.role), ["ad", "ad", "ad", "consent_at_for", "consent_at_for"]);
assert.deepEqual(read(["email", "마케팅수신", "광고 수신"]).columns.map((c) => c.role), ["email", "ad", "extra"]);

// 8. 열 번호로 자리 바꾸기
const moved = read(["email", "비밀 칸", "수신거부"], ["a@x.co", "Y", "Y"], { "1": "ad", "2": "extra" });
assert.equal(roleOf(moved, "비밀 칸")?.role, "ad"); assert.equal(roleOf(moved, "비밀 칸")?.channel, null);
assert.equal(moved.cols.send_mail, undefined); assert.equal(moved.rows[0].v.send_mail, undefined);
assert.equal(read(["email", "메모"], ["a@x.co", "m"], { "1": "nope", "9": "name", "x": "name" }).cols.memo, 1, "모르는 자리와 번호는 무시");
const noKey = readImport("contacts", "email\r\na@x.co", { "0": "extra" });
assert.ok(isParseError(noKey) && noKey.error === "missingColumn");

// 9. 스티비 파일: 열 자리 정보. cols, extras 는 이전과 같다
const stibee = read(["이메일 주소", "그룹", "광고성 정보 수신 동의", "광고성 정보 수신동의일", "구독 해지 사유", "추가 경로", "구독일", "마지막 업데이트일"], ["a@x.co", "뉴스", "동의", "2025-01-01", "", "폼", "2024-01-01", "2025-03-02"]);
assert.deepEqual(stibee.cols, { email: 0, tags: 1 });
assert.deepEqual(stibee.extras.map((e) => e.h), ["구독 해지 사유"]);
assert.deepEqual(stibee.columns.map((c) => [c.header, c.role, c.channel ?? null]), [["이메일 주소", "email", null], ["그룹", "tags", null], ["광고성 정보 수신 동의", "ad", "mail"], ["광고성 정보 수신동의일", "ad_at", "mail"], ["구독 해지 사유", "extra", null], ["구독일", "joined_at", null]]);
const stibeeMoved = read(["이메일 주소", "그룹", "광고성 정보 수신 동의", "광고성 정보 수신동의일"], ["a@x.co", "뉴스", "동의", "2025-01-01"], { "1": "extra" });
assert.equal(stibeeMoved.cols.tags, undefined);
console.log("ok");
