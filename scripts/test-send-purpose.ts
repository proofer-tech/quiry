import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderMail, withPurpose, stripAd } from "../src/lib/send-blocks";
import { featureAvailable } from "../src/lib/services-on";

// D11, D19: 광고는 제목 앞에 (광고)가 한 번만 붙고, 하단 문구는 합쇼체다. 일반은 그대로다.
assert.equal(withPurpose("행사 안내", "ad"), "(광고) 행사 안내");
assert.equal(withPurpose("(광고) 행사 안내", "ad"), "(광고) 행사 안내");
assert.equal(stripAd("(광고)행사"), "행사");
assert.equal(withPurpose("점검 안내", "general"), "점검 안내");
assert.equal(withPurpose("옛 발송", null), "옛 발송");

const base = { subject: "(광고) 행사", preheader: "", blocks: [], name: null, nameFallback: "고객", sender: { company: "(주)프루퍼", address: "서울", contact: "02" }, brandName: "프루퍼", unsubUrl: "https://x/u/1", replyNote: "답장해요.", unsubLabel: "수신 거부", sentByLabel: null };
const ad = { prefix: "보내는 사람", consent: "이 메일은 광고성 정보 수신에 동의하셔서 발송되었습니다.", pre: "수신을 원하지 않으시면", tail: "를 눌러 주십시오. 로그인 없이 바로 처리됩니다." };
const a = renderMail({ ...base, ad });
for (const m of ["보내는 사람 (주)프루퍼 · 서울 · 02", "동의하셔서 발송되었습니다", "를 눌러 주십시오", "https://x/u/1"]) assert.ok(a.html.includes(m) && a.text.includes(m.split(" · ")[0]), m);
assert.ok(!a.html.includes("답장해요"), "광고 하단에는 일반 하단 문구가 없다");
assert.ok(renderMail(base).html.includes("답장해요"));

// 약관과 동의를 끄면 광고만 잠긴다
assert.equal(featureAvailable("send.ad", { form: true, link: true, send: true, term: false }), false);
assert.equal(featureAvailable("send.ad", { form: true, link: true, send: true, term: true }), true);

// 서버: 고르지 않으면 보내기를 거절하고, 광고 선택은 약관이 꺼져 있으면 저장 전에 거절한다
const data = readFileSync("src/lib/send-data.ts", "utf8");
assert.match(data, /if \(!s\.purpose\) miss\.unshift\("purpose"\)/);
assert.match(data, /s\.purpose === "ad" && !\(await adAvailable/);
assert.match(readFileSync("src/app/send/actions.ts", "utf8"), /patch\.purpose === "ad" && !featureAvailable\("send\.ad"[^\n]*ad_locked/);
console.log("send-purpose ok");
