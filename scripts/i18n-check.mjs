// 화면 문구는 사전(src/lib/i18n.ts)에만 둔다. src 와 loader 코드에 한글 리터럴이 남았는지 센다.
// 세는 것은 문자열, 템플릿, JSX 글, 정규식에 한글이 있는 줄이다. TypeScript 파서로 읽으므로 주석은 세지 않는다.
// 실행: pnpm i18n:check [--verbose] [--report]  (--verbose 는 파일별 줄 수, --report 는 실패해야 할 때도 통과)
// 실패(종료 코드 1): 제외하지 않은 줄이 BASELINE 보다 늘거나, 아래 EXCLUDE 의 파일이 허용 줄 수를 넘을 때.
// 아예 읽지 않는 파일: 사전, 법무 설정값(src/lib/legal.ts, 한국어 약관 본문에 들어가는 값), 시험 데이터(*.test.*, test-*),
// 랜딩 본문(src/app/*/landing-html*.ts, src/app/{send,term}/landing/): 사전처럼 언어별 문구를 통째로 담는 원본이라 키로 옮길 대상이 아니다.
// 목표는 제외하지 않은 줄 0건이다. 남은 줄을 정리하면 BASELINE 과 EXCLUDE 의 pending 도 같이 낮춘다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

// ponytail: 총합과 파일별 줄 수만 비교한다. 한 줄을 지우고 다른 한 줄을 더하면 통과한다. 문제가 되면 줄 내용까지 비교한다
const BASELINE = 0;

const LANDING = "한국어 전용 랜딩(영어 주소가 따로 있거나 한국어 검색 유입용)";
const BOTH = "ko 와 en 을 한 자리에 함께 적었거나 ko 일 때만 실행되는 조사 처리";
const DATA = "입력 데이터를 맞추는 값(한국어 파일 머리글, 예약어, 저장된 값)";
const LAW = "법정 표기 '(광고)'";
const OPS = "사용자가 보지 않는 줄(서버 로그, 운영자 알림)";
const PG = "국내 결제창 상품명과 결제 서버 쪽 값";

// 파일: [허용 줄 수, 이유, pending]. pending 은 같은 파일에서 아직 고칠 줄 수로, BASELINE 에 들어간다
const EXCLUDE = {
  "src/app/form/tally/page.tsx": [40, LANDING],
  "src/app/form/page.tsx": [4, LANDING],
  "src/app/link/page.tsx": [3, LANDING],
  "src/app/send/page.tsx": [3, LANDING],
  "src/app/term/page.tsx": [3, LANDING],
  "src/app/term/TermLandingMotion.tsx": [1, LANDING],
  "src/app/send/SendLandingMotion.tsx": [1, BOTH],
  "src/app/FamilyLandingB.tsx": [1, BOTH],
  "src/app/LandingPage.tsx": [2, BOTH],
  "src/components/FamilySection.tsx": [11, BOTH],
  "src/components/CreditCost.tsx": [2, BOTH],
  "src/components/SiteFooter.tsx": [1, "언어 이름 '한국어'"],
  "src/app/console/[ws]/settings/plan/page.tsx": [2, BOTH],
  "src/app/console/[ws]/settings/plan/single/SinglePacks.tsx": [2, BOTH],
  "src/app/console/[ws]/settings/plan/UpgradeNote.tsx": [2, BOTH],
  "src/lib/credit-equiv.ts": [1, BOTH],
  "src/app/form/FormLandingTabs.tsx": [1, BOTH],
  "src/app/form/FormListView.tsx": [1, BOTH],
  "src/app/form/f/[id]/FormPage.tsx": [1, BOTH],
  "src/app/link/LinkLandingMotion.tsx": [2, BOTH],
  "src/app/link/go/[hash]/page.tsx": [2, BOTH],
  "src/app/link/title.ts": [1, BOTH],
  "src/components/console/ConversationView.tsx": [1, BOTH],
  "src/lib/notify/adapters/webhook.ts": [1, BOTH],
  "src/lib/mcp/consent.ts": [7, BOTH],
  "loader/form.js": [1, BOTH],
  "loader/term.js": [2, BOTH],
  "src/lib/import-csv.ts": [35, DATA],
  "src/lib/import-consent.ts": [3, DATA],
  "src/lib/import-send.ts": [8, DATA],
  "src/lib/contact-consent.ts": [2, DATA],
  "src/lib/send-blocks.ts": [5, LAW],
  "src/app/send/Composer.tsx": [1, LAW],
  "src/lib/send-vars.ts": [5, DATA],
  "src/lib/send-templates.ts": [1, DATA],
  "src/lib/term-public.ts": [11, DATA],
  "src/lib/consent-notice.ts": [1, DATA],
  "src/app/term/md-wysiwyg.ts": [1, DATA],
  "src/app/form/[ws]/f/[id]/responses/page.tsx": [1, DATA],
  "src/lib/term-defaults.ts": [5, "한국어 약관 초안"],
  "src/lib/billing.ts": [3, PG],
  "src/lib/pack-pay.ts": [7, PG],
  "src/lib/payapp-card.ts": [2, PG],
  "src/lib/payapp-charge.ts": [1, PG],
  "src/lib/payapp-checkout.ts": [1, PG],
  "src/app/api/payapp/notify/route.ts": [1, PG],
  "src/lib/notify/operator.ts": [5, OPS],
  "src/lib/payapp-alert.ts": [4, OPS],
  "src/lib/send-watch.ts": [6, OPS],
  "src/app/send/actions.ts": [1, OPS],
};

const HAN = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
// Windows 경로(\)도 / 로 맞춰 비교한다
const SKIP = (raw) => { const p = raw.replaceAll("\\", "/"); return SKIP_POSIX(p); };
const SKIP_POSIX = (p) => /src\/lib\/i18n(-[a-z-]+)?\.ts$/.test(p) || p.endsWith("src/lib/legal.ts") || /src\/app\/([^/]+\/landing-html[^/]*\.ts$|(send|term)\/landing\/)/.test(p) || /\.test\.|\/test-|node_modules|\.next|public\/w\.js/.test(p);

function* walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx|js|mjs)$/.test(n) && !SKIP(p)) yield p;
  }
}

const TEXT = new Set(["StringLiteral", "NoSubstitutionTemplateLiteral", "TemplateHead", "TemplateMiddle", "TemplateTail", "JsxText", "RegularExpressionLiteral"].map((k) => ts.SyntaxKind[k]));

// 리터럴 안에서 한글이 있는 줄 번호의 개수
function count(file) {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const lines = new Set();
  const visit = (n) => {
    if (TEXT.has(n.kind)) {
      // JSX 글은 앞 공백과 줄바꿈도 본문이라 pos 부터 읽는다
      const start = n.kind === ts.SyntaxKind.JsxText ? n.pos : n.getStart(sf);
      const first = sf.getLineAndCharacterOfPosition(start).line;
      sf.text.slice(start, n.end).split("\n").forEach((l, i) => { if (HAN.test(l)) lines.add(first + i); });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return lines.size;
}

let total = 0, excluded = 0; const per = [], over = [], under = [], seen = new Set();
for (const root of ["src", "loader"]) {
  for (const f of walk(root)) {
    const n = count(f);
    if (!n) continue;
    const key = f.replaceAll("\\", "/");
    const [allow = 0, , pending = 0] = EXCLUDE[key] ?? [];
    const skip = Math.min(n, allow), rest = EXCLUDE[key] ? Math.min(n - skip, pending) : n;
    if (n > skip + rest) over.push(`${key}: ${n}줄, 허용 ${allow + pending}줄`);
    if (EXCLUDE[key]) { seen.add(key); if (n < allow + pending) under.push(`${key}: ${n}줄, 허용 ${allow + pending}줄`); }
    excluded += skip; total += rest;
    per.push([n, key, skip]);
  }
}
under.push(...Object.keys(EXCLUDE).filter((k) => !seen.has(k)).map((k) => `${k}: 0줄`));
per.sort((a, b) => b[0] - a[0]);
if (process.argv.includes("--verbose")) per.forEach(([n, f, skip]) => console.log(`${String(n).padStart(4)}  ${f}${skip ? ` (제외 ${skip})` : ""}`));
console.log(`i18n:check 제외하지 않은 한글 리터럴 줄 ${total}개, 기준값 ${BASELINE}개 (제외 ${excluded}개)`);
let failed = false;
if (over.length) {
  console.log(`제외 파일의 허용 줄 수를 넘었습니다. 문구는 src/lib/i18n.ts 로 옮기세요. 제외할 줄이면 EXCLUDE 의 허용 줄 수와 이유를 고칩니다.\n  ${over.join("\n  ")}`);
  failed = true;
}
if (total > BASELINE) {
  console.log(`기준값보다 ${total - BASELINE}줄 늘었습니다. 문구는 src/lib/i18n.ts 로 옮기세요. 늘어난 파일은 pnpm i18n:check --verbose 의 파일별 줄 수를 main 과 비교해 찾습니다.`);
  failed = true;
} else if (total < BASELINE) {
  console.log(`기준값보다 ${BASELINE - total}줄 줄었습니다. scripts/i18n-check.mjs 의 BASELINE 을 ${total} 로 낮추세요.`);
}
if (under.length) console.log(`허용 줄 수보다 적은 제외 파일이 있습니다. EXCLUDE 의 숫자를 낮추세요.\n  ${under.join("\n  ")}`);
if (failed && !process.argv.includes("--report")) process.exit(1);
