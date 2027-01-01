// 2년 재확인 안내 시험: 대상 날짜 경계, 같은 주기 한 번만, 꺼진 곳은 보내지 않음. 실행: npx -y tsx scripts/test-consent-reconfirm.ts
import { anniversary, dueOn, reconfirmCycle, reconfirmPending, runReconfirm, type Deps, type Ws } from "../src/lib/consent-reconfirm";

const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const g = new Date("2024-12-20T03:00:00Z"); // 한국 시각 2024-12-20 12시 동의 -> 2026-12-20 도래
ok(dueOn(g) === "2026-12-20", "2년째 되는 날");
ok(dueOn(new Date("2024-02-29T03:00:00Z")) === "2026-03-01", "2월 29일 동의는 3월 1일");
const at = (s: string) => new Date(`${s}T12:00:00+09:00`);
ok(reconfirmCycle(g, at("2026-11-19"), 30) === null, "30일 전보다 하루 이르면 아니다");
ok(reconfirmCycle(g, at("2026-11-20"), 30) === "2026-12-20", "30일 전 당일은 대상");
ok(reconfirmCycle(g, at("2026-12-19"), 30) === "2026-12-20", "도래 하루 전도 대상(돌지 못한 날 보정)");
ok(reconfirmCycle(g, at("2026-12-20"), 30) === null, "도래 당일부터는 아니다");
// 2년마다: 2년, 4년, 6년
ok(dueOn(g, at("2026-12-20")) === "2028-12-20" && dueOn(g, at("2028-12-20")) === "2030-12-20", "지난 기한 다음은 4년, 6년째");
ok(reconfirmCycle(g, at("2028-11-19"), 30) === null && reconfirmCycle(g, at("2028-11-20"), 30) === "2028-12-20", "4년째도 30일 전부터");
const leap = new Date("2024-02-29T03:00:00Z");
ok(anniversary(leap, 1) === "2026-03-01" && anniversary(leap, 2) === "2028-02-29" && anniversary(leap, 3) === "2030-03-01", "2월 29일은 원래 동의일에서 매번 계산");
ok(reconfirmCycle(g, at("2027-06-01"), 30) === null, "2년이 넘은 동의를 가져와도 바로 보내지 않고 다음 기한부터");
ok(reconfirmPending(g, at("2026-11-25"), 30, new Set())?.state === "due" && reconfirmPending(g, at("2026-11-25"), 30, new Set(["2026-12-20"])) === null, "다가온 기한은 안내가 나가면 사라진다");
ok(reconfirmPending(g, at("2027-06-01"), 30, new Set())?.state === "overdue" && reconfirmPending(g, at("2027-06-01"), 30, new Set(["2026-12-20"])) === null && reconfirmPending(g, at("2025-06-01"), 30, new Set()) === null, "안 나간 지난 기한은 지남으로 남는다");
ok(reconfirmCycle(g, at("2026-12-05"), 14) === null && reconfirmCycle(g, at("2026-12-06"), 14) === "2026-12-20", "14일 전 경계");
ok(reconfirmCycle(g, new Date("2026-11-19T15:00:00Z"), 30) === "2026-12-20", "UTC 15시는 한국 다음 날");

const on = { term: { reconfirm: { on: true } } };
const ws = (o: Partial<Ws> = {}): Ws => ({ id: "w1", name: "하루", plan: "partner", settings: on, ...o });
const mk = (w: Ws[], sendOn = true) => {
  const notices = new Set<string>(), sent: string[] = [];
  const deps: Deps = {
    workspaces: async () => w, sendOn: async () => sendOn,
    candidates: async () => [{ contact_id: "c1", item_id: "i1", key: "marketing_email", event_id: 1, granted_at: g }, { contact_id: "c2", item_id: "i1", key: "marketing_email", event_id: 2, granted_at: g }],
    done: async () => new Set(notices),
    targets: async (_w, ids) => ids.filter((i) => i === "c1").map((i) => ({ contact_id: i, email: "t@demo.test", name: "하루" })), // c2 는 주소 없음
    template: async () => ({ subject: "재확인 안내", blocks: [{ type: "p", runs: [{ text: "{동의일} 에 {사이트} 광고 메일 수신에 동의하셨습니다." }] }] }),
    send: async (_w, items) => { sent.push(...items.map((i) => JSON.stringify(i.blocks) + i.subject)); },
    record: async (_w, n) => { const k = `${n.contact_id}:${n.item_id}:${n.cycle_key}`; if (notices.has(k)) return "dup"; notices.add(k); return "ok"; },
  };
  return { deps, sent };
};
let i = 0; const id = () => `r${i++}`;
{
  const { deps, sent } = mk([ws()]);
  const a = await runReconfirm(deps, at("2026-11-25"), id);
  ok(a.sent === 1 && a.skipped === 1 && sent.length === 1, "대상 한 명만 나간다(주소 없는 고객은 건너뜀)");
  ok(sent[0].includes("2024. 12. 20 에 하루 광고 메일 수신") && sent[0].includes("[하루] 재확인 안내"), "본문에 동의일과 사이트가 채워진다");
  const b = await runReconfirm(deps, at("2026-11-25"), id);
  const c = await runReconfirm(deps, at("2026-11-26"), id);
  ok(b.sent === 0 && c.sent === 0 && sent.length === 1, "같은 날 두 번, 다음 날에도 같은 주기는 한 번");
}
{
  const { deps } = mk([ws({ plan: "free" })]); ok((await runReconfirm(deps, at("2026-11-25"), id)).sent === 0, "비 Partner 는 보내지 않는다");
}
{
  const { deps } = mk([ws({ settings: { term: { reconfirm: { on: false } } } })]); ok((await runReconfirm(deps, at("2026-11-25"), id)).sent === 0, "재확인 꺼짐이면 보내지 않는다");
}
{
  const { deps } = mk([ws()], false); ok((await runReconfirm(deps, at("2026-11-25"), id)).sent === 0, "발송이 꺼져 있으면 보내지 않는다");
}
{
  const { deps, sent } = mk([ws({ settings: { term: { reconfirm: { on: true }, reconfirm_lead_days: 14 } } })]);
  ok((await runReconfirm(deps, at("2026-11-25"), id)).sent === 0 && !sent.length, "14일로 설정하면 30일 전에는 보내지 않는다");
  ok((await runReconfirm(deps, at("2026-12-07"), id)).sent === 1, "14일 창에 들어오면 보낸다");
}
// 문자, 야간 항목: 한 고객에게 한 통, 항목 이름은 실제 항목
{
  const { deps, sent } = mk([ws()]);
  deps.candidates = async () => ["marketing_email", "marketing_sms", "night_ad"].map((key, n) => ({ contact_id: "c1", item_id: key, key, event_id: n, granted_at: g }));
  const r = await runReconfirm(deps, at("2026-11-25"), id);
  ok(r.sent === 3 && sent.length === 1 && sent[0].includes("광고 메일 수신, 광고 문자 수신, 야간 광고 수신"), "세 항목은 한 통에 모으고 기록은 항목마다");
  ok((await runReconfirm(deps, at("2026-11-26"), id)).sent === 0 && sent.length === 1, "같은 주기는 다시 보내지 않는다");
}
{
  const { deps, sent } = mk([ws()]);
  deps.candidates = async () => [{ contact_id: "c1", item_id: "i2", key: "marketing_sms", event_id: 9, granted_at: g }];
  ok((await runReconfirm(deps, at("2026-11-25"), id)).sent === 1 && sent[0].includes("광고 문자 수신에 동의") && !sent[0].includes("광고 메일"), "문자 동의만 있으면 문자라고 적는다");
}
