// 설문 응답 묶음: 아직 이어 가지 않은 설문 대화를 설문마다 한 장으로 묶는다. 콘솔 목록, 오늘 화면, MCP 가 같이 쓴다.
// 입력은 필터가 이미 적용된 목록이다. 묶기만 하고 거르지 않으므로 탭 숫자와 사이드 숫자는 대화 수 그대로 둔다.
import "server-only";
import { db, readIn } from "./db";
import type { ConvRow } from "./console-data";
import type { ConsoleCtx } from "./console-auth";

export type FormGroup = {
  kind: "group"; form_id: string; form_title: string; count: number; unread: number; latest_at: string; conversation_ids: string[]; archived: boolean;
  customers: { id: string; label: string; avatar_animal: string | null; avatar_color: string | null }[]; assignee_account_ids: string[];
};
export type GroupedItem = { kind: "row"; row: ConvRow } | FormGroup;

// 묶을 수 있는 대화: 설문으로 시작했고 아직 시작되지 않았으며(멤버 답장도 고객의 추가 메시지도 없다) 멤버가 닫지 않았다(보류 포함)
export function groupable(r: ConvRow) { return !!r.form_id && !r.started_at && r.status !== "closed"; }

// 탭 자리(PostgREST or 식). 시작 안 된 설문 응답은 문의 상태가 아니라 설문 상태로 탭이 정해진다:
// 보관 안 된 설문이면 진행 중(보류여도), 보관된 설문이면 종료. 보류 탭에는 오지 않는다. 멤버가 닫은 응답(closed)은 보통 종료 행이다.
// 보관 여부는 조회 안에서 판정한다(설문 id 를 주소에 실으면 100개 안팎에서 URI too long). 쓰는 쪽 조회는 select 에 ARCHIVED_FORM 을 넣고
// .eq("arch.status", "archived") 를 걸어야 한다. 그러면 arch 는 보관된 설문의 대화에서만 null 이 아니다
export const ARCHIVED_FORM = "arch:forms!conversations_form_id_fkey()";
export function tabFilter(statuses: ConvRow["status"][]): string {
  const parts: string[] = [];
  for (const s of new Set(statuses)) {
    if (s === "open") parts.push("and(status.eq.open,or(form_id.is.null,started_at.not.is.null,arch.is.null))", "and(status.eq.snoozed,form_id.not.is.null,started_at.is.null,arch.is.null)");
    if (s === "snoozed") parts.push("and(status.eq.snoozed,or(form_id.is.null,started_at.not.is.null))");
    if (s === "closed") parts.push("status.eq.closed", "and(status.neq.closed,started_at.is.null,arch.not.is.null)");
  }
  return parts.join(",") || "id.is.null";
}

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

// 로더. 묶음이 놓이는 탭은 listConversations 의 탭 조건(tabFilter)이 이미 정했다: 보관 전 설문의 응답은 진행 중 탭 rows 에, 보관된 설문의 응답은 종료 탭 rows 에 있고
// 보류 탭 rows 에는 없다. 여기서는 rows 안에서 묶기만 하고 설문 제목과 보관 여부를 읽는다. 멤버가 종료한 대화는 groupable 이 아니라 보통 행이다.
export async function groupFormConversations(ctx: ConsoleCtx, rows: ConvRow[], searching = false): Promise<GroupedItem[]> {
  const cand = searching ? [] : rows.filter(groupable);
  if (cand.length < 2) return rows.map((row) => ({ kind: "row", row }));
  const fids = [...new Set(cand.map((r) => r.form_id!))];
  const forms = await readIn<{ id: string; title: string; status: string }>(fids, (p) => db().from("forms").select("id,title,status").eq("workspace_id", ctx.workspace.id).in("id", p), ["id"]);
  return groupRows(rows, new Map(forms.map((f) => [f.id, f.title])), false, new Set(forms.filter((f) => f.status === "archived").map((f) => f.id)));
}
