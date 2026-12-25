import assert from "node:assert/strict";
import { appFromUrl, settingsHome, APP_ITEMS, SETTINGS_APPS } from "../src/lib/settings-apps";

const B = "https://quiry.me/console/pf";
assert.equal(appFromUrl("/console/pf/settings", null), "inquiry");
assert.equal(appFromUrl("/console/pf/settings/members", "lead"), "lead");
assert.equal(appFromUrl("/console/pf/settings/members", "bogus"), "inquiry");
assert.equal(appFromUrl("/console/pf/settings/app/send/unsub", null), "send");
assert.equal(appFromUrl("/console/pf/settings/app/x/y", null), "inquiry");
assert.equal(settingsHome("inquiry", B), `${B}/settings`);
assert.equal(settingsHome("lead", B), `${B}/settings/app/lead/fields?app=lead`);
assert.equal(settingsHome("link", B), `${B}/settings/workspace?app=link`);
// 앱마다 첫 화면 주소가 있고, 링크와 family 만(약관은 자동 통지 화면 하나) 앱 설정이 없다
for (const a of SETTINGS_APPS) assert.equal(APP_ITEMS[a].length === 0, a === "link" || a === "family");
console.log("settings-apps ok");

import { siteScope, scopeHref } from "../src/lib/settings-apps";
const S = "/console/pf/settings";
assert.deepEqual(siteScope(S), { key: null, section: "" });
assert.deepEqual(siteScope(`${S}/design`), { key: null, section: "/design" });
assert.deepEqual(siteScope(`${S}/s/pofol`), { key: "pofol", section: "" });
assert.deepEqual(siteScope(`${S}/s/pofol/notifications/webhooks/new`), { key: "pofol", section: "/notifications" });
assert.deepEqual(siteScope(`${S}/members`), { key: null, section: "" });
assert.equal(scopeHref(S, "pofol", "/design"), `${S}/s/pofol/design`);
assert.equal(scopeHref(S, null, "/design"), `${S}/design`);
console.log("scope ok");

import { withApp } from "../src/lib/settings-apps";
assert.equal(withApp(`${S}/profile`, "lead"), `${S}/profile?app=lead`);
assert.equal(withApp(`${S}/notifications?lock=webhook`, "family"), `${S}/notifications?lock=webhook&app=family`);
assert.equal(withApp(`${S}/profile`, "inquiry"), `${S}/profile`);
console.log("withApp ok");

import { compactSettingsTarget } from "../src/lib/settings-apps";
assert.equal(compactSettingsTarget(`${S}/billing`, S), `${S}/profile?pc=1`);
assert.equal(compactSettingsTarget(S, S), `${S}/profile?pc=1`);
assert.equal(compactSettingsTarget(`${S}/app/send/unsub`, S), `${S}/profile?pc=1`);
assert.equal(compactSettingsTarget(`${S}/profile`, S), null);
assert.equal(compactSettingsTarget(`${S}/me/notifications`, S), null);
console.log("compact ok");
