// 호스트와 언어별 페이지 제목, og:site_name. 실행: npx -y tsx scripts/test-page-titles.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hostBrand, hostTitle, titleBrand, brandedMeta } from "../src/lib/host-brand";
import { shareMeta } from "../src/lib/seo";
import { t } from "../src/lib/i18n";

const ko: [string, string][] = [["chat.quiry.me", "콰이어리 문의"], ["form.quiry.me", "콰이어리 설문"], ["link.quiry.me", "콰이어리 링크"], ["send.quiry.me", "콰이어리 발송"],
  ["term.quiry.me", "콰이어리 약관과 동의"], ["lead.localhost:3000", "콰이어리 고객"], ["quiry.me", "콰이어리"]];
for (const [host, name] of ko) {
  assert.equal(titleBrand(host, "ko"), name);
  assert.equal(hostTitle("로그인", host, "ko").absolute, `로그인 - ${name}`);
  assert.equal(titleBrand(host, "en"), "quiry"); // 영어 콘솔 틀은 그대로
}
// 영어 로그인, 404 는 form, link 호스트만 앱 이름이 붙는다(이전과 같다)
for (const [host] of ko) assert.equal(hostBrand(host, "en"), host.startsWith("form.") ? "quiry form" : host.startsWith("link.") ? "quiry link" : "quiry");

const og = (L: "ko" | "en", url: string) => shareMeta(L, "제목", "설명", url).openGraph as { title: string; siteName: string };
assert.deepEqual([og("ko", "https://quiry.me/docs/widget").siteName, og("ko", "https://quiry.me/privacy").siteName, og("ko", "https://form.quiry.me/tally").siteName, og("ko", "https://chat.quiry.me/channeltalk").siteName, og("ko", "https://quiry.me/privacy").title],
  ["콰이어리 매뉴얼", "콰이어리", "콰이어리 설문", "콰이어리 문의", "제목"]);
for (const u of ["https://quiry.me/en/docs", "https://link.quiry.me/en"]) assert.equal(og("en", u).siteName, "quiry");

assert.deepEqual(brandedMeta("약관", "term.quiry.me", "ko"), { title: { absolute: "약관 - 콰이어리 약관과 동의" }, openGraph: { siteName: "콰이어리 약관과 동의" } });
assert.equal(brandedMeta(null, "quiry.me", "en").title.absolute, "quiry");

// 제목용 키: 한국어는 새 이름으로 끝나고 영어는 글자까지 이전과 같다
const keys: [string, string, string][] = [
  ["form.title.brand", "콰이어리 설문", "quiry form"], ["send.title.brand", "콰이어리 발송", "quiry send"], ["term.title.brand", "콰이어리 약관과 동의", "quiry Terms & Consent"],
  ["lead.title.brand", "콰이어리 고객", "quiry customers"], ["legal.meta.title", "{doc} - 콰이어리", "{doc} - quiry"], ["manual.meta.home", "콰이어리 매뉴얼", "quiry manual"],
  ["manual.meta.title", "{title} - 콰이어리 매뉴얼", "{title} - quiry manual"], ["fl.title", "콰이어리 - 흩어진 고객을 한 사람으로", "quiry - Scattered customers, one person"],
  ["family.docTitle", "패밀리 - 콰이어리", "quiry family"], ["family.tabTitle", "패밀리", "quiry family"],
  ["ct.meta.title", "채널톡 대안, 문의 기록째 옮겨 오기 - 콰이어리 문의", "Channel Talk Alternative with Chat History Migration - quiry"],
];
for (const [k, k0, en] of keys) assert.deepEqual([t("ko", k), t("en", k)], [k0, en], k);
assert.match(readFileSync("src/app/link/title.ts", "utf8"), /"%s - quiry link" : "%s - 콰이어리 링크"/);
// 로고, 본문에 쓰는 키는 그대로
assert.deepEqual([t("ko", "common.app.title"), t("ko", "family.title")], ["quiry", "quiry 패밀리"]);
for (const [file, name] of [["link", "콰이어리 링크"], ["send", "콰이어리 발송"], ["form/tally", "콰이어리 설문"]])
  assert.match(readFileSync(`src/app/${file}/page.tsx`, "utf8"), new RegExp(`const TITLE = "[^"]+ - ${name}";`));
console.log("test-page-titles ok");
