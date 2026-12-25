// Business+ 시작 화면의 자동 첫 결제가 카드 등록에서 막 돌아온 한 번만 일어나는지 시험. 실행: npx -y tsx scripts/test-biz-resume.ts
import { BIZ_KEY, takeBizResume } from "../src/lib/biz-resume";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const mem = (init: Record<string, string> = {}) => { const m = { ...init }; return { getItem: (k: string) => m[k] ?? null, removeItem: (k: string) => { delete m[k]; }, m }; };
const now = 1_000_000_000;
let s = mem({ [BIZ_KEY]: String(now - 1000) });
ok(takeBizResume(s, true, now) === true && !(BIZ_KEY in s.m), "돌아온 직후: 한 번 참이고 키는 지워진다");
ok(takeBizResume(s, true, now) === false, "같은 탭에서 다시 읽으면 부르지 않는다(plan 이 free 로 돌아와도 마찬가지)");
s = mem({ [BIZ_KEY]: String(now - 1000) });
ok(takeBizResume(s, false, now) === false && !(BIZ_KEY in s.m), "카드가 준비되지 않아도 키는 소비된다");
s = mem({ [BIZ_KEY]: String(now - 31 * 60_000) });
ok(takeBizResume(s, true, now) === false && !(BIZ_KEY in s.m), "30분이 지난 표시는 무시하고 지운다");
ok(takeBizResume(mem(), true, now) === false, "표시가 없으면 부르지 않는다(새로고침, 다른 탭)");
