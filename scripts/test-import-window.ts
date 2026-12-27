// 가져오기 공용 창: 올리기 전 파일 검사와 원문 10 의 문구
import assert from "node:assert";
import { fileProblem } from "../src/components/import/file";
import { t } from "../src/lib/i18n";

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
console.log(`ok: fileProblem ${cases.length}건, 문구 5건`);
