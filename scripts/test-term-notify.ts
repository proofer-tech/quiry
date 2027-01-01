// 약관 배포 알림 시험: 보낼 시각 규칙, 메일 본문의 두 링크, 예약 시각에 대상 고객으로 큐에 들어가는지.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-term-notify.ts
import { noticeSchedule, changeNoticeMail, queueChangeNotice, compareUrl, type QueueIo } from "../src/lib/term-notify";
import { renderMail } from "../src/lib/send-blocks";

const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const d = (s: string) => new Date(s);

// 규칙: 시행일 8일 전(불리한 변경은 31일 전) 오전 10시(한국 시각). 알릴 수 있는 마지막 날은 7일(30일) 전
const a = noticeSchedule("2026-12-23", false, d("2026-12-15T12:00:00+09:00"));
ok(a.ok && a.notifyOn === "2026-12-16" && a.at.toISOString() === d("2026-12-15T12:00:00+09:00").toISOString(), "시행일 12-23 은 12-15 10시가 기본이고 지났으면 지금");
ok(noticeSchedule("2026-12-23", false, d("2026-12-01T12:00:00+09:00")).at.toISOString() === d("2026-12-15T10:00:00+09:00").toISOString(), "시행일 8일 전 오전 10시");
const b = noticeSchedule("2027-01-15", true, d("2026-12-15T12:00:00+09:00"));
ok(b.ok && b.notifyOn === "2026-12-16", "불리한 변경의 마지막 날은 30일 전");
ok(noticeSchedule("2027-01-15", true, d("2026-12-01T12:00:00+09:00")).at.toISOString() === d("2026-12-15T10:00:00+09:00").toISOString(), "불리한 변경은 31일 전 오전 10시");
ok(!noticeSchedule("2026-12-22", false, d("2026-12-16T09:00:00+09:00")).ok, "시행일이 7일보다 가까우면 고를 수 없다");
ok(!noticeSchedule("2026-12-23", true, d("2026-12-16T09:00:00+09:00")).ok, "불리한 변경은 30일보다 가까우면 고를 수 없다");
const c = noticeSchedule("2026-12-23", false, d("2026-12-16T15:00:00+09:00"));
ok(c.ok && c.at.toISOString() === d("2026-12-16T15:00:00+09:00").toISOString(), "당일 10시가 지났으면 지금 보낸다");
ok(noticeSchedule("2026-12-23", false, d("2026-12-15T16:00:00Z")).ok, "UTC 12-15 16시는 한국 12-16 이라 12-23 시행도 된다");

// 메일 본문: 약관 비교 보기 링크와 수신 동의 철회 링크
const mail = changeNoticeMail({ site: "프루퍼", itemName: "광고성 정보 수신 동의", effectiveOn: "2026-12-23", compareUrl: "https://term.quiry.me/w/i1/2026-12-23-1?vs=2026-12-14-1", withdrawUrl: "https://send.quiry.me/u/abc" });
ok(mail.subject === "[프루퍼] 광고성 정보 수신 동의 내용이 바뀝니다", "제목");
const runs = mail.blocks[0].type === "p" ? mail.blocks[0].runs : [];
ok(runs.some((r) => r.href?.includes("?vs=") && r.text === "약관 비교 보기"), "약관 비교 보기 링크");
ok(runs.some((r) => r.href === "https://send.quiry.me/u/abc" && r.text === "수신 동의 철회"), "수신 동의 철회 링크");
ok(runs.map((r) => r.text).join("").startsWith("2026. 12. 23 부터 동의 문구가 바뀝니다."), "시행일 문구");
ok(compareUrl("w", "i1", "2026-12-23-1", null) === "https://term.quiry.me/w/i1/2026-12-23-1", "이전 버전이 없으면 비교 쿼리 없음");

// 렌더: html 에 두 링크가 <a href> 로 나간다
const out = renderMail({ subject: mail.subject, preheader: "", blocks: mail.blocks, name: "고객", nameFallback: "고객", sender: {}, brandName: "프루퍼", unsubUrl: "https://send.quiry.me/u/abc", replyNote: "", unsubLabel: "수신 거부", sentByLabel: null } as never).html;
ok(out.includes('href="https://send.quiry.me/u/abc"') && out.includes("vs=2026-12-14-1") && out.includes("약관 비교 보기") && out.includes("수신 동의 철회"), "렌더한 html 에 두 링크");

// 큐 등록: 대상 고객으로, 예약 시각과 함께, 배포 한 건마다 한 그룹
(async () => {
  const calls: { added?: unknown; record?: unknown } = {};
  const io: QueueIo = {
    consenters: async () => [{ contact_id: "c1", email: "a@x.co", name: "가" }, { contact_id: "c2", email: "b@x.co", name: "나" }],
    add: (async (_ws: string, _actor: unknown, input: { deployId?: string; sendAt?: Date; kind: string; items: { id?: string; email: string; blocks?: unknown }[] }) => { calls.added = input; return { send_id: "s1", created: true, added: input.items.length }; }) as never,
    record: (async (...args: unknown[]) => { calls.record = args; return { recorded: 2 }; }) as never,
  };
  const at = d("2026-12-16T10:00:00+09:00");
  const r = await queueChangeNotice("w1", { type: "system" }, { textId: "t1", itemId: "i1", itemName: "광고성 정보 수신 동의", site: "프루퍼", effectiveOn: "2026-12-23", compareUrl: "https://term.quiry.me/w/i1/v", sendAt: at }, io);
  const inp = calls.added as { deployId: string; sendAt: Date; kind: string; items: { id: string; email: string; blocks: { runs: { href?: string }[] }[] }[] };
  ok(r?.send_id === "s1" && inp.kind === "change" && inp.deployId === "t1", "배포 한 건마다 변경 알림 그룹(주기 키는 문구 id)");
  ok(inp.sendAt.getTime() === at.getTime(), "예약 시각이 그대로 넘어간다");
  ok(inp.items.map((i) => i.email).join() === "a@x.co,b@x.co", "대상은 동의한 고객");
  ok(inp.items.every((i) => i.blocks[0].runs.some((x) => x.href === `${process.env.SEND_BASE_URL ?? "https://send.quiry.me"}/u/${i.id}`)), "받는 사람마다 자기 철회 링크");
  ok(new Set(inp.items.map((i) => i.id)).size === 2, "받는 사람 id 가 다르다");
  ok(JSON.stringify(calls.record) === JSON.stringify(["w1", { type: "system" }, "s1", "t1", "i1"]), "안내 기록을 남긴다");
  io.consenters = async () => [];
  ok((await queueChangeNotice("w1", { type: "system" }, { textId: "t1", itemId: "i1", itemName: "x", site: "x", effectiveOn: "2026-12-23", compareUrl: "u", sendAt: at }, io)) === null, "동의한 고객이 없으면 만들지 않는다");
})();

// 약관 항목 메일과 안내문(요구 42243549 시험 안내문)
const MSG = "지금 파트너로 쓰고 계셔서 요금과 결제에 관한 내용은 해당하지 않습니다. 새로 결제하실 것 없이 지금처럼 쓰시면 됩니다.\n- Business 요금제의 요금, 크레딧을 새로 두었습니다. (파트너는 해당 없음)\n- 자세한 내용은 [안내](https://quiry.me/a)와 https://quiry.me/b 에 있습니다. <b>x</b>";
const base = { site: "프루퍼", itemName: "이용약관", effectiveOn: "2026-12-23", compareUrl: "https://term.quiry.me/w/i1/v?vs=u", withdrawUrl: "https://send.quiry.me/u/abc", fullUrl: "https://term.quiry.me/w/i1/v", contact: "help@x.co" };
const flat = (m: { blocks: { type: string; runs?: { text: string }[]; items?: { text: string }[][] }[] }) => m.blocks.map((b) => b.runs ? b.runs.map((r) => r.text).join("") : (b.items ?? []).map((i) => i.map((r) => r.text).join("")).join("|")).join("\n");
const tm = changeNoticeMail({ ...base, templateKey: null });
const txt = flat(tm as never);
ok(txt.includes("2026. 12. 23") && txt.includes("시행일까지 거부 의사를 밝히지 않으시면 바뀐 약관에 동의하신 것으로 봅니다") && txt.includes("help@x.co") && !txt.includes("수신 동의 철회"), "약관 항목: 시행일, 동의 간주, 거부 연락처, 철회 문장 없음");
const hrefs = JSON.stringify(tm.blocks);
ok(hrefs.includes("https://term.quiry.me/w/i1/v\"") && hrefs.includes("vs=u") && !hrefs.includes("/u/abc"), "약관 항목: 전문 링크, 비교 링크, 철회 링크 없음");
const pv = flat(changeNoticeMail({ ...base, templateKey: "privacy" }) as never);
ok(!pv.includes("동의하신 것으로 봅니다") && pv.includes("새로 동의하신 경우에만 적용됩니다") && pv.includes("help@x.co"), "개인정보 동의 항목: 간주 문구 없이 새 동의가 필요하다고 적는다");
const ad1 = changeNoticeMail({ ...base, templateKey: "marketing_email" }), ad0 = changeNoticeMail({ ...base });
ok(JSON.stringify(ad1) === JSON.stringify(ad0) && ad1.blocks.length === 1 && JSON.stringify(ad1).includes("수신 동의 철회"), "광고 수신 동의 항목은 기존과 같다(블록 하나, 철회 링크)");
const wm = changeNoticeMail({ ...base, templateKey: null, message: MSG });
ok(wm.blocks.length === tm.blocks.length + 2 && wm.blocks[3].type === "p" && wm.blocks[4].type === "ul" && JSON.stringify([...wm.blocks.slice(0, 3), ...wm.blocks.slice(5)]) === JSON.stringify(tm.blocks), "안내문: 문단과 목록이 시행일 요약 바로 아래에 들어간다");
const lg = (logo?: string) => renderMail({ subject: "s", preheader: "", blocks: tm.blocks, name: null, nameFallback: "x", sender: {}, brandName: "프루퍼", logo, unsubUrl: "https://u", replyNote: "", unsubLabel: "u", sentByLabel: null }).html;
ok(lg("https://quiry.me/api/favicon/x?s=96").includes('<img src="https://quiry.me/api/favicon/x?s=96"') && !lg().includes("<img"), "머리글 로고: 있으면 이름 앞에 그린다");
const ul = wm.blocks[4].type === "ul" ? wm.blocks[4].items : [];
ok(ul.length === 2 && ul[1].some((r) => r.href === "https://quiry.me/a" && r.text === "안내") && ul[1].some((r) => r.href === "https://quiry.me/b") && ul[1].some((r) => r.text.includes("<b>x</b>") && !r.href), "목록 항목, 마크다운 링크, 맨 주소 링크, HTML 은 글자 그대로");
ok(JSON.stringify(changeNoticeMail({ ...base, templateKey: null, message: "  \n " }).blocks) === JSON.stringify(tm.blocks), "안내문이 비면 기본 문구만");

// 비교 대상: 받는 사람이 마지막으로 동의한 판(요구 b57365ec). 같은 시행일의 앞 판은 쓰지 않는다
import { pickCompare, previewCompare } from "../src/lib/term-notify";
(async () => {
  const V = [
    { id: "t3", version: "20270131-2", effectiveOn: "2027-01-31" },
    { id: "t2", version: "20270131-1", effectiveOn: "2027-01-31" },
    { id: "t1", version: "20261209-1", effectiveOn: "2026-12-09" },
    { id: "t0", version: "20261101-1", effectiveOn: "2026-11-01" },
  ];
  const x = { textId: "t3", effectiveOn: "2027-01-31", versions: V, prevVersion: null };
  ok(pickCompare(x, "t1") === "20261209-1", "동의한 판이 시행일이 앞서면 그 판");
  ok(pickCompare(x, "t0") === "20261101-1", "동의한 판이 더 오래돼도 그 판");
  ok(pickCompare(x, "t2") === "20261209-1", "동의한 판이 같은 시행일이면 빼고 시행일이 앞선 최근 판");
  ok(pickCompare(x, "t3") === "20261209-1", "동의한 판이 새 판 자신이면 빼고 대체");
  ok(pickCompare(x, null) === "20261209-1", "동의한 판을 모르면 시행일이 앞선 최근 판(같은 시행일 20270131-1 이 아님)");
  ok(pickCompare({ ...x, versions: [V[0], V[1]] }, null) === null, "비교할 판이 없으면 null");
  ok(previewCompare(x, [{ text_id: "t0" }, { text_id: "t1" }, { text_id: "t1" }]) === "20261209-1", "미리보기는 다수 판");
  ok(previewCompare(x, [{ text_id: "t0" }, { text_id: "t1" }]) === "20261209-1", "동수면 더 최근 판");

  // 받는 사람마다 vs 가 다르다
  const io: QueueIo = { consenters: async () => [{ contact_id: "c1", email: "a@x.co", text_id: "t1" }, { contact_id: "c2", email: "b@x.co", text_id: "t0" }, { contact_id: "c3", email: "c@x.co", text_id: "t2" }],
    add: (async (_w: string, _a: unknown, input: unknown) => { got = input as typeof got; return { send_id: "s", created: true, added: 3 }; }) as never, record: (async () => ({})) as never };
  let got: { items: { email: string; blocks: unknown }[] } = { items: [] };
  const cf = (tid: string | null) => { const v = pickCompare(x, tid); return v ? compareUrl("w", "i1", "20270131-2", v) : null; };
  await queueChangeNotice("w1", { type: "system" }, { textId: "t3", itemId: "i1", itemName: "이용약관", site: "s", effectiveOn: "2027-01-31", compareFor: cf, fullUrl: "https://term.quiry.me/w/i1/20270131-2", templateKey: null, sendAt: new Date() }, io);
  const vs = got.items.map((i) => /vs=([^"&]+)/.exec(JSON.stringify(i.blocks))?.[1]);
  ok(vs.join() === "20261209-1,20261101-1,20261209-1", "메일마다 vs 가 다르고 같은 시행일 판을 가리키지 않는다: " + vs.join());
  const none = changeNoticeMail({ ...base, templateKey: null, compareUrl: undefined });
  ok(!JSON.stringify(none).includes("vs=") && !flat(none as never).includes("비교") && JSON.stringify(none).includes("새 약관 전문 보기"), "비교 링크 없으면 전문 링크만");
  const ad = changeNoticeMail({ ...base, compareUrl: undefined });
  ok(flat(ad as never).includes("바뀝니다. 바뀐 내용에 동의하지 않으시면 수신 동의 철회를 눌러 주세요.") && !flat(ad as never).includes("비교"), "광고 항목도 비교 링크 없이 자연스럽다");
})();
