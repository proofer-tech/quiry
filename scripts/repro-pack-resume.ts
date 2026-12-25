// 재현 시험(티켓 7a94ec07): 개별팩 PackResume 이 "카드 등록이 막 끝났다"를 확인하지 않고 sessionStorage 표시와 30분 시간만 보고 결제를 요청한다.
// 상황: 카드 없이 개별팩 결제를 누르고(표시가 남는다) 카드 등록 창을 닫은 뒤, 30분 안에 같은 탭에서 Business+ 시작이나 자동 충전 카드 등록으로 카드를 등록하고 요금제 화면에 돌아오면, 누르지 않은 개별팩 결제가 나간다.
// 이 시험은 고치기 전에는 실패하는 것이 맞다. 기본 시험(pnpm test)에 넣지 않는다. 실행: npx -y tsx scripts/repro-pack-resume.ts
import { readFileSync } from "node:fs";
const src = readFileSync("src/app/console/[ws]/settings/plan/single/PackResume.tsx", "utf8");
const page = readFileSync("src/app/console/[ws]/settings/plan/page.tsx", "utf8");
const pageUse = page.split("\n").find((l) => l.includes("<PackResume")) ?? "";
// 고쳐진 모습: 화면이 카드가 이번에 막 등록됐는지(카드 준비 여부 등)를 PackResume 에 넘기고, 컴포넌트가 그 값이 참일 때만 chargePacksAction 을 부른다.
const passesCard = /cardReady|hasCard|card=/.test(pageUse) && /cardReady|hasCard|card\b/.test(src.split("chargePacksAction(ws")[0].split("useEffect")[1] ?? "");
if (passesCard) { console.log("PASS PackResume 이 카드 등록 완료를 확인한다"); process.exit(0); }
console.error("FAIL PackResume 은 표시(PACK_KEY)와 30분만으로 chargePacksAction 을 부른다. 다른 경로로 등록된 카드가 있어도 결제된다.");
process.exit(1);
