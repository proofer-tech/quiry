import "server-only";
import { registerEvent } from "./index";
import { forgetLink } from "../link-data";
import { onLinkWebhookEvent, LINK_WEBHOOK_EVENTS } from "../notify/link";

// quiry link: 링크를 고치거나 지우면 quiry.me 쪽 읽기 캐시(고객 활동 카드, 설문 공유 짧은 링크)를 지운다
registerEvent({ name: "link-cache", on: ["link.updated", "link.deleted"], handle: async (e) => { forgetLink(String(e.payload.link_id ?? e.aggregate_id)); } });
// 고객 연결(contact.attributed)은 웹훅으로 공개한다. link.clicked 는 내부용이라 보내지 않는다
registerEvent({ name: "link-webhook", on: LINK_WEBHOOK_EVENTS, handle: async (e) => { await onLinkWebhookEvent(e); } });
