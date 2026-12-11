// 설문 응답 묶음: 아직 이어 가지 않은 설문 대화를 설문마다 한 장으로 묶는다. 콘솔 목록, 오늘 화면, MCP 가 같이 쓴다.
// 입력은 필터가 이미 적용된 목록이다. 묶기만 하고 거르지 않으므로 탭 숫자와 사이드 숫자는 대화 수 그대로 둔다.
import "server-only";
import { db, must } from "./db";
import type { ConvRow } from "./console-data";

export type FormGroup = {
  kind: "group"; form_id: string; form_title: string; count: number; unread: number; latest_at: string; conversation_ids: string[];
  customers: { id: string; label: string; avatar_animal: string | null; avatar_color: string | null }[]; assignee_account_ids: string[];
};
export type GroupedItem = { kind: "row"; row: ConvRow } | FormGroup;

// 묶을 수 있는 대화: 설문으로 시작했고 진행 중이며 메시지(메모 제외)가 설문 제출 하나뿐이다(멤버 답장도 고객의 추가 메시지도 없다)
export function groupable(r: ConvRow, messageCount: number) { return !!r.form_id && r.status === "open" && messageCount <= 1; }

// 순수 계산. 2개부터 묶고, 묶음은 가장 최근 응답 시각 자리 하나다. searching 이면 묶지 않는다.
export function groupRows(rows: ConvRow[], messageCount: Map<string, number>, titles: Map<string, string>, searching = false): GroupedItem[] {
  const by = new Map<string, ConvRow[]>();
  if (!searching) for (const r of rows) if (groupable(r, messageCount.get(r.id) ?? 0)) by.set(r.form_id!, [...(by.get(r.form_id!) ?? []), r]);
  const out: GroupedItem[] = [];
  for (const r of rows) {
    const g = by.get(r.form_id ?? "");
    if (!g || g.length < 2 || !groupable(r, messageCount.get(r.id) ?? 0)) { out.push({ kind: "row", row: r }); continue; }
    if (g[0] !== r && out.some((x) => x.kind === "group" && x.form_id === r.form_id)) continue;
    const latest = g.reduce((m, x) => (x.last_message_at > m ? x.last_message_at : m), g[0].last_message_at);
    out.push({ kind: "group", form_id: r.form_id!, form_title: titles.get(r.form_id!) ?? "", count: g.length, unread: g.filter((x) => x.operator_unread_count > 0).length, latest_at: latest, conversation_ids: g.map((x) => x.id),
      customers: g.filter((x) => !x.locked).map((x) => ({ id: x.contact_id, label: x.contact_label, ...x.contact_avatar })), assignee_account_ids: [...new Set(g.map((x) => x.assignee_account_id).filter((x): x is string => !!x))] });
  }
  // 묶음 자리를 최근 응답 시각으로 다시 맞춘다(입력이 시간 내림차순이므로 자리만 옮기면 된다)
  return out.sort((a, b) => Date.parse(b.kind === "group" ? b.latest_at : b.row.last_message_at) - Date.parse(a.kind === "group" ? a.latest_at : a.row.last_message_at));
}

// 로더: 후보 대화의 메시지 수와 설문 제목을 읽어 groupRows 에 넘긴다
export async function groupFormConversations(workspaceId: string, rows: ConvRow[], searching = false): Promise<GroupedItem[]> {
  const cand = searching ? [] : rows.filter((r) => r.form_id && r.status === "open");
  if (cand.length < 2) return rows.map((row) => ({ kind: "row", row }));
  const counts = new Map<string, number>();
  const ids = cand.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 100) {
    for (const m of must(await db().from("messages").select("conversation_id").eq("kind", "message").in("conversation_id", ids.slice(i, i + 100)).limit(20000)) as { conversation_id: string }[]) counts.set(m.conversation_id, (counts.get(m.conversation_id) ?? 0) + 1);
  }
  const fids = [...new Set(cand.map((r) => r.form_id!))];
  const titles = new Map((must(await db().from("forms").select("id,title").eq("workspace_id", workspaceId).in("id", fids)) as { id: string; title: string }[]).map((f) => [f.id, f.title]));
  return groupRows(rows, counts, titles, searching);
}
