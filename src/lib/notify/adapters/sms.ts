import "server-only";
import { z } from "zod";
import { t, type Locale } from "../../i18n";
import type { Adapter } from "../types";

// 문자 어댑터 자리. 사업자(발신번호 등록)가 정해지면 send 만 채운다.
export const smsAdapter: Adapter = {
  kind: "sms",
  label: t("ko", "notify.adapter.sms"),
  configSchema: z.object({ provider: z.string().optional() }).passthrough(),
  targetSchema: z.object({ phone: z.string() }).passthrough(),
  async send() {
    return { status: "skipped", error: "sms_not_configured" };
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

// link 는 짧은 주소. ponytail: /c/<id> 경로가 아직 없어 호출하는 쪽이 만든 주소를 받기만 한다.
export function smsReplyText(ws: string, link: string, locale: Locale = "ko"): string {
  return fit(ws, (n) => t(locale, "sms.customerReply.body", { workspace: n, url: link }));
}

export function smsCodeText(ws: string, code: string, locale: Locale = "ko"): string {
  return fit(ws, (n) => t(locale, "sms.verifyCode.body", { workspace: n, code }));
}
