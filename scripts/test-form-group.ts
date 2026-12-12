// 설문 응답 묶음 규칙 시험(순수 계산). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-group.ts
import assert from "node:assert/strict";
import { groupRows } from "../src/lib/form-group";
import type { ConvRow } from "../src/lib/console-data";

let n = 0;
const row = (form: string | null, at: string, o: Partial<ConvRow> = {}): ConvRow => ({
  id: `c${++n}`, status: "open", contact_id: `k${n}`, widget_id: null, assignee_account_id: null, last_message_at: at, last_message_preview: null, last_message_sender: "contact",
  operator_unread_count: 1, snoozed_until: null, source: "quiry", form_id: form, started_at: form ? null : "2026-01-01T00:00:00Z", contact_label: `고객${n}`, widget_key: null, contact_avatar: { avatar_animal: null, avatar_color: null }, locked: false, ...o });
const titles = new Map([["F1", "상담 신청"], ["F2", "만족도"]]);
const S = { started_at: "2026-12-01T12:00:00Z" }; // 시작됨(멤버 답장 또는 고객 추가 메시지)
const shape = (g: ReturnType<typeof groupRows>) => g.map((x) => (x.kind === "group" ? `G:${x.form_id}:${x.count}` : x.row.id));

// 2개부터 묶는다: 1개면 보통 행
const a = row("F1", "2026-12-01T10:00:00Z"), b = row("F1", "2026-12-01T09:00:00Z"), c = row("F2", "2026-12-01T08:00:00Z");
let g = groupRows([a, b, c], titles);
assert.deepEqual(shape(g), ["G:F1:2", c.id]);
const grp = g[0] as Extract<(typeof g)[number], { kind: "group" }>;
assert.equal(grp.form_title, "상담 신청"); assert.equal(grp.unread, 2); assert.equal(grp.latest_at, a.last_message_at); assert.deepEqual(grp.conversation_ids, [a.id, b.id]);

// 답장 또는 추가 메시지가 있으면 빠져 시간순 자리로 간다
a.started_at = S.started_at;
g = groupRows([a, b, c], titles);
assert.deepEqual(shape(g), [a.id, b.id, c.id], "하나가 빠지면 1개라 묶이지 않는다");
a.started_at = null; const d = row("F1", "2026-12-01T07:00:00Z"); b.started_at = S.started_at;
g = groupRows([a, b, c, d], titles);
assert.deepEqual(shape(g).sort(), [b.id, c.id, "G:F1:2"].sort());

// 묶음은 가장 최근 응답 시각 자리에 한 장: 사이에 낀 낱개 행이 묶음 뒤로 간다
const x = row("F1", "2026-12-02T12:00:00Z"), mid = row(null, "2026-12-02T11:00:00Z"), y = row("F1", "2026-12-02T10:00:00Z");
assert.deepEqual(shape(groupRows([x, mid, y], titles)), ["G:F1:2", mid.id]);

// 보류는 멤버가 닫지 않았으니 묶인다. 닫았거나 설문이 아니면 제외, 다른 설문끼리는 섞이지 않는다
const cl = row("F1", "2026-12-03T10:00:00Z", { status: "closed" }), f2a = row("F2", "2026-12-03T09:00:00Z"), f2b = row("F2", "2026-12-03T08:00:00Z"), f1 = row("F1", "2026-12-03T07:00:00Z");
assert.deepEqual(shape(groupRows([cl, f2a, f2b, f1], titles)), [cl.id, "G:F2:2", f1.id]);

// 검색 중이면 묶지 않는다
assert.deepEqual(shape(groupRows([a, b], titles, true)), [a.id, b.id]);
// 보관된 설문의 묶음에는 archived 가 붙는다(콘솔, MCP, 오늘 화면이 이 값으로 탭을 정한다)
const s1 = row("F1", "2026-12-04T10:00:00Z", { status: "snoozed" }), s2 = row("F1", "2026-12-04T09:00:00Z");
const ga = groupRows([s1, s2], titles, false, new Set(["F1"]));
assert.deepEqual(shape(ga), ["G:F1:2"]); assert.equal((ga[0] as { archived: boolean }).archived, true);
assert.equal((groupRows([s1, s2], titles)[0] as { archived: boolean }).archived, false);
console.log("form-group ok");
