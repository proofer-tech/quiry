import { hasFeature, type PlanRef } from "./plan-table";

// 문자 발송 게이트(서버 틀). 문자 발송 연동(통신사 API)은 이 저장소에 아직 없어 실제 발송은 SMS_SEND_ENABLED=1 이 될 때까지 꺼 둔다.
// 판정 순서: 플랜(Free 는 잠금) -> 플래그(꺼짐). 단문은 sms, 90바이트 초과는 lms, 알림톡은 alimtalk 기능을 본다.
// ponytail: 연동을 붙이는 티켓이 sendSmsAction 안에서 이 판정 뒤에 실제 호출을 더한다.
// reply: 문의 답변 알림 문자(chat 개별팩 기능 chat_reply_sms). 나머지는 발송 앱(send)의 문자다.
export type SmsKind = "sms" | "lms" | "alimtalk" | "reply";
export type SmsDenied = "plan" | "flag_off";
export const smsKindOf = (bytes: number): SmsKind => (bytes > 90 ? "lms" : "sms");
export function smsGate(ws: PlanRef, kind: SmsKind, env: Record<string, string | undefined> = process.env): SmsDenied | null {
  if (!hasFeature(ws, kind === "reply" ? "chat_reply_sms" : kind)) return "plan";
  return env.SMS_SEND_ENABLED === "1" ? null : "flag_off";
}
