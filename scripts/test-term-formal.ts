import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_TEXTS, nonFormal } from "../src/lib/term-defaults";

// 점검기 자체: 해요체는 잡고 합쇼체는 통과시킨다
assert.deepEqual(nonFormal("처리했어요. 확인해 주세요."), ["처리했어요.", "확인해 주세요."]);
assert.deepEqual(nonFormal("처리했습니다. 확인해 주십시오."), []);
// 동의 문구 기본 템플릿 4개
assert.equal(Object.keys(DEFAULT_TEXTS).length, 4);
for (const [k, v] of Object.entries(DEFAULT_TEXTS)) assert.deepEqual(nonFormal(v), [], `${k} 가 합쇼체가 아니에요`);
// 안내 메일 시스템 템플릿: 마이그레이션의 문구(작은따옴표 안 한국어 문장)를 점검
const sql = readFileSync(new URL("../supabase/migrations/20261214080001_consent_notice_formal.sql", import.meta.url), "utf8");
const lines = [...sql.matchAll(/"text":"([^"]+)"/g)].map((m) => m[1]).concat([...sql.matchAll(/subject = '([^']+)'/g)].map((m) => m[1]));
assert.equal(lines.length, 4);
for (const l of lines) assert.deepEqual(nonFormal(l), [], `${l} 가 합쇼체가 아니에요`);
console.log("term-formal ok");
