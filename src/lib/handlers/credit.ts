import "server-only";
import { registerEvent } from "./index";
import { db, must } from "../db";
import { sendCreditNotice, noticeMailOn } from "../credit-notice";
import { accountLocale } from "../locale";

// 크레딧 80%, 100% 도달(workspace.credit_threshold, DB 의 credit_threshold_check 가 달마다 한 번씩 남긴다).
// 콘솔 알림은 이 이벤트가 곧 데이터라 항상 켜져 있고, 소유자 메일은 CREDIT_NOTICE_MAIL_ENABLED=1 일 때만 나간다(기본은 꺼 둔다. 고객 고지 전).
// 같은 이벤트가 두 번 와도 이 소비자는 메일 한 통 이상 만들지 않게 이벤트 id 로 거른다(events.mailed_ids 가 없어 프로세스 메모리 ponytail: 재시작 뒤 한 번 더 갈 수 있다).
const seen = new Set<number>();

registerEvent({
  name: "credit-threshold-mail", on: ["workspace.credit_threshold"],
  handle: async (e) => {
    if (!noticeMailOn() || seen.has(e.id)) return;
    seen.add(e.id);
    const p = e.payload as { level?: number };
    const ws = must(await db().from("workspaces").select("name,owner_account_id").eq("id", e.workspace_id).maybeSingle()) as { name: string; owner_account_id: string | null } | null;
    if (!ws?.owner_account_id) return;
    const owner = must(await db().from("accounts").select("email,locale").eq("id", ws.owner_account_id).maybeSingle()) as { email: string | null; locale: string | null } | null;
    if (!owner?.email) return;
    await sendCreditNotice({ to: owner.email, ws: ws.name, locale: accountLocale(owner.locale), workspaceId: e.workspace_id, notice: { kind: p.level === 100 ? "credit_100" : "credit_80" } });
  },
});
