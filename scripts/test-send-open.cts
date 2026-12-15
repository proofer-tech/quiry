// 열림 그림 시험(db 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-open.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const calls: any[] = [];
const ROWS: Record<string, { provider_id: string | null }> = { abcdefghijklmnopqrst: { provider_id: "ses-1" }, queuedqueuedqueued00: { provider_id: null } };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = {
  db: () => ({ from: (t: string) => ({ select: () => ({ eq: (_c: string, v: string) => ({ maybeSingle: async () => ({ data: t === "send_recipients" ? ROWS[v] ?? null : null, error: null }) }) }) }) }),
  must: (r: any) => r.data,
  rpc: async (n: string, a: unknown) => { calls.push({ n, a }); },
};
(async () => {
  const { renderMail } = require("../src/lib/send-blocks");
  const base = { subject: "s", preheader: "", blocks: [{ type: "text", text: "hi" }], name: null, nameFallback: "고객", sender: {}, brandName: "b", unsubUrl: "https://send.q/u/x", replyNote: "r", unsubLabel: "u", sentByLabel: null };
  const withPx = renderMail({ ...base, pixel: "https://send.q/api/send/open/abcdefghijklmnopqrst" });
  ok(withPx.html.includes('<img src="https://send.q/api/send/open/abcdefghijklmnopqrst" width="1" height="1"') && withPx.html.indexOf("open/abc") < withPx.html.indexOf("</body>"), "실제 발송 본문 끝에 열림 그림이 들어간다");
  ok(!renderMail(base).html.includes("/api/send/open/") && !withPx.text.includes("/api/send/open/"), "미리보기 본문과 텍스트 본문에는 없다");
  const r = require("../src/app/api/send/open/[token]/route");
  const get = (tok: string) => r.GET(new Request(`http://x/api/send/open/${tok}`), { params: Promise.resolve({ token: tok }) });
  const res = await get("abcdefghijklmnopqrst");
  const body = Buffer.from(await res.arrayBuffer());
  ok(res.status === 200 && res.headers.get("content-type") === "image/gif" && body.subarray(0, 6).toString() === "GIF89a" && /no-store/.test(res.headers.get("cache-control")), "투명 GIF 를 캐시 없이 돌려준다");
  ok(calls.length === 1 && calls[0].n === "cmd_send_track" && calls[0].a.p_provider === "ses-1" && calls[0].a.p_kind === "opened", "받는 사람의 provider id 로 opened 를 기록한다");
  calls.length = 0;
  for (const t of ["../../etc", "short", "nosuchtokennosuchtok", "queuedqueuedqueued00"]) ok((await get(t)).status === 200, `이상한 토큰(${t})에도 같은 그림`);
  ok(calls.length === 0, "형식이 틀리거나, 없거나, 아직 안 보낸 받는 사람은 기록하지 않는다");
})();
