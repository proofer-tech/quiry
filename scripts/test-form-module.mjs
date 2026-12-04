// 설문 모듈 브라우저 검증: node scripts/loader-serve.mjs 18793 & node scripts/test-form-module.mjs (CDP 크롬 필요, cdp.md). 정적 검사만 먼저 돈다
import fs from "node:fs";
const f = fs.readFileSync(new URL("../public/m/form.js", import.meta.url), "utf8");
const w = fs.readFileSync(new URL("../public/w.js", import.meta.url), "utf8");
if (f.includes("open" + "Form") || w.includes("open" + "Form")) throw new Error("openForm 이 남아 있어요");
for (const k of ['Quiry', 'data-quiry-form', 'form-submitted', '"form"']) if (!f.includes(k) && !f.includes(k.replace(/"/g, "'"))) throw new Error("form.js 에 없음: " + k);
console.log("정적 검사 통과");
// embed 정적 검사: 모드, 자동 탐색, 클릭 열기 제외, 사용 불가 처리
for (const k of ['embed', 'data-mode', 'MutationObserver', 'form-unavailable', 'embed=inline']) if (!f.includes(k)) throw new Error("form.js 에 embed 항목 없음: " + k);
console.log("embed 정적 검사 통과");
