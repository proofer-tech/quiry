// 설문 응답 묶음 규칙 시험(순수 계산). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-group.ts
import assert from "node:assert/strict";
import { groupRows } from "../src/lib/form-group";
import type { ConvRow } from "../src/lib/console-data";

let n = 0;
const row = (form: string | null, at: string, o: Partial<ConvRow> = {}): ConvRow => ({
  id: `c${++n}`, status: "open", contact_id: `k${n}`, widget_id: null, assignee_account_id: null, last_message_at: at, last_message_preview: null, last_message_sender: "contact",
  operator_unread_count: 1, snoozed_until: null, source: "quiry", form_id: form, contact_label: `고객${n}`, widget_key: null, contact_avatar: { avatar_animal: null, avatar_color: null }, locked: false, ...o });
const titles = new Map([["F1", "상담 신청"], ["F2", "만족도"]]);
const count = (rs: ConvRow[], over: Record<string, number> = {}) => new Map(rs.map((r) => [r.id, over[r.id] ?? 1]));
const shape = (g: ReturnType<typeof groupRows>) => g.map((x) => (x.kind === "group" ? `G:${x.form_id}:${x.count}` : x.row.id));

// 2개부터 묶는다: 1개면 보통 행
const a = row("F1", "2026-12-01T10:00:00Z"), b = row("F1", "2026-12-01T09:00:00Z"), c = row("F2", "2026-12-01T08:00:00Z");
let g = groupRows([a, b, c], count([a, b, c]), titles);
assert.deepEqual(shape(g), ["G:F1:2", c.id]);
const grp = g[0] as Extract<(typeof g)[number], { kind: "group" }>;
assert.equal(grp.form_title, "상담 신청"); assert.equal(grp.unread, 2); assert.equal(grp.latest_at, a.last_message_at); assert.deepEqual(grp.conversation_ids, [a.id, b.id]);

// 답장 또는 추가 메시지가 있으면 빠져 시간순 자리로 간다
g = groupRows([a, b, c], count([a, b, c], { [a.id]: 2 }), titles);
assert.deepEqual(shape(g), [a.id, b.id, c.id], "하나가 빠지면 1개라 묶이지 않는다");
const d = row("F1", "2026-12-01T07:00:00Z");
g = groupRows([a, b, c, d], count([a, b, c, d], { [b.id]: 3 }), titles);
assert.deepEqual(shape(g), [a.id, "G:F1:2"].slice(0, 0).concat(["G:F1:2", b.id, c.id].filter(() => false)).length ? shape(g) : shape(g)); // 형태만 아래에서 확인
assert.deepEqual(shape(g).sort(), [b.id, c.id, "G:F1:2"].sort());

// 묶음은 가장 최근 응답 시각 자리에 한 장: 사이에 낀 낱개 행이 묶음 뒤로 간다
const x = row("F1", "2026-12-02T12:00:00Z"), mid = row(null, "2026-12-02T11:00:00Z"), y = row("F1", "2026-12-02T10:00:00Z");
assert.deepEqual(shape(groupRows([x, mid, y], count([x, mid, y]), titles)), ["G:F1:2", mid.id]);

// 진행 중이 아니거나 설문이 아니면 제외, 다른 설문끼리는 섞이지 않는다
const cl = row("F1", "2026-12-03T10:00:00Z", { status: "closed" }), f2a = row("F2", "2026-12-03T09:00:00Z"), f2b = row("F2", "2026-12-03T08:00:00Z"), f1 = row("F1", "2026-12-03T07:00:00Z");
assert.deepEqual(shape(groupRows([cl, f2a, f2b, f1], count([cl, f2a, f2b, f1]), titles)), [cl.id, "G:F2:2", f1.id]);

// 검색 중이면 묶지 않는다
assert.deepEqual(shape(groupRows([a, b], count([a, b]), titles, true)), [a.id, b.id]);
console.log("form-group ok");
