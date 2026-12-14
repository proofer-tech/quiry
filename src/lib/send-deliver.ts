import "server-only";
import { rpc } from "./db";
import { sendMail } from "./mail";

// 센드 발송 계층. 알림 어댑터(email, sms)는 사업자를 직접 부르지 않고 이 함수를 부른다.
// 발송 기록(send_deliveries)을 먼저 남기고 사업자에 넘긴 뒤 결과를 기록에 붙인다. 반송, 열람, 클릭은 웹훅이 provider_id 로 같은 기록에 붙인다.
// 센드 연동(send_is_on)과 무관하게 항상 동작한다: 연동을 끄면 화면만 숨는다.
// 보내는 주소, 반송, 발신번호는 호출한 쪽이 넘기는 quiry 기본값을 쓴다(워크스페이스 센드 설정을 읽지 않는다).
export type Delivery =
  | { channel: "mail"; ws: string; to: string; subject: string; html: string; text: string; from?: string; replyTo?: string; locale?: Parameters<typeof sendMail>[0]["locale"]; notificationId?: string; source?: string }
  | { channel: "sms"; ws: string; to: string; text: string; notificationId?: string };
export type Result = { status: "sent" | "skipped" | "failed"; error?: string };

// ponytail: 문자 사업자는 아직 없다. 연결되면 smsDriver 하나만 채운다(없으면 기록만 남기고 skipped)
export type Store = {
  open(d: Delivery): Promise<string>;
  mark(id: string, status: Result["status"], providerId?: string, error?: string): Promise<void>;
};
export type Drivers = { mail: (d: Extract<Delivery, { channel: "mail" }>) => Promise<{ id: string }>; sms?: (d: Extract<Delivery, { channel: "sms" }>) => Promise<{ id: string }> };

export const dbStore: Store = {
  open: (d) => rpc<string>("cmd_send_delivery_open", { p_ws: d.ws, p_channel: d.channel, p_to: d.to, p_subject: d.channel === "mail" ? d.subject : "", p_source: d.channel === "mail" ? d.source ?? "notify" : "notify", p_notification: d.notificationId ?? null }),
  mark: async (id, status, providerId, error) => { await rpc("cmd_send_delivery_mark", { p_id: id, p_status: status, p_provider: providerId ?? null, p_error: error ?? null }); },
};
export const defaultDrivers: Drivers = {
  mail: (d) => sendMail({ to: d.to, subject: d.subject, html: d.html, text: d.text, from: d.from, replyTo: d.replyTo, locale: d.locale, workspaceId: d.ws }),
};

export async function deliver(d: Delivery, store: Store = dbStore, drivers: Drivers = defaultDrivers): Promise<Result> {
  const id = await store.open(d); // 기록 실패는 발송을 막지 않는 쪽이 아니라 던진다: 기록 없는 발송은 없다
  try {
    const drv = d.channel === "mail" ? drivers.mail : drivers.sms;
    if (!drv) { await store.mark(id, "skipped", undefined, "sms_not_configured"); return { status: "skipped", error: "sms_not_configured" }; }
    const r = await (drv as (x: Delivery) => Promise<{ id: string }>)(d);
    await store.mark(id, "sent", r.id);
    return { status: "sent" };
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    await store.mark(id, "failed", undefined, error).catch(() => null);
    return { status: "failed", error };
  }
}
