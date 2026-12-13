// 계정 메일(초대, 로그인 링크, 이메일 변경 확인)이 quiry.me 템플릿인지, 문의 메일 3종 출력이 그대로인지 확인한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-account-mail.ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.PUBLIC_BASE_URL = "https://quiry.me"; process.env.RESEND_API_KEY = "x"; process.env.SUPABASE_SECRET_KEY = "k";
const { inviteMail } = await import("../src/lib/member-invite");
const { accountOrigin } = await import("../src/lib/base-url");
const { emailAdapter } = await import("../src/lib/notify/adapters/email");

// 1) 초대: 보드 문구와 quiry.me 링크
for (const [L, title, pre] of [["ko", "프루퍼 주식회사 워크스페이스에 초대받았어요", "quiry에서 함께 일해 주세요. 초대는 14일 뒤 만료돼요."], ["en", "", ""]] as const) {
  const m = inviteMail({ locale: L, inviter: "이지원", workspace: "프루퍼 주식회사", groups: "상담", exp: "12월 13일", link: "https://quiry.me/login?next=%2Fconsole%2Fa", logo: null, hide: false });
  assert.ok(m.html.includes("https://quiry.me/login?next="), "초대 링크 quiry.me");
  assert.ok(!m.html.includes("chat.quiry.me") && !m.text.includes("chat.quiry.me"));
  if (L === "ko") {
    assert.equal(m.subject, "이지원 님이 프루퍼 주식회사에 초대했어요");
    assert.ok(m.html.includes(title) && m.html.includes(pre), "보드 문구");
    assert.ok(!m.html.includes("문의 콘솔에 초대받았어요"));
  }
}

// 2) 로그인 링크와 이메일 변경 템플릿: 보드 문구, 로고와 링크는 quiry.me, chat 없음
const tpl = (n: string) => readFileSync(new URL(`../supabase/templates/${n}.html`, import.meta.url), "utf8");
for (const n of ["magic_link", "confirmation", "email_change"]) {
  const h = tpl(n);
  assert.ok(h.includes("{{ .ConfirmationURL }}") && !h.includes("chat.quiry.me") && h.includes("https://quiry.me/brand/"), n);
}
assert.ok(tpl("magic_link").includes("quiry 콘솔에 로그인하세요") && tpl("magic_link").includes("15분 동안 쓸 수 있어요"));
assert.ok(tpl("email_change").includes("새 이메일 주소를 확인해 주세요") && tpl("email_change").includes("새 주소 확인"));

// 3) 인증 경로: chat 에서 눌러도 quiry.me 로 돌아온다
assert.equal(accountOrigin("https://chat.quiry.me"), "https://quiry.me");
assert.equal(accountOrigin("http://chat.localhost:3000"), "https://quiry.me");
assert.equal(accountOrigin("https://quiry.me"), "https://quiry.me");
assert.equal(accountOrigin("https://form.quiry.me"), "https://form.quiry.me");

// 4) 문의 메일 3종 출력 고정(해시). 바뀌면 의도한 변경인지 확인하고 값을 갱신한다
let out = "";
globalThis.fetch = (async (_u: string, init: { body: string }) => { const b = JSON.parse(init.body); out += b.subject + b.text + b.html; return new Response(JSON.stringify({ id: "x" }), { status: 200 }); }) as typeof fetch;
const at = "2026-12-13T05:14:00.000Z";
const mail = { logo: null, site: "proofer.tech", favicon: null, startPath: "/consulting", firstQuestion: "q", assignee: null, contactId: "c1", contactEmail: "s@example.com", contactVerified: true };
const base = { id: "1", workspace_id: "w", conversation_id: "c", recipient_account_id: null, recipient_contact_id: null };
const T = { email: "a@b.c" };
await emailAdapter.send({ ...base, type: "message.from_operator", audience: "contact", payload: { locale: "ko", workspace_name: "프루퍼", title: "", lines: ["a"], url: "https://quiry.me/x", mail, replies: [{ name: "이지원", at, ai: false, body: "확인했어요" }] } }, T, {});
await emailAdapter.send({ ...base, type: "conversation.opened", audience: "operator", payload: { locale: "ko", workspace_name: "프루퍼", title: "", lines: ["안녕하세요"], url: "https://quiry.me/x", contact_label: "김서연", is_new: true, mail, times: [at], settings_url: "https://quiry.me/s" } }, T, {});
const sum = createHash("sha256").update(out).digest("hex").slice(0, 16);
assert.ok(out.length > 2000, "문의 메일이 렌더되지 않았다");
assert.equal(sum, "86406884876e6e49", `문의 메일 출력이 바뀜: ${sum}`);
console.log("test-account-mail ok");
