// 2년 재확인 안내 시험: 대상 날짜 경계, 같은 주기 한 번만, 꺼진 곳은 보내지 않음. 실행: npx -y tsx scripts/test-consent-reconfirm.ts
import { dueOn, reconfirmCycle, runReconfirm, type Deps, type Ws } from "../src/lib/consent-reconfirm";

const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const g = new Date("2024-12-20T03:00:00Z"); // 한국 시각 2024-12-20 12시 동의 -> 2026-12-20 도래
ok(dueOn(g) === "2026-12-20", "2년째 되는 날");
ok(dueOn(new Date("2024-02-29T03:00:00Z")) === "2026-03-01", "2월 29일 동의는 3월 1일");
const at = (s: string) => new Date(`${s}T12:00:00+09:00`);
ok(reconfirmCycle(g, at("2026-11-19"), 30) === null, "30일 전보다 하루 이르면 아니다");
ok(reconfirmCycle(g, at("2026-11-20"), 30) === "2026-12-20", "30일 전 당일은 대상");
ok(reconfirmCycle(g, at("2026-12-19"), 30) === "2026-12-20", "도래 하루 전도 대상(돌지 못한 날 보정)");
ok(reconfirmCycle(g, at("2026-12-20"), 30) === null, "도래 당일부터는 아니다");
ok(reconfirmCycle(g, at("2026-12-05"), 14) === null && reconfirmCycle(g, at("2026-12-06"), 14) === "2026-12-20", "14일 전 경계");
ok(reconfirmCycle(g, new Date("2026-11-19T15:00:00Z"), 30) === "2026-12-20", "UTC 15시는 한국 다음 날");

const on = { term: { reconfirm: { on: true } } };
const ws = (o: Partial<Ws> = {}): Ws => ({ id: "w1", name: "하루", plan: "partner", settings: on, ...o });
const mk = (w: Ws[], sendOn = true) => {
  const notices = new Set<string>(), sent: string[] = [];
  const deps: Deps = {
    workspaces: async () => w, sendOn: async () => sendOn,
    candidates: async () => [{ contact_id: "c1", item_id: "i1", event_id: 1, granted_at: g }, { contact_id: "c2", item_id: "i1", event_id: 2, granted_at: g }],
    done: async () => new Set(notices),
    targets: async (_w, ids) => ids.filter((i) => i === "c1").map((i) => ({ contact_id: i, email: "t@demo.test", name: "하루" })), // c2 는 주소 없음
    template: async () => ({ subject: "재확인 안내", blocks: [{ type: "p", runs: [{ text: "{동의일} 에 {사이트} 수신에 동의하셨습니다." }] }] }),
    send: async (_w, items) => { sent.push(...items.map((i) => JSON.stringify(i.blocks) + i.subject)); },
    record: async (_w, n) => { const k = `${n.contact_id}:${n.item_id}:${n.cycle_key}`; if (notices.has(k)) return "dup"; notices.add(k); return "ok"; },
  };
  return { deps, sent };
};
let i = 0; const id = () => `r${i++}`, L = undefined;
{
  const { deps, sent } = mk([ws()]);
  const a = await runReconfirm(deps, at("2026-11-25"), L, id);
  ok(a.sent === 1 && a.skipped === 1 && sent.length === 1, "대상 한 명만 나간다(주소 없는 고객은 건너뜀)");
  ok(sent[0].includes("2024. 12. 20 에 하루 수신") && sent[0].includes("[하루] 재확인 안내"), "본문에 동의일과 사이트가 채워진다");
  const b = await runReconfirm(deps, at("2026-11-25"), L, id);
  const c = await runReconfirm(deps, at("2026-11-26"), L, id);
  ok(b.sent === 0 && c.sent === 0 && sent.length === 1, "같은 날 두 번, 다음 날에도 같은 주기는 한 번");
}
{
  const { deps } = mk([ws({ plan: "free" })]); ok((await runReconfirm(deps, at("2026-11-25"), L, id)).sent === 0, "비 Partner 는 보내지 않는다");
}
{
  const { deps } = mk([ws({ settings: { term: { reconfirm: { on: false } } } })]); ok((await runReconfirm(deps, at("2026-11-25"), L, id)).sent === 0, "재확인 꺼짐이면 보내지 않는다");
}
{
  const { deps } = mk([ws()], false); ok((await runReconfirm(deps, at("2026-11-25"), L, id)).sent === 0, "발송이 꺼져 있으면 보내지 않는다");
}
{
  const { deps, sent } = mk([ws({ settings: { term: { reconfirm: { on: true }, reconfirm_lead_days: 14 } } })]);
  ok((await runReconfirm(deps, at("2026-11-25"), L, id)).sent === 0 && !sent.length, "14일로 설정하면 30일 전에는 보내지 않는다");
  ok((await runReconfirm(deps, at("2026-12-07"), L, id)).sent === 1, "14일 창에 들어오면 보낸다");
}
