// 메일 4종 렌더 시험. 실행: npx -y tsx --conditions=react-server [--env-file=.env.local] scripts/render-mail.ts <출력폴더> [send]
// send 를 주면 시험 메일을 hsol@proofer.tech 로만 보낸다. 아니면 HTML 만 저장한다.
import { writeFileSync } from "node:fs";
import { emailAdapter } from "../src/lib/notify/adapters/email";

const out = process.argv[2] ?? "/tmp/mailr", send = process.argv[3] === "send";
const TO = "hsol@proofer.tech";
const real = globalThis.fetch;
let n = 0;
globalThis.fetch = (async (u: string, init: { body: string }) => {
  const b = JSON.parse(init.body);
  writeFileSync(`${out}/${n++}.html`, b.html); writeFileSync(`${out}/${n - 1}.txt`, `${b.subject}\n\n${b.text}`);
  if (send && b.to[0] === TO) return real(u, init as RequestInit);
  return new Response(JSON.stringify({ id: "x" }), { status: 200 });
}) as typeof fetch;
process.env.RESEND_API_KEY ??= "x"; process.env.SUPABASE_SECRET_KEY ??= "k";

const mail = { logo: null, site: "proofer.tech", favicon: null, startPath: "/consulting", firstQuestion: "다음 달 조직 진단을 받고 싶어요", assignee: null, contactId: "c1", contactEmail: "seoyeon@example.com", contactVerified: true };
const base = { id: "1", workspace_id: "w", conversation_id: "c", recipient_account_id: null, recipient_contact_id: null };
const now = new Date().toISOString();
await emailAdapter.send({ ...base, type: "message.from_operator", audience: "contact", payload: { workspace_name: "프루퍼", title: "", lines: ["a"], url: "https://quiry.vercel.app/x", mail,
  replies: [1, 2, 3, 4].map((i) => ({ name: "이지원", at: now, body: `자료 확인했습니다 ${i}. 내일 오전까지 일정안을 정리해서 보내 드릴게요.` })) } }, { email: TO }, {});
await emailAdapter.send({ ...base, type: "conversation.opened", audience: "operator", payload: { workspace_name: "프루퍼 주식회사", title: "", lines: ["안녕하세요. 다음 달 조직 진단을 받고 싶은데 12월 둘째 주에 시작할 수 있을까요?"], url: "https://quiry.vercel.app/x", contact_label: "김서연", is_new: true, mail, times: [now], settings_url: "https://quiry.vercel.app/console/x/settings/notifications" } }, { email: TO }, {});
await emailAdapter.send({ ...base, type: "message.from_contact", audience: "operator", payload: { workspace_name: "프루퍼 주식회사", title: "", lines: ["추가로 여쭙니다"], url: "https://quiry.vercel.app/x", contact_label: "김서연", is_new: false, mail, times: [now] } }, { email: TO }, {});
