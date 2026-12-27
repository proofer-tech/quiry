// 화면 문구는 사전(src/lib/i18n.ts)에만 둔다. src 와 loader 코드에 한글 리터럴(주석 제외)이 남았는지 센다.
// 실행: pnpm i18n:check [--verbose] [--report]  (BASELINE 보다 늘 때만 실패, --verbose 는 파일별 줄 수, --report 는 늘어도 통과)
// 예외: 사전, 법무 설정값(src/lib/legal.ts, 한국어 약관 본문에 들어가는 값), 시험 데이터(*.test.*, test-*),
// 랜딩 본문(src/app/*/landing-html*.ts, src/app/send/landing/): 사전처럼 언어별 문구를 통째로 담는 원본이라 키로 옮길 대상이 아니다.
// 목표는 0건이다. 남은 줄을 정리하면 BASELINE 도 같이 낮춘다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// ponytail: 총합만 비교한다. 한 줄을 지우고 다른 한 줄을 더하면 통과한다. 문제가 되면 파일별 기준값으로 바꾼다
const BASELINE = 375;

const HAN = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
// Windows 경로(\)도 / 로 맞춰 비교한다
const SKIP = (raw) => { const p = raw.replaceAll("\\", "/"); return SKIP_POSIX(p); };
const SKIP_POSIX = (p) => /src\/lib\/i18n(-[a-z-]+)?\.ts$/.test(p) || p.endsWith("src/lib/legal.ts") || /src\/app\/([^/]+\/landing-html[^/]*\.ts$|send\/landing\/)/.test(p) || /\.test\.|\/test-|node_modules|\.next|public\/w\.js/.test(p);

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
console.log(`i18n:check 한글 리터럴 줄 ${total}개 (${per.length}개 파일), 기준값 ${BASELINE}개`);
if (total > BASELINE) {
  console.log(`기준값보다 ${total - BASELINE}줄 늘었습니다. 문구는 src/lib/i18n.ts 로 옮기세요. 늘어난 파일은 pnpm i18n:check --verbose 의 파일별 줄 수를 main 과 비교해 찾습니다.`);
  if (!process.argv.includes("--report")) process.exit(1);
} else if (total < BASELINE) {
  console.log(`기준값보다 ${BASELINE - total}줄 줄었습니다. scripts/i18n-check.mjs 의 BASELINE 을 ${total} 로 낮추세요.`);
}
