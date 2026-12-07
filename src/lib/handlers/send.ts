import "server-only";
import { registerEvent, registerJob } from "./index";
import { dispatchSend } from "../send-data";
import { onSendWebhookEvent, SEND_WEBHOOK_EVENTS } from "../notify/send";

// quiry 센드: 예약 시각이 되면(또는 지금 보내기) 받는 사람에게 메일을 보낸다. 같은 작업이 두 번 와도 한 사람에게 두 번 나가지 않는다(cmd_send_claim)
registerJob({ kind: "send.dispatch", handle: async (job) => { await dispatchSend(String(job.send_id ?? "")); } });
// 발송 결과와 발송 받기 변경은 웹훅으로 공개한다(설정 > 알림 > 웹훅의 센드 이벤트를 켠 곳에만)
registerEvent({ name: "send-webhook", on: SEND_WEBHOOK_EVENTS, handle: async (e) => { await onSendWebhookEvent(e); } });
