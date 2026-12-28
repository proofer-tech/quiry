import { t, type Locale } from "@/lib/i18n";
import type { ConsoleCtx } from "@/lib/console-auth";
import type { NoticeOf, SendRow } from "@/lib/send-data";
import { labels } from "./labels";

// 예약 취소 단추를 보일지와 확인 문구. 목록의 묶음 줄과 결과 화면이 같이 쓴다. 서버(cancelSendAction)가 다시 확인한다.
// 약관 고지는 거는 권한(term.write)도 있어야 하고, 재확인과 처리 결과 통지는 손으로 취소하지 않는다
export const cancelable = (ctx: ConsoleCtx, s: Pick<SendRow, "group_kind">) =>
  !ctx.workspace.locked_at && ctx.can("send.deliver") && (!s.group_kind || (s.group_kind === "change" && ctx.can("term.write")));

export function cancelT(L: Locale, s: Pick<SendRow, "group_kind" | "recipient_count">, n?: NoticeOf): Record<string, string> {
  const T = labels(L, "send.report", ["cancel", "cancelTitle", "cancelBody", "cancelYes", "cancelNo", "cancelFail"]);
  return s.group_kind === "change" && n ? { ...T, cancelBody: t(L, "send.group.cancelBody", { item: n.item, version: n.version, n: s.recipient_count, day: n.lastDay }) } : T;
}
