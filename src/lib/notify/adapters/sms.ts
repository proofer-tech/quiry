import "server-only";
import { z } from "zod";
import { t, type Locale } from "../../i18n";
import type { Adapter } from "../types";
import { deliver } from "../../send-deliver";

// 문자 어댑터 자리. 사업자(발신번호 등록)가 정해지면 send 만 채운다.
export const smsAdapter: Adapter = {
  kind: "sms",
  label: t("ko", "notify.adapter.sms"),
  configSchema: z.object({ provider: z.string().optional() }).passthrough(),
  targetSchema: z.object({ phone: z.string() }).passthrough(),
  async send(n, target) {
    const to = String(target.phone ?? "");
    if (!to) return { status: "skipped", error: "no_phone" };
    return deliver({ channel: "sms", ws: n.workspace_id, to, text: n.payload.lines.join("\n"), notificationId: n.id });
  },
};

// 단문 90바이트(EUC-KR: 한글 2, 나머지 1). 넘으면 워크스페이스 이름을 앞 10자로 줄인다.
export function smsBytes(s: string): number {
  let n = 0;
  for (const ch of s) n += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  return n;
}

function fit(ws: string, build: (name: string) => string): string {
  const full = build(ws);
  return smsBytes(full) <= 90 ? full : build([...ws].slice(0, 10).join(""));
}

// 대화 열기 주소(quiry.me/c/..., 호출하는 쪽이 만든다)와 알림 끄기 주소(quiry.me/n/<코드>, notify/off.ts 의 offUrl) 두 개를 단문 안에 넣는다.
// 둘 다 quiry 기본 기능의 주소라 quiry 링크 기능을 꺼도 쓴다. 문자 발송은 센드 발송 계층(send-deliver.ts)을 거치고, 사업자 연결 전이라 기록만 남기고 skipped 다.
export function smsReplyText(ws: string, link: string, offLink: string, locale: Locale = "ko"): string {
  return fit(ws, (n) => t(locale, "sms.customerReply.body", { workspace: n, url: link, off: offLink }));
}

export function smsCodeText(ws: string, code: string, locale: Locale = "ko"): string {
  return fit(ws, (n) => t(locale, "sms.verifyCode.body", { workspace: n, code }));
}
