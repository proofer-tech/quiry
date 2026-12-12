// 센드 발송 계층 시험: 메일과 문자가 모두 기록에 남고, 센드 연동과 무관하게 나가며, 어댑터에 사업자 직접 호출이 없다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-deliver.ts
import { execSync } from "node:child_process";
import { deliver, type Store } from "../src/lib/send-deliver";

const log: { id: string; channel: string; status: string; provider?: string; error?: string }[] = [];
const store: Store = {
  async open(d) { const id = String(log.length); log.push({ id, channel: d.channel, status: "sending" }); return id; },
  async mark(id, status, provider, error) { Object.assign(log[Number(id)], { status, provider, error }); },
};
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };

(async () => {
  const mail = { channel: "mail" as const, ws: "w", to: "a@x.co", subject: "s", html: "h", text: "t" };
  let r = await deliver(mail, store, { mail: async () => ({ id: "re_1" }) });
  ok(r.status === "sent" && log[0].status === "sent" && log[0].provider === "re_1", "메일이 기록에 남고 provider_id 가 붙는다");
  r = await deliver({ channel: "sms", ws: "w", to: "01012345678", text: "t" }, store, { mail: async () => ({ id: "x" }) });
  ok(r.status === "skipped" && log[1].channel === "sms" && log[1].error === "sms_not_configured", "문자도 기록에 남는다(사업자 연결 전 skipped)");
  r = await deliver({ channel: "sms", ws: "w", to: "010", text: "t" }, store, { mail: async () => ({ id: "x" }), sms: async () => ({ id: "sm_1" }) });
  ok(r.status === "sent" && log[2].provider === "sm_1", "문자 사업자가 있으면 sent");
  r = await deliver(mail, store, { mail: async () => { throw new Error("boom"); } });
  ok(r.status === "failed" && log[3].status === "failed" && log[3].error === "boom", "실패도 기록에 남는다");
  ok(!/send_is_on|send_enabled|sendEnabled/.test(execSync("cat src/lib/send-deliver.ts").toString().replace(/^\/\/.*$/gm, "")), "발송 계층은 센드 연동 값을 읽지 않는다(꺼도 나간다)");
  const hits = execSync("grep -rnE 'api\\.resend\\.com|solapi|aligo|coolsms|sendMail\\(' src/lib/notify/adapters/sms.ts src/lib/notify/adapters/email.ts || true").toString();
  ok(hits.split("\n").filter((l) => l && !l.includes("import")).every((l) => l.includes("sendMail(") && l.includes("email.ts")), "adapters 사업자 직접 호출 없음(멤버 알림 자체 메일만)");
})();
