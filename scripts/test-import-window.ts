// 가져오기 공용 창: 올리기 전 파일 검사와 원문 10 의 문구
import assert from "node:assert";
import { fileProblem } from "../src/components/import/file";
import { t } from "../src/lib/i18n";
import { moveColumn } from "../src/components/import/ImportAsk";

const f = (name: string, body: BlobPart) => new File([body], name);
const cases: [string, BlobPart, string | null][] = [
  ["a.csv", "이름,이메일\n김,a@b.co\n", null],
  ["a.CSV", "x", null],
  ["a.xlsx", "x", "xlsx"],
  ["renamed.csv", new Uint8Array([0x50, 0x4b, 3, 4, 0]), "xlsx"],
  ["a.pdf", "x", "format"],
  ["binary.csv", new Uint8Array([1, 0, 2]), "format"],
  ["a.csv", "", "empty"],
  ["a.csv", new Uint8Array(10 * 1024 * 1024 + 1).fill(97), "tooLarge"],
  ["a.csv", new Uint8Array(10 * 1024 * 1024).fill(97), null],
];
for (const [name, body, want] of cases) assert.equal(await fileProblem(f(name, body)), want, `${name} ${want}`);

assert.equal(t("ko", "import.win.contacts.drop"), "고객이 적힌 파일을 놓아 주세요");
assert.equal(t("ko", "import.win.contacts.hint"), "템플릿을 받아 고객을 채워서 올려 주세요");
assert.equal(t("ko", "import.win.term.drop"), "동의한 고객이 적힌 파일을 놓아 주세요");
assert.equal(t("ko", "import.win.term.hint"), "템플릿을 받아 고객과 동의한 날짜를 채워서 올려 주세요");
assert.equal(t("ko", "import.win.reading"), "파일을 읽고 있어요");
assert.equal(t("ko", "form.fl.imp.drop"), "질문이 적힌 파일을 놓아 주세요");
assert.equal(t("ko", "form.fl.imp.hint"), "템플릿을 받아 질문을 채워서 올려 주세요");
assert.equal(t("ko", "form.fl.imp.instead", { from: "날짜", to: t("ko", "form.fl.imp.kind.short_text") }), "날짜 대신 짧은 글");
// 지난 발송 창: 원문 3, 6 의 문구. 창이 읽는 키가 ko, en 에 모두 있어야 한다
assert.equal(t("ko", "import.send.drop"), "보낸 메일이 적힌 파일을 놓아 주세요");
assert.equal(t("ko", "import.send.hint"), "템플릿을 받아 보낸 메일을 채워서 올려 주세요");
assert.equal(t("ko", "import.send.look"), "최근 발송 미리 보기");
assert.equal(t("ko", "import.send.quiet"), "메일을 다시 보내지 않아요");
assert.equal(t("ko", "import.send.go", { n: 24 }), "발송 24개 가져오기");
for (const k of "title drop hint missingColumn tooManyRows empty after look subject date recipients openRate clickRate people cap count period avg existing existingValue quiet nothing go going retry otherFile".split(" "))
  for (const L of ["ko", "en"] as const) assert.notEqual(t(L, `import.send.${k}`), `import.send.${k}`, `${L} ${k}`);
// 질문 칸의 열 표: 옮기면 열을 빼고 처리를 적고, 알아본 자리로 돌아오면 둘 다 지운다
const col = { i: 5, header: "마케팅수신" }, base = { site: "s", extra: { "참여 동기": "memo" as const } };
for (const [dest, pick] of [["new", "field"], ["memo", "memo"], ["skip", "skip"], ["field:f1", "field:f1"]]) {
  const next = moveColumn(base, col, dest);
  assert.deepEqual([next.columns, next.extra], [{ "5": "extra" }, { "참여 동기": "memo", "마케팅수신": pick }], dest);
  const back = moveColumn(next, col, "ad");
  assert.deepEqual([back.site, back.columns, back.extra], ["s", {}, base.extra]);
}
console.log(`ok: fileProblem ${cases.length}건, 문구 10건, 열 옮기기 4건`);
