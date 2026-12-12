import "server-only";
import { registerEvent } from "./index";
import { db, must } from "../db";
import { add, delIn, idsIn, removeAttachmentFolder, type Counts } from "../privacy";

// 고객이 지워졌다는 이벤트(contact.deleted)를 받아 그 고객의 대화, 메시지, 알림, 기기와 첨부 파일을 지운다.
// 같은 이벤트가 다시 와도 지울 것이 없어 결과가 같다(멱등).
export async function purgeContactConversations(wsId: string, cids: string[]): Promise<Counts> {
  const c: Counts = {};
  const convs = (await idsIn("conversations", "contact_id", cids)).map((r) => r.id);
  const notifs = (await idsIn("notifications", "conversation_id", convs)).map((r) => r.id);
  const devs = (await idsIn("devices", "contact_id", cids)).map((r) => r.id);
  const msgs = await idsIn("messages", "conversation_id", convs, "id,event_id");
  const events = [...new Set([...msgs.map((m) => m.event_id).filter(Boolean)])];
  // 첨부 파일: 대화마다 <ws>/<대화> 접두어 아래를 지운다. DB 행보다 먼저 지워 실패하면 행이 남아 다시 시도할 수 있다
  for (const cv of convs) add(c, "attachment_files", await removeAttachmentFolder(`${wsId}/${cv}`));
  add(c, "deliveries", await delIn("deliveries", "notification_id", notifs));
  add(c, "notifications", await delIn("notifications", "id", notifs));
  add(c, "verification_codes", await delIn("verification_codes", "device_id", devs));
  add(c, "messages", await delIn("messages", "conversation_id", convs));
  add(c, "events", await delIn("events", "id", events) + await delIn("events", "aggregate_id", convs));
  add(c, "conversations", await delIn("conversations", "id", convs));
  add(c, "devices", await delIn("devices", "id", devs));
  return c;
}

registerEvent({
  name: "conversation-purge", on: ["contact.deleted"],
  handle: async (e) => {
    const counts = await purgeContactConversations(e.workspace_id, (e.payload.contact_ids as string[]) ?? []);
    const out = (e as { counts?: Counts }).counts; // ponytail: 부른 쪽(lead)이 삭제 기록용 개수를 받는 통로. 큐로 오면 없다
    if (out) for (const [k, v] of Object.entries(counts)) add(out, k, v);
  },
});
