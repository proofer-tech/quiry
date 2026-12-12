// 설문 응답 묶음: 아직 이어 가지 않은 설문 대화를 설문마다 한 장으로 묶는다. 콘솔 목록, 오늘 화면, MCP 가 같이 쓴다.
// 입력은 필터가 이미 적용된 목록이다. 묶기만 하고 거르지 않으므로 탭 숫자와 사이드 숫자는 대화 수 그대로 둔다.
import "server-only";
import { db, must } from "./db";
import { listConversations, type ConvRow, type Filter } from "./console-data";
import type { ConsoleCtx } from "./console-auth";
import type { InboxQuery } from "./inbox-filter";

export type FormGroup = {
  kind: "group"; form_id: string; form_title: string; count: number; unread: number; latest_at: string; conversation_ids: string[]; archived: boolean;
  customers: { id: string; label: string; avatar_animal: string | null; avatar_color: string | null }[]; assignee_account_ids: string[];
};
export type GroupedItem = { kind: "row"; row: ConvRow } | FormGroup;

// 묶을 수 있는 대화: 설문으로 시작했고 아직 시작되지 않았으며(멤버 답장도 고객의 추가 메시지도 없다) 멤버가 닫지 않았다(보류 포함)
export function groupable(r: ConvRow) { return !!r.form_id && !r.started_at && r.status !== "closed"; }

// 순수 계산. 2개부터 묶고, 묶음은 가장 최근 응답 시각 자리 하나다. searching 이면 묶지 않는다.
export function groupRows(rows: ConvRow[], titles: Map<string, string>, searching = false, archived = new Set<string>()): GroupedItem[] {
  const by = new Map<string, ConvRow[]>();
  if (!searching) for (const r of rows) if (groupable(r)) by.set(r.form_id!, [...(by.get(r.form_id!) ?? []), r]);
  const out: GroupedItem[] = [];
  for (const r of rows) {
    const g = by.get(r.form_id ?? "");
    if (!g || g.length < 2 || !groupable(r)) { out.push({ kind: "row", row: r }); continue; }
    if (g[0] !== r && out.some((x) => x.kind === "group" && x.form_id === r.form_id)) continue;
    const latest = g.reduce((m, x) => (x.last_message_at > m ? x.last_message_at : m), g[0].last_message_at);
    out.push({ kind: "group", form_id: r.form_id!, form_title: titles.get(r.form_id!) ?? "", count: g.length, unread: g.filter((x) => x.operator_unread_count > 0).length, latest_at: latest, conversation_ids: g.map((x) => x.id), archived: archived.has(r.form_id!),
      customers: g.filter((x) => !x.locked).map((x) => ({ id: x.contact_id, label: x.contact_label, ...x.contact_avatar })), assignee_account_ids: [...new Set(g.map((x) => x.assignee_account_id).filter((x): x is string => !!x))] });
  }
  // 묶음 자리를 최근 응답 시각으로 다시 맞춘다(입력이 시간 내림차순이므로 자리만 옮기면 된다)
  return out.sort((a, b) => Date.parse(b.kind === "group" ? b.latest_at : b.row.last_message_at) - Date.parse(a.kind === "group" ? a.latest_at : a.row.last_message_at));
}

// 로더. 묶음이 놓이는 탭은 문의 상태가 아니라 설문 상태로 정한다: 설문이 보관 전이면 진행 중 탭, 보관됐으면 종료 탭, 보류 탭에는 묶음이 없다.
// 그래서 탭의 목록(rows)과 별개로, 같은 필터의 진행 중+보류 대화를 풀로 읽어 묶는다. 묶음에 든 대화는 어느 탭에서도 보통 행으로 나오지 않는다.
// 멤버가 종료한 대화는 풀에 없으므로 종료 탭에 보통 행으로 남는다. ponytail: 풀은 1000건까지만 읽는다.
export async function groupFormConversations(ctx: ConsoleCtx, tab: "open" | "snoozed" | "closed", rows: ConvRow[], o: { filter?: Filter; adv?: InboxQuery; searching?: boolean } = {}): Promise<GroupedItem[]> {
  const plain = () => rows.map((row): GroupedItem => ({ kind: "row", row }));
  if (o.searching) return plain();
  const pool = (await listConversations(ctx, { filter: o.filter ?? "all", status: "open", adv: o.adv ? { ...o.adv, statuses: ["open", "snoozed"] } : undefined, limit: 1000 })).filter(groupable);
  if (pool.length < 2) return plain();
  const fids = [...new Set(pool.map((r) => r.form_id!))];
  const forms = must(await db().from("forms").select("id,title,status").eq("workspace_id", ctx.workspace.id).in("id", fids)) as { id: string; title: string; status: string }[];
  const titles = new Map(forms.map((f) => [f.id, f.title]));
  const archived = new Set(forms.filter((f) => f.status === "archived").map((f) => f.id));
  const groups = groupRows(pool, titles, false, archived).filter((x): x is FormGroup => x.kind === "group");
  const absorbed = new Set(groups.flatMap((g) => g.conversation_ids));
  const mine = tab === "snoozed" ? [] : groups.filter((g) => g.archived === (tab === "closed"));
  return [...rows.filter((r) => !absorbed.has(r.id)).map((row): GroupedItem => ({ kind: "row", row })), ...mine]
    .sort((a, b) => Date.parse(b.kind === "group" ? b.latest_at : b.row.last_message_at) - Date.parse(a.kind === "group" ? a.latest_at : a.row.last_message_at));
}
