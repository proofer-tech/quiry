// 모든 사이트와 같게 / 이 사이트만 따로: 값 해석(effectiveSite) 시험
import assert from "node:assert/strict";
import { effectiveSite, type SiteRow, type WsDefaults } from "../src/lib/site-view";

const ws = { defaults_seeded_at: "2026-12-01", widget_locale: "ko", privacy_url: "https://ws/p", intro_title: "WS 인사" } as unknown as WsDefaults;
const site = (overrides: string[]) => ({ overrides, widget_locale: "en", privacy_url: "https://site/p", intro_title: "사이트 인사", theme_override: {} }) as unknown as SiteRow & Record<string, unknown>;

// 같게(overrides 없음): 워크스페이스 값
const same = effectiveSite(ws, site([])) as Record<string, unknown>;
assert.equal(same.widget_locale, "ko"); assert.equal(same.privacy_url, "https://ws/p"); assert.equal(same.intro_title, "WS 인사");
// 따로(locale 만): 그 섹션만 사이트 값
const own = effectiveSite(ws, site(["locale"])) as Record<string, unknown>;
assert.equal(own.widget_locale, "en"); assert.equal(own.privacy_url, "https://ws/p");
// 마이그레이션 전(기본값 열 없음)은 사이트 값 그대로
assert.equal((effectiveSite({} as WsDefaults, site([])) as Record<string, unknown>).widget_locale, "en");
console.log("site-inherit ok");
