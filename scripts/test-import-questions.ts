// 설문 질문 템플릿 읽기 시험(순수 함수, DB 불필요). 실행: npx -y tsx scripts/test-import-questions.ts
import assert from "node:assert/strict";
import { isParseError, parseCsv, questionTemplateCsv, readQuestionPlan, toCsv, type QuestionPlan } from "../src/lib/import-csv";

let fail = 0;
const check = (n: string, f: () => void) => { try { f(); console.log("PASS", n); } catch (e) { fail++; console.log("FAIL", n, (e as Error).message); } };
const plan = (t: string): QuestionPlan => { const p = readQuestionPlan(t); assert.ok(!isParseError(p), JSON.stringify(p)); return p; };

const KO = "질문,유형,키,필수,선택지,안내 문구,숨김\n";
const EN = "Question,Type,Key,Required,Choices,Help text,Hidden\n";
check("한글과 영어 머리글이 같은 계획을 만든다", () => {
  const a = plan(KO + "이름,이름,name,예,,,\n문의,긴 글,,,,,\n"), b = plan(EN + "이름,Name,name,Yes,,,\n문의,Long text,,,,,\n");
  assert.deepEqual(a, b); assert.equal(a.total, 2); assert.equal(a.required, 1);
});
check("제공하는 템플릿은 예시 두 줄만 있고 질문 0개로 읽힌다(ko, en)", () => {
  for (const l of ["ko", "en"] as const) { const t = questionTemplateCsv(l); assert.equal(parseCsv(t).length, 3); assert.equal(plan(t).total, 0); }
});
check("모르는 유형은 짧은 글로 바꾸고 줄 번호와 이유를 남긴다", () => {
  const p = plan(KO + "a,별점,,,,,\n");
  assert.equal(p.questions[0].kind, "short_text"); assert.equal(p.changed, 1);
  assert.deepEqual(p.warnings, [{ row: 2, code: "unknownKind", detail: "별점" }]);
});
check("선택지 없는 고르기도 짧은 글로 바꾼다", () => {
  const p = plan(KO + "a,하나 고르기,,,,,\n"); assert.equal(p.questions[0].kind, "short_text"); assert.equal(p.warnings[0].code, "noOptions");
});
check("키 비움과 겹침은 _2, _3, 한글만 있으면 q<번호>", () => {
  const p = plan(KO + "Email,이메일,,,,,\nEmail,이메일,,,,,\nEmail,이메일,,,,,\n이름,이름,,,,,\n");
  assert.deepEqual(p.questions.map((q) => q.key), ["email", "email_2", "email_3", "q4"]);
});
check("선택지는 | 로 나누고 중복과 공백을 버린다", () => {
  const p = plan(KO + "a,여러 개 고르기,,,x | y|x||z,,\n"); assert.deepEqual(p.questions[0].options, ["x", "y", "z"]);
});
check("숨김과 필수 처리, 선택지는 고르기 질문만", () => {
  const p = plan(KO + "a,짧은 글,,예,x|y,,예\nb,짧은 글,,,,,아니오\n");
  assert.equal(p.questions[0].required, true); assert.equal(p.questions[0].hidden, true); assert.deepEqual(p.questions[0].options, []);
  assert.equal(p.questions[1].required, false); assert.equal(p.questions[1].hidden, false);
});
check("(예시) 줄과 빈 줄은 무시한다", () => {
  const p = plan(KO + "(예시) 보기,짧은 글,,,,,\n\na,짧은 글,,,,,\n(Example) x,Name,,,,,\n"); assert.equal(p.total, 1); assert.equal(p.warnings.length, 0);
});
check("201번째 질문은 거절, 200개는 통과", () => {
  const rows = (n: number) => toCsv([["질문", "유형"], ...Array.from({ length: n }, (_, i) => [`q${i}`, "짧은 글"])]);
  assert.equal(plan(rows(200)).total, 200);
  assert.deepEqual(readQuestionPlan(rows(201)), { error: "tooManyRows", limit: 200 });
});
check("필수 열이 없으면 missingColumn", () => assert.deepEqual(readQuestionPlan("질문\na\n"), { error: "missingColumn", columns: "Type" }));
check("NFD 머리글과 값도 NFC 와 같은 계획", () => {
  const csv = KO + "휴대폰,휴대폰,,예,,,\n";
  assert.deepEqual(readQuestionPlan(csv.normalize("NFD")), readQuestionPlan(csv.normalize("NFC")));
});
process.exit(fail ? 1 : 0);
