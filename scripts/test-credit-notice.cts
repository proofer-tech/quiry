// 크레딧과 약관 고지 메일 4종: 플래그가 꺼져 있으면 발송 호출 0 번, 켜면 4종이 렌더되어 나간다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-credit-notice.cts   (미리보기: PREVIEW_DIR=/tmp/x 를 붙이면 html 을 쓴다)
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({}), must: (r: any) => r.data, rpc: async () => null };
process.env.NEXT_PUBLIC_SITE_URL ??= "https://quiry.me";
(async () => {
  const { sendCreditNotice, renderCreditNotice } = require("../src/lib/credit-notice");
  const all = [
    { kind: "credit_80" }, { kind: "credit_100" },
    { kind: "batch_ahead", count: 1200, credits: 12000, balance: 8000, on: "2026-12-28" },
    { kind: "batch_ahead", count: 300, credits: 3000, balance: 10000, on: "2026-12-28" },
    { kind: "terms_30d", effectiveOn: "2027-01-25", summary: "Free 플랜에 월 크레딧 한도가 생겨요.", termsUrl: "https://quiry.me/terms" },
  ];
  let calls = 0; const sent: any[] = [];
  const send = async (m: any) => { calls++; sent.push(m); return { id: "x" }; };
  delete process.env.CREDIT_NOTICE_MAIL_ENABLED;
  for (const notice of all) ok(await sendCreditNotice({ to: "a@b.co", ws: "웍스", notice }, send) === false, `꺼짐: ${notice.kind} 발송 안 함`);
  process.env.CREDIT_NOTICE_MAIL_ENABLED = "0";
  await sendCreditNotice({ to: "a@b.co", ws: "웍스", notice: all[0] as any }, send);
  ok(calls === 0, "꺼진 상태(미설정, 0)에서 실제 발송 호출 0 번");
  process.env.CREDIT_NOTICE_MAIL_ENABLED = "1";
  for (const notice of all) await sendCreditNotice({ to: "a@b.co", ws: "웍스", notice: notice as any }, send);
  ok(calls === all.length && sent.every((m) => m.html.includes("<h1") && m.subject && m.text), "켜면 5건 렌더되어 나간다");
  ok(sent[2].text.includes("모자라") && !sent[3].text.includes("모자라"), "잔액 초과일 때만 충전 문구");
  ok(!sent.some((m) => /잠가요/.test(m.html)), "잠가요 금지");
  ok(sent[2].subject.includes("12월 28일") && sent[2].text.includes("12,000") && sent[4].subject.includes("2027년 1월 25일"), "한국어 날짜와 숫자 형식");
  const en = all.map((n: any) => renderCreditNotice("Acme", n.summary ? { ...n, summary: "Free plans get a monthly credit limit." } : n, "en"));
  ok(en.every((m) => !/[가-힣]/.test(m.subject + m.html + m.text) && m.html.includes('lang="en"')), "en 소유자: 제목, 본문, 버튼, 꼬리말이 영어");
  ok(en[2].text.includes("1,200 emails") && en[2].subject.includes("December 28") && en[4].subject.includes("January 25, 2027"), "영어 날짜와 숫자 형식");
  ok(renderCreditNotice("Acme", { ...(all[2] as any), count: 1 }, "en").text.includes("1 email will"), "영어 단수");
  calls = 0; sent.length = 0;
  await sendCreditNotice({ to: "a@b.co", ws: "Acme", locale: "en", notice: all[0] as any }, send);
  ok(sent[0].subject.startsWith("Acme: You've used 80%"), "sendCreditNotice 가 locale 을 넘긴다");
  const dir = process.env.PREVIEW_DIR;
  if (dir) { const fs = require("fs"); fs.mkdirSync(dir, { recursive: true }); all.forEach((n, i) => fs.writeFileSync(`${dir}/${i}-${n.kind}.html`, renderCreditNotice("웍스", n).html)); }
})();
