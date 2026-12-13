// Supabase Auth 이메일 hook 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-auth-email-hook.cts
import { createHmac } from "node:crypto";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
const sent: Record<string, any>[] = [];
const mailPath = require.resolve("../src/lib/mail"); const real = require("../src/lib/mail");
let fail = false;
require.cache[mailPath]!.exports = { ...real, sendMail: async (m: any) => { if (fail) throw new Error("ses down"); sent.push(m); return { id: "x" }; } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proj.supabase.co";
const key = Buffer.from("secret-key-bytes-1234567890abcd"); process.env.SEND_EMAIL_HOOK_SECRET = "v1,whsec_" + key.toString("base64");
const sign = (body: string, ts = Math.floor(Date.now() / 1000), id = "msg_1") => ({
  "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": "v1," + createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64"),
});
const post = (route: any, body: string, headers: Record<string, string>) => route.POST(new Request("http://x/api/auth/email-hook", { method: "POST", body, headers }));
(async () => {
  const route = require("../src/app/api/auth/email-hook/route");
  const magic = JSON.stringify({ user: { email: "a@b.co" }, email_data: { token: "123456", token_hash: "HASH", redirect_to: "https://quiry.me/auth/callback?next=/x", email_action_type: "magiclink", site_url: "https://quiry.me" } });
  ok((await post(route, magic, {})).status === 401, "헤더가 없으면 401");
  ok((await post(route, magic, { ...sign(magic), "webhook-signature": "v1,AAAA" })).status === 401, "서명이 틀리면 401");
  ok((await post(route, magic, sign(magic, Math.floor(Date.now() / 1000) - 400))).status === 401, "5분 지난 요청은 401");
  ok(sent.length === 0, "거절된 요청은 메일을 보내지 않는다");
  const r = await post(route, magic, sign(magic));
  ok(r.status === 200 && JSON.stringify(await r.json()) === "{}", "정상 요청은 200 {}");
  const m = sent[0];
  ok(sent.length === 1 && m.to === "a@b.co" && m.subject === "quiry 로그인 링크", "magiclink: 받는 사람과 제목");
  const link = `https://proj.supabase.co/auth/v1/verify?token=HASH&type=magiclink&redirect_to=${encodeURIComponent("https://quiry.me/auth/callback?next=/x")}`;
  ok(m.html.includes(link.replace(/&/g, "&amp;")) && m.text.includes(link), "verify 링크(redirect_to 인코딩)");
  sent.length = 0;
  const ch = JSON.stringify({ user: { email: "old@b.co", new_email: "new@b.co", user_metadata: { locale: "en" } }, email_data: { token: "1", token_hash: "H_NEW_ADDR", token_new: "2", token_hash_new: "H_CUR_ADDR", redirect_to: "https://quiry.me/x", email_action_type: "email_change" } });
  await post(route, ch, sign(ch));
  ok(sent.length === 2, "email_change 두 주소: 메일 2통");
  const cur = sent.find((s) => s.to === "old@b.co")!, nw = sent.find((s) => s.to === "new@b.co")!;
  ok(cur.text.includes("token=H_CUR_ADDR") && nw.text.includes("token=H_NEW_ADDR") && cur.text.includes("type=email_change"), "현재 주소는 token_hash_new, 새 주소는 token_hash");
  ok(/confirm your new/i.test(cur.subject), "사용자 locale en 을 따른다");
  sent.length = 0;
  const one = JSON.stringify({ user: { email: "old@b.co", new_email: "new@b.co" }, email_data: { token_hash: "ONLY", redirect_to: "https://quiry.me/x", email_action_type: "email_change" } });
  await post(route, one, sign(one));
  ok(sent.length === 1 && sent[0].to === "new@b.co" && sent[0].text.includes("token=ONLY"), "email_change 한쪽만: 새 주소로 1통");
  sent.length = 0;
  const unk = JSON.stringify({ user: { email: "a@b.co" }, email_data: { email_action_type: "weird" } });
  const u = await post(route, unk, sign(unk));
  ok(u.status === 200 && sent.length === 0, "쓰지 않는 종류는 200, 발송 없음");
  fail = true;
  const f = await post(route, magic, sign(magic));
  ok(f.status === 502 && (await f.json()).error.http_code === 502, "SES 실패는 5xx 와 error 본문");
})();
