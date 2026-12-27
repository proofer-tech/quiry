// 가져오기 창의 오른쪽 칸(원문 17-21): 줄의 순서와 숨김, "-", 한도, 버튼이 눌리지 않는 조건
import assert from "node:assert";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { registerHooks } from "node:module";
import { t } from "../src/lib/i18n";
import type { PlanView } from "../src/lib/import-ask";

// 컴포넌트가 싣는 CSS 는 빈 모듈로 읽는다
registerHooks({ load: (url, ctx, next) => (url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : next(url, ctx)) });
const { ImportPlanFoot, ImportPlanNumbers, numberRows } = await import("../src/components/import/ImportPlanPane");

// import-props.ts 의 importNumbersText 는 server-only 라 같은 키를 사전에서 바로 읽는다
const L = new Proxy({ locale: "ko-KR" } as Record<string, string>, { get: (o, k: string) => o[k] ?? t("ko", `import.num.${k}`) }) as Parameters<typeof ImportPlanFoot>[0]["labels"];
const zero = { contacts: 1281, new: 1281, existing: 0, consents_saved: 2193, consents_existing: 0, ad_mail: 912, ad_sms: 0, opted_out: 0, terms: 1281, items_new: ["이용약관"], texts_new: 0, tags_new: 0, tag_names: [], fields_new: [], mail_off: 0, old_consents: 0, total_after: 1281, skipped: 0, no_consent: 0 };
const view = (p: Partial<Omit<PlanView, "numbers">> & { numbers?: Partial<PlanView["numbers"]> } = {}) => ({
  token: "tk", left: 0, ready: true, nothing_to_save: false, pending: [], skipped: [], no_consent: [], notices: [],
  limit: { over: false, after: 1281, max: null, consented_only: null }, ...p, numbers: { ...zero, ...p.numbers },
}) as unknown as PlanView & { token: string };
const none = () => {};
const pane = (v: PlanView & { token: string }, from: "lead" | "term" = "lead", consentedOnly = false) =>
  renderToStaticMarkup(h(ImportPlanNumbers, { view: v, from, labels: L, base: "/api/console/w/import", planHref: "/console/w/settings/plan", consentedOnly, onConsentedOnly: none, onRefresh: none }));
const foot = (v: PlanView, reopened = false) => renderToStaticMarkup(h(ImportPlanFoot, { view: v, labels: L, reopened, onImport: none }));
const dt = (html: string) => [...html.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);
const disabled = (html: string) => / disabled=""/.test(html);

// 순서와 이름, 0 인 줄 숨김
const all = view({ numbers: { new: 1250, existing: 31, ad_sms: 5, opted_out: 4, consents_existing: 2, old_consents: 3, tags_new: 2, fields_new: ["참여 동기"], mail_off: 7, no_consent: 1, skipped: 32 }, limit: { over: true, after: 2434, max: 1000, consented_only: { contacts: 900, after: 990 } }, no_consent: [{ row: 9, reason: "항목 없음" }] });
assert.deepEqual(dt(pane(all)), ["새 고객", "이미 있는 고객", "광고 메일 받는 고객", "광고 문자 받는 고객", "전에 수신 거부한 고객", "이용약관 동의", "이미 있는 동의", "동의한 지 2년 지난 고객", "새로 만드는 약관", "새로 만드는 태그", "새로 만드는 추가 필드", "발송 메일 안 받는 고객", "가져온 뒤 전체 고객", "동의 없이 가져오는 고객", "건너뛰는 줄"]);
assert.ok(!dt(pane(all, "term")).includes("새로 만드는 약관"));
assert.ok(numberRows(all, "term", L, true).some((r) => r.k === "새로 만드는 약관"), "끝 화면은 약관에서 열어도 만든 약관을 보인다");
for (const done of [false, true]) {
  const ks = numberRows(view({ numbers: { ad_mail: 0, mail_off: 4 } }), "lead", L, done).map((r) => r.k);
  assert.deepEqual([ks.includes("광고 메일 받는 고객"), ks.includes("발송 메일 안 받는 고객")], [false, true], "수신 거부 파일은 숫자 칸과 끝 화면에 발송 메일 안 받는 고객 줄만 있다");
}
assert.ok(!renderToStaticMarkup(h(ImportPlanNumbers, { view: all, from: "lead", labels: L, base: "", planHref: "", busy: true, consentedOnly: true, onConsentedOnly: none, onRefresh: none })).includes("모두 가져오기"), "가져오는 중에는 답을 바꾸지 않는다");
assert.deepEqual(dt(pane(view())), ["새 고객", "광고 메일 받는 고객", "이용약관 동의", "새로 만드는 약관"]);
for (const s of ["1,281명", "31명 · 빈칸만 채움", "4명 · 거부 그대로", "2,434명", "32줄", "Free는 고객 1,000명까지예요.", 'target="_blank"', "동의한 고객 900명만 가져오기"]) assert.ok(pane(all).includes(s), s);
assert.ok(pane(view(), "lead", true).includes("모두 가져오기"));

// 답 전: 가려진 줄은 "-", 약관 화면의 큰 숫자도 "-"
const wait = view({ left: 2, ready: false, pending: ["ad_mail"], numbers: { ad_mail: null, ad_sms: null, consents_saved: null } });
assert.match(pane(wait), /광고 메일 받는 고객<\/dt><dd>-</);
assert.ok(!pane(wait).includes("광고 문자"));
assert.match(pane(wait, "term"), /저장되는 동의<\/span><span class="ig-big">-</);
assert.match(pane(view(), "term"), /<span class="ig-big">2,193건</);

// 아래 문구와 버튼
assert.ok(foot(view()).includes("고객에게 알림을 보내지 않아요") && foot(view()).includes("1,281명 가져오기") && !disabled(foot(view())));
assert.ok(foot(wait).includes("남은 질문 2개") && disabled(foot(wait)));
assert.ok(disabled(foot(view(), true)), "바꾸기로 펼친 동안");
assert.ok(disabled(foot(view({ ready: false, numbers: { contacts: 0 } }))) && foot(view({ numbers: { contacts: 0 } })).includes("가져올 고객이 없어요"));
assert.ok(foot(view({ ready: false, nothing_to_save: true })).includes("이미 모두 가져온 고객이에요"));
// 동의를 옮기지 못하는 이유(원문 16)는 서버 문장 그대로. 사람이 뺀 것은 보이지 않는다
assert.ok(foot(view({ notices: [{ code: "term_off", text: "이유 문장" }] })).includes("이유 문장"));
assert.ok(!foot(view({ notices: [{ code: "consents_dropped", text: "뺀 문장" }] })).includes("뺀 문장"));
console.log("ok: 가져오기 오른쪽 칸");
