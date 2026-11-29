// 실행: npx -y tsx scripts/test-site-page-actions.ts
// 사이트 기본 탭의 서버 액션이 일반 함수를 클로저로 잡으면 운영에서 렌더가 "Functions cannot be passed directly to Client Components" 로 실패한다
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("src/app/console/[ws]/settings/sites/[site]/page.tsx", "utf8");
const body = src.slice(src.indexOf("export default async function"));
// 컴포넌트 안의 지역 함수 선언 중 "use server" 가 없는 것(화살표 const)을 찾고, 서버 액션 본문에서 부르는지 본다
const helpers = [...body.matchAll(/^ {2}const (\w+) = (?:async )?\([^)]*\)\s*=>/gm)].map((m) => m[1]);
const actions = [...body.matchAll(/async function (\w+)\([^)]*\)[^{]*\{\s*"use server";([\s\S]*?)\n {2}\}/g)];
assert.ok(actions.length >= 3, "서버 액션 3개(run, save, ...)를 찾지 못했다");
for (const [, name, code] of actions) for (const h of helpers) assert.ok(!new RegExp(`\\b${h}\\(`).test(code), `서버 액션 ${name} 이 일반 함수 ${h} 를 클로저로 잡는다`);
console.log("ok");
