// 앱 즐겨찾기 규칙. 실행: npx -y tsx scripts/test-app-favorites.ts
import assert from "node:assert/strict";
import { availableApps, canToggle, favoriteApps, railApps } from "../src/lib/app-favorites";
const on = { services: { form: true, link: true, send: true } };
assert.deepEqual(favoriteApps([], null), ["lead", "inbox"], "기본값: 끌 수 없는 앱만(고객, 문의)");
assert.deepEqual(favoriteApps(["send", "form"], on), ["lead", "inbox", "form", "send"], "순서는 고객, 문의, 폼, 링크, 센드");
assert.deepEqual(favoriteApps(["send"], null), ["lead", "inbox"], "센드를 끈 워크스페이스에선 빠짐");
assert.deepEqual(favoriteApps(["form"], { services: { form: false } }), ["lead", "inbox"], "폼을 끄면 빠짐");
assert.deepEqual(availableApps(null), ["lead", "inbox", "form", "link"], "센드는 기본 꺼짐");
assert.equal(canToggle("lead"), false);
assert.equal(canToggle("inbox"), false);
assert.equal(canToggle("form"), true);
const fav = favoriteApps(["form"], on);
assert.deepEqual(railApps(fav, "inbox"), ["lead", "form"], "시안 예: 고객, 문의, 폼 즐겨찾기면 문의 레일은 고객, 폼");
assert.deepEqual(railApps(fav, "form"), ["lead", "inbox"]);
assert.deepEqual(railApps(fav, "lead"), ["inbox", "form"]);
console.log("ok");
