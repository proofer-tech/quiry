import "server-only";
import { registerEvent } from "./index";
import { db, must } from "../db";
import { sendMail } from "../mail";
import { baseUrl } from "../base-url";

// 크레딧 80%, 100% 도달(workspace.credit_threshold, DB 의 credit_threshold_check 가 달마다 한 번씩 남긴다).
// 콘솔 알림은 이 이벤트가 곧 데이터라 항상 켜져 있고, 소유자 메일은 CREDIT_NOTICE_MAIL=1 일 때만 나간다(기본은 꺼 둔다. 고객 고지 전).
// 같은 이벤트가 두 번 와도 이 소비자는 메일 한 통 이상 만들지 않게 이벤트 id 로 거른다(events.mailed_ids 가 없어 프로세스 메모리 ponytail: 재시작 뒤 한 번 더 갈 수 있다).
const seen = new Set<number>();
const MAIL_ON = () => process.env.CREDIT_NOTICE_MAIL === "1";

registerEvent({
  name: "credit-threshold-mail", on: ["workspace.credit_threshold"],
  handle: async (e) => {
    if (!MAIL_ON() || seen.has(e.id)) return;
    seen.add(e.id);
    const p = e.payload as { level?: number };
    const ws = must(await db().from("workspaces").select("name,owner_account_id").eq("id", e.workspace_id).maybeSingle()) as { name: string; owner_account_id: string | null } | null;
    if (!ws?.owner_account_id) return;
    const owner = must(await db().from("accounts").select("email").eq("id", ws.owner_account_id).maybeSingle()) as { email: string | null } | null;
    if (!owner?.email) return;
    const full = p.level === 100;
    const title = full ? "이번 달 크레딧을 다 썼어요" : "이번 달 크레딧을 80% 썼어요";
    const body = full
      ? "그 뒤로 온 새 문의, 설문 응답, 동의 기록은 빠짐없이 받아 두지만 크레딧이 채워질 때까지 잠겨요. 충전하거나 다음 달 1일 0시에 크레딧이 다시 채워지면 바로 열려요."
      : "남은 크레딧이 20% 아래예요. 모자라기 전에 충전하거나 플랜을 확인해 주세요.";
    await sendMail({ to: owner.email, subject: `${ws.name}: ${title}`, text: `${title}\n\n${body}\n\n${baseUrl()}`, html: `<p><b>${title}</b></p><p>${body}</p>`, workspaceId: e.workspace_id });
  },
});
