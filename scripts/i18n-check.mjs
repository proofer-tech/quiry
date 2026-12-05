// 화면 문구는 사전(src/lib/i18n.ts)에만 둔다. src 와 loader 코드에 한글 리터럴(주석 제외)이 남았는지 센다.
// 실행: pnpm i18n:check [--report]  (기본은 1건이라도 있으면 실패, --report 는 건수만 출력하고 통과)
// 예외: 사전, 법무 설정값(src/lib/legal.ts, 한국어 약관 본문에 들어가는 값), 시험 데이터(*.test.*, test-*). 2~4 티켓이 끝나면 0건이어야 한다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const HAN = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
// Windows 경로(\)도 / 로 맞춰 비교한다
const SKIP = (raw) => { const p = raw.replaceAll("\\", "/"); return SKIP_POSIX(p); };
const SKIP_POSIX = (p) => /src\/lib\/i18n(-[a-z-]+)?\.ts$/.test(p) || p.endsWith("src/lib/legal.ts") || /\.test\.|\/test-|node_modules|\.next|public\/w\.js/.test(p);

function* walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx|js|mjs)$/.test(n) && !SKIP(p)) yield p;
  }
}

// 주석(// 와 /* */ 와 JSX {/* */})을 지우되 문자열과 템플릿 안의 // (URL)은 지키는 단순 스캐너. 줄 수는 유지한다
function strip(src) {
  let out = "", i = 0, q = null;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (q) {
      out += c;
      if (c === "\\") { out += n ?? ""; i += 2; continue; }
      if (c === q) q = null;
      i++;
    } else if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; }
    else if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") out += "\n"; i++; } i += 2; }
    else { if (c === '"' || c === "'" || c === "`") q = c; out += c; i++; }
  }
  return out;
}

let total = 0; const per = [];
for (const root of ["src", "loader"]) {
  for (const f of walk(root)) {
    const n = strip(readFileSync(f, "utf8")).split("\n").filter((l) => HAN.test(l)).length;
    if (n) { per.push([n, f]); total += n; }
  }
}
per.sort((a, b) => b[0] - a[0]);
if (process.argv.includes("--verbose")) per.forEach(([n, f]) => console.log(`${String(n).padStart(4)}  ${f}`));
console.log(`i18n:check 한글 리터럴 줄 ${total}개 (${per.length}개 파일)`);
if (total && !process.argv.includes("--report")) process.exit(1);
