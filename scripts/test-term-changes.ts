// 고지 메일의 바뀐 조항 시험(로컬, 실제 발송 없음): 신설, 변경, 삭제, 번호 밀림, 사람마다 다른 비교 판, 조항 없는 문서, 비교 판 없음, 긴 목록.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-term-changes.ts
import assert from "node:assert/strict";
import { clauseChanges, clauseTexts } from "../src/lib/term-public";
import { previewNotice, scheduleNotice, changeNoticeMail, CHANGE_LIST_MAX, type NoticeText } from "../src/lib/term-notify";

const doc = (...c: [string, string][]) => c.map(([h, b]) => `## ${h}\n\n${b}`).join("\n\n");
const OLD = doc(["제1장 총칙", ""], ["제1조 (목적)", "이 약관은 서비스 이용 조건을 정합니다."], ["제2조 (정의)", "이용자란 가입한 사람입니다."], ["제3조 (요금과 플랜)", "서비스는 Free 와 Partner 로 제공합니다."],
  ["제4조 (옛 조항)", "곧 없어질 내용입니다."], ["제5조 (해지)", "이용자는 제4조에 따라 해지할 수 있습니다."], ["부칙", "2026년 12월 9일부터 시행합니다."]);
const NEW = doc(["제1장 총칙", ""], ["제1조 (목적)", "이 약관은 서비스 이용 조건을 정합니다."], ["제2조 (정의)", "이용자란 가입한 법인이나 사람입니다."],
  ["제3조 (요금제와 크레딧)", "서비스는 무료 또는 유료로 제공합니다."], ["제3조의2 (환불)", "환불은 결제할 때의 기준을 따릅니다."], ["제4조 (해지)", "이용자는 제3조에 따라 해지할 수 있습니다."], ["부칙", "2027년 1월 31일부터 시행합니다."]);

// 조항 비교: 번호만 밀린 제4조(해지, 본문의 조 번호 참조 포함)는 변경이 아니고, 이름을 바꿔 고쳐 쓴 요금 조는 변경이다
assert.deepEqual(clauseChanges(OLD, NEW), { added: ["제3조의2 (환불)"], changed: ["제2조 (정의)", "제3조 (요금제와 크레딧)", "부칙"], removed: ["제4조 (옛 조항)"] });
assert.equal(clauseChanges(OLD, OLD), null);
assert.equal(clauseChanges("그냥 문단입니다.\n\n둘째 문단.", NEW), null, "조항 없는 문서");
assert.equal(clauseChanges(OLD, "그냥 문단입니다."), null);
assert.deepEqual(clauseChanges("제1조 (목적)\n가\n제2조 (정의)\n나", "제1조 (목적)\n가\n제2조 (정의)\n다")?.changed, ["제2조 (정의)"], "빈 줄 없는 평문");
assert.deepEqual(clauseChanges("## 제1조 (목적)\n\n### 세부\n\n가", "## 제1조 (목적)\n\n### 세부\n\n나"), { added: [], changed: ["제1조 (목적)"], removed: [] }, "조 안의 작은 제목");
assert.deepEqual(clauseChanges("## 1. 목적\n\n가", "## 1. 새 항목\n\n다른 내용\n\n## 2. 목적\n\n가"), { added: ["1. 새 항목"], changed: [], removed: [] }, "번호 제목(처리방침)");

// 달라진 문장만 남긴다: 그대로인 문장과 번호만 밀린 조, 부칙은 싣지 않는다
assert.deepEqual(clauseTexts(OLD, NEW), {
  "제2조 (정의)": { before: "이용자란 가입한 사람입니다.", after: "이용자란 가입한 법인이나 사람입니다." },
  "제3조 (요금제와 크레딧)": { before: "서비스는 Free 와 Partner 로 제공합니다.", after: "서비스는 무료 또는 유료로 제공합니다." },
  "제3조의2 (환불)": { before: "", after: "환불은 결제할 때의 기준을 따릅니다." },
  "제4조 (옛 조항)": { before: "곧 없어질 내용입니다.", after: "" },
});
assert.deepEqual(clauseTexts("제1조 (목적)\n1. 가입니다. 나입니다.\n2. **다**입니다.", "제1조 (목적)\n1. 가입니다. 라입니다.\n2. **다**입니다."), { "제1조 (목적)": { before: "나입니다.", after: "라입니다." } });

// 메일: 받는 사람마다 동의한 판(pickCompare)과 비교한다. 미리보기는 가장 많은 사람이 동의한 판
const MID = NEW.replace("법인이나 사람", "사람");
const load = async (): Promise<NoticeText> => ({ textId: "t3", itemId: "i1", itemName: "이용약관", templateKey: null, effectiveOn: "2027-01-31", version: "20270131-2", prevVersion: null, message: null, notifyAt: "2026-12-31T10:00:00+09:00", unfavorable: false, slug: "w", wsName: "w", body: NEW,
  versions: [{ id: "t2", version: "20261220-1", effectiveOn: "2026-12-20", body: MID }, { id: "t1", version: "20261209-1", effectiveOn: "2026-12-09", body: OLD }] });
let sent: { email: string; blocks: unknown }[] = [];
const io = (people: { email: string; text_id: string | null }[]) => ({
  consenters: async () => people.map((p, i) => ({ contact_id: `c${i}`, name: "가", ...p })),
  add: (async (_w: string, _a: unknown, inp: { items: typeof sent }) => { sent = inp.items; return { send_id: "s", created: true, added: sent.length }; }) as never,
  record: (async () => ({})) as never,
});
const people = [{ email: "a@x.co", text_id: "t1" }, { email: "b@x.co", text_id: "t2" }, { email: "c@x.co", text_id: "t1" }];
const d = { load, io: io(people) };
await scheduleNotice("w", { type: "system" }, "t3", d);
const [a, b, c] = sent.map((s) => JSON.stringify(s.blocks));
assert.ok(a.includes("새로 생긴 조항") && a.includes("제3조의2 (환불)") && a.includes("삭제한 조항") && a.includes("제4조 (옛 조항)") && !a.includes("제4조 (해지)"));
assert.ok(b.includes("바뀐 조항") && b.includes("제2조 (정의)") && !b.includes("새로 생긴 조항") && !b.includes("삭제한 조항"), "다른 판에 동의한 사람은 다른 목록");
assert.ok(a.includes("기존: 이용자란 가입한 사람입니다.") && a.includes("변경: 이용자란 가입한 법인이나 사람입니다.") && a.includes("환불은 결제할 때의 기준을 따릅니다."), "조항마다 기존 글과 바뀐 글");
assert.equal(a.replace(/\/u\/\w+/g, ""), c.replace(/\/u\/\w+/g, ""));
const pv = await previewNotice("w", "t3", {}, d);
assert.equal(JSON.stringify(pv!.blocks).replace(/\/u\/\w+/g, ""), a.replace(/\/u\/\w+/g, ""), "미리보기 = 다수 판의 실제 메일");

// 비교 판 없음, 조항 없는 문서: 지금 문구 그대로
const plain = changeNoticeMail({ site: "w", itemName: "이용약관", effectiveOn: "2027-01-31", withdrawUrl: "u", templateKey: null, fullUrl: "f" });
const cmpRow = (b: unknown[]) => b.filter((x) => JSON.stringify(x).includes("?vs=")).length;
for (const patch of [{ versions: [] }, { body: "조항 없는 글" }]) {
  await scheduleNotice("w", { type: "system" }, "t3", { load: async () => ({ ...(await load()), ...patch }), io: io([people[0]]) });
  const bs = sent[0].blocks as unknown[];
  assert.equal(bs.length - cmpRow(bs), plain.blocks.length);
}

// 긴 목록은 줄이고 비교 보기로 잇는다. 광고 수신 동의 항목은 그대로. 영어 문구
const many = { added: Array.from({ length: CHANGE_LIST_MAX + 3 }, (_, i) => `제${i + 1}조`), changed: [], removed: [] };
const base = { site: "w", itemName: "x", effectiveOn: "2027-01-31", withdrawUrl: "u", compareUrl: "https://c", fullUrl: "f" };
const long = changeNoticeMail({ ...base, templateKey: null, changes: many }).blocks.find((x) => x.type === "ul")!;
assert.ok(long.type === "ul" && long.items.length === CHANGE_LIST_MAX + 1 && long.items.at(-1)![0].text === "외 3개 조항" && long.items.at(-1)![0].href === "https://c");
assert.equal(JSON.stringify(changeNoticeMail({ ...base, templateKey: "marketing_email", changes: many })), JSON.stringify(changeNoticeMail({ ...base, templateKey: "marketing_email" })));
assert.ok(JSON.stringify(changeNoticeMail({ ...base, templateKey: null, changes: many }, "en")).includes("New sections"));
// 긴 글은 자른다
const cutMail = JSON.stringify(changeNoticeMail({ ...base, templateKey: null, changes: { added: [], changed: ["제1조"], removed: [], texts: { "제1조": { before: "", after: "가나 ".repeat(200) } } } }).blocks);
assert.ok(cutMail.includes("추가: 가나") && cutMail.includes(" ...") && !cutMail.includes("가나 ".repeat(60)));
console.log("term-changes ok");
