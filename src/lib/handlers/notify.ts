import "server-only";
import { registerEvent, registerJob } from "./index";
import { FORM_EVENT_TYPES, onFormEvent, onOperatorEvent, runOperatorJob } from "../notify/operator";
import { runContactLimitJob } from "../plan";
import { onContactUpdatedWebhook } from "../notify/contact-updated";
import { onContactEvent, runContactJob } from "../notify/contact";

// 알림 소비자: 이벤트가 오면 대화별 예약만 하고, 실제 발송은 지연 잡에서 다시 조건을 보고 한다
registerEvent({ name: "operator-notify", on: ["conversation.opened", "message.created"], handle: async (e) => { await onOperatorEvent(e); } });
registerEvent({ name: "form-webhook", on: FORM_EVENT_TYPES, handle: async (e) => { await onFormEvent(e); } });
registerEvent({ name: "contact-notify", on: ["message.created"], handle: async (e) => { await onContactEvent(e); } });
registerEvent({ name: "contact-updated-webhook", on: ["contact.updated"], handle: async (e) => { await onContactUpdatedWebhook(e); } });
registerJob({ kind: "operator_notify", handle: async (j) => { await runOperatorJob(j); } });
registerJob({ kind: "contact_notify", handle: async (j) => { await runContactJob(j); } });
// 한도 도달 알림: workspace.contact_limit_reached 이벤트에서 보낸다. 같은 이벤트가 두 번 와도 mailed_at 선점으로 한 번만 보낸다.
registerEvent({ name: "contact-limit-notify", on: ["workspace.contact_limit_reached"], handle: async (e) => { await runContactLimitJob({ workspace_id: e.workspace_id }); } });
// 이전 배포가 jobs 큐에 넣은 잡이 남아 있을 수 있어 소비자를 유지한다.
registerJob({ kind: "contact_limit", handle: async (j) => { await runContactLimitJob(j); } });
