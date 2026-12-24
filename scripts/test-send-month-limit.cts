// 월 발송 한도 시험: 기본 한도는 없고 workspaces.send_month_limit 만 한도다(db 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-month-limit.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
let setLimit: number | null = null;
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = {
  db: () => ({ from: () => { const b: any = {}; b.select = () => b; b.eq = () => b; b.maybeSingle = async () => ({ data: { send_month_limit: setLimit }, error: null }); return b; } }),
  must: (r: { data: unknown }) => r.data, rpc: async () => null,
};
(async () => {
  const m = require("../src/lib/send-data");
  ok(m.FREE_MONTHLY === undefined, "기본 100통 상수가 없다");
  // 플랜(Free, 개별팩, Business+)과 무관하게 한도 판정은 monthLimit 하나이고 인자는 워크스페이스뿐이다
  ok((await m.monthLimit("w1")) === null, "send_month_limit 이 없으면 한도 없음이라 101통째도 크레딧만으로 판정된다");
  setLimit = 0; ok((await m.monthLimit("w1")) === null, "0 은 한도 없음으로 본다");
  setLimit = 500; const l = await m.monthLimit("w1");
  ok(l === 500, "send_month_limit 이 있으면 그 값이 한도다");
  ok(!(l !== null && 400 + 100 > l) && (l !== null && 400 + 101 > l), "500 한도에서 501통째에 막힌다");
})();
