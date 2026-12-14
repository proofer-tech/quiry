// 설치 화면 2단계 시험: 모듈을 아직 못 본 사이트와 본 사이트에서 칩과 단계 표시가 다르다.
// 실행: npx -y tsx scripts/test-form-install.tsx
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ModuleStep } from "../src/app/form/[ws]/[site]/install/InstallSteps";

const router = { refresh() {}, push() {}, replace() {}, back() {}, forward() {}, prefetch() {} } as never;
const r = (seen: boolean) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, createElement(ModuleStep, { locale: "ko", ai: "AI 문구", code: "코드", seen, now: true, no: "2", chip: seen ? "확인됨 · 오늘 오후 2:31" : "아직 확인 못 함" })));
const no = r(false), yes = r(true);
assert.match(no, /qi-step now/); assert.match(no, /qf-chip memo">아직 확인 못 함/); assert.match(no, /다시 확인/); assert.match(no, /AI 문구/);
assert.match(yes, /qi-step done/); assert.match(yes, /qf-chip ok">확인됨 · 오늘 오후 2:31/); assert.doesNotMatch(yes, /아직 확인 못 함/);
console.log("ok form-install");
