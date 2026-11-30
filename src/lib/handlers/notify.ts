import "server-only";
import { registerEvent, registerJob } from "./index";
import { onOperatorEvent, runOperatorJob } from "../notify/operator";
import { runContactLimitJob } from "../plan";
import { onContactEvent, runContactJob } from "../notify/contact";

// 알림 소비자: 이벤트가 오면 대화별 예약만 하고, 실제 발송은 지연 잡에서 다시 조건을 보고 한다
registerEvent({ name: "operator-notify", on: ["conversation.opened", "message.created"], handle: async (e) => { await onOperatorEvent(e); } });
registerEvent({ name: "contact-notify", on: ["message.created"], handle: async (e) => { await onContactEvent(e); } });
registerJob({ kind: "operator_notify", handle: async (j) => { await runOperatorJob(j); } });
registerJob({ kind: "contact_notify", handle: async (j) => { await runContactJob(j); } });
registerJob({ kind: "contact_limit", handle: async (j) => { await runContactLimitJob(j); } });
