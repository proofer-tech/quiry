import "server-only";
import { registerEvent, registerJob } from "./index";
import { dispatchSend, enqueueDispatch } from "../send-data";
import { db, must } from "../db";
import { onSendWebhookEvent, SEND_WEBHOOK_EVENTS } from "../notify/send";

// quiry 센드: 예약 시각이 되면(또는 지금 보내기) 받는 사람에게 메일을 보낸다. 같은 작업이 두 번 와도 한 사람에게 두 번 나가지 않는다(cmd_send_claim)
registerJob({ kind: "send.dispatch", handle: async (job) => { await dispatchSend(String(job.send_id ?? "")); } });
// 발송 결과와 발송 받기 변경은 웹훅으로 공개한다(설정 > 알림 > 웹훅의 센드 이벤트를 켠 곳에만)
registerEvent({ name: "send-webhook", on: SEND_WEBHOOK_EVENTS, handle: async (e) => { await onSendWebhookEvent(e); } });
// 연락처 1,000명 초과나 크레딧 부족으로 멈춘 예약 센드는 잠금이 풀리면(workspace.contact_unlocked, workspace.credits_unlocked) 다시 큐에 넣는다. 예약 시각이 지난 것은 바로 시작한다
registerEvent({
  name: "send-resume", on: ["workspace.contact_unlocked", "workspace.credits_unlocked"],
  handle: async (e) => {
    const rows = must(await db().from("sends").select("id").eq("workspace_id", e.workspace_id).in("status", ["scheduled", "sending"]).is("deleted_at", null).lte("scheduled_at", new Date().toISOString())) as { id: string }[];
    for (const r of rows) await enqueueDispatch(r.id, 0);
  },
});
