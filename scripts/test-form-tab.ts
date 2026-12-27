// 설문 응답 묶음의 탭 자리 시험(로컬 QA DB, scripts/qa-local.sh 스택). tabFilter 로 거른 PostgREST 결과가 메모리 규칙과 같은지 본다.
// 설문 보관/해제는 forms.status 를 잠시 바꾼다. 보류, 모두 종료 경우를 만들려고 응답 두 개의 상태를 잠시 바꾸고 끝에 되돌린다.
// 실행: cd /tmp/quiry-qa && eval "$(supabase status -o env)" && cd - && SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-tab.ts
import assert from "node:assert/strict";
import { ARCHIVED_FORM, groupRows, tabFilter } from "../src/lib/form-group";
process.env.SUPABASE_SECRET_KEY ??= process.env.SUPABASE_SERVICE_ROLE_KEY;
import { listConversations, type ConvRow } from "../src/lib/console-data";
import type { ConsoleCtx } from "../src/lib/console-auth";
import { groupFormConversations } from "../src/lib/form-group";
import { inboxToday } from "../src/lib/inbox-today";
import { parseInbox } from "../src/lib/inbox-filter";
import { formOp } from "../src/lib/form-ops";

type R = { id: string; status: "open" | "snoozed" | "closed"; form_id: string | null; started_at: string | null; workspace_id: string; last_message_at: string };
const URL_ = process.env.SUPABASE_URL!, K = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY)!;
assert.match(URL_, /^http:\/\/(127\.0\.0\.1|localhost):/, "로컬 QA DB 에서만 돈다(상태를 잠시 바꾼다)");
// sb_secret_ 키는 JWT 가 아니라 Bearer 로 보내면 PGRST301 이 난다. apikey 만 보내면 게이트웨이가 바꿔 준다
const H = { apikey: K, ...(K.startsWith("eyJ") && { Authorization: `Bearer ${K}` }), "Content-Type": "application/json" };
const get = async (qs: string, embed = "") => { const r = await fetch(`${URL_}/rest/v1/conversations?select=id,status,form_id,started_at,workspace_id,last_message_at${embed}&${qs}`, { headers: H }); assert.ok(r.ok, await r.clone().text()); return (await r.json()) as R[]; };
const setStatus = async (id: string, status: string) => assert.ok((await fetch(`${URL_}/rest/v1/conversations?id=eq.${id}`, { method: "PATCH", headers: H, body: JSON.stringify({ status }) })).ok);
// 메모리 규칙: 시작 안 된 설문 응답(설문, started_at 없음, 닫히지 않음)은 설문 보관 여부로 탭이 정해진다
const tabOf = (r: R, arch: Set<string>) => (r.form_id && !r.started_at && r.status !== "closed" ? (arch.has(r.form_id) ? "closed" : "open") : r.status);
const asRow = (r: R) => ({ ...r, operator_unread_count: 0, contact_id: r.id, locked: true } as unknown as ConvRow);

const u = await get("form_id=not.is.null&started_at=is.null&status=eq.open&order=form_id&limit=1000");
const fid = [...new Set(u.map((r) => r.form_id!))].find((f) => u.filter((r) => r.form_id === f).length >= 4);
assert.ok(fid, "시작 안 된 응답 4개 이상인 설문이 필요하다");
const mine = u.filter((r) => r.form_id === fid), [sn, cl] = mine, ws = mine[0].workspace_id;
await setStatus(sn.id, "snoozed"); await setStatus(cl.id, "closed"); // 보류한 응답 하나, 모두 종료로 닫은 응답 하나
try {
  const all = await get(`workspace_id=eq.${ws}&limit=5000`);
  const tab = async (s: R["status"][]) => get(`workspace_id=eq.${ws}&order=last_message_at.desc&limit=5000&or=(${encodeURIComponent(tabFilter(s))})`, `,${ARCHIVED_FORM}&arch.status=eq.archived`);
  const before = (await (await fetch(`${URL_}/rest/v1/forms?select=status,archived_at&id=eq.${fid}`, { headers: H })).json())[0];
  const patchForm = async (b: object) => assert.ok((await fetch(`${URL_}/rest/v1/forms?id=eq.${fid}`, { method: "PATCH", headers: H, body: JSON.stringify(b) })).ok);
  // 이미 보관된 다른 설문도 보관으로 센다
  const others = ((await (await fetch(`${URL_}/rest/v1/forms?select=id&status=eq.archived&id=neq.${fid}&workspace_id=eq.${ws}`, { headers: H })).json()) as { id: string }[]).map((f) => f.id);
  for (const arch of [[], [fid], []]) { // 보관 안 됨 -> 보관 -> 보관 해제
    await patchForm(arch.length ? { status: "archived", archived_at: new Date().toISOString() } : { status: "closed", archived_at: null });
    const set = new Set([...others, ...arch]), name = arch.length ? "종료" : "진행 중";
    for (const s of ["open", "snoozed", "closed"] as const) {
      const got = (await tab([s])).map((r) => r.id).sort();
      assert.deepEqual(got, all.filter((r) => tabOf(r, set) === s).map((r) => r.id).sort(), `${s} 탭, 보관 ${arch.length}`);
      if (s === "snoozed") assert.ok(!got.includes(sn.id), "보류한 시작 안 된 응답은 보류 탭에 없다");
      if (s === "closed") assert.ok(got.includes(cl.id), "모두 종료로 닫은 응답은 종료 탭에 있다");
    }
    const home = await tab([arch.length ? "closed" : "open"]);
    const g = groupRows(home.map(asRow), new Map());
    const grp = g.find((x) => x.kind === "group" && x.form_id === fid);
    assert.ok(grp && grp.kind === "group" && grp.conversation_ids.includes(sn.id) && !grp.conversation_ids.includes(cl.id), `${name} 탭에서 묶인다(보류 포함, 닫은 응답 제외)`);
    if (arch.length) assert.ok(g.some((x) => x.kind === "row" && x.row.id === cl.id), "닫은 응답은 종료 탭 보통 행");
    const other = await tab([arch.length ? "open" : "closed"]);
    assert.ok(!other.some((r) => grp.conversation_ids.includes(r.id)), "다른 탭에는 없다");
    console.log(`보관 ${arch.length ? "됨" : "안 됨"}: 묶음 ${grp.count}개가 ${name} 탭에만 있다(보류 1 포함), 닫은 응답은 종료 탭 보통 행`);
  }
  await patchForm({ status: "archived", archived_at: new Date().toISOString() });
  const both = await tab(["open", "closed"]);
  assert.equal(both.length, all.filter((r) => tabOf(r, new Set([...others, fid!])) !== "snoozed").length, "여러 상태는 각 탭의 합");
  await patchForm({ status: before.status, archived_at: before.archived_at });

  // 끝까지: MCP list_conversations(grouped) 와 오늘 화면이 쓰는 listConversations + groupFormConversations, inboxToday 를 실제 설문 보관/해제로 본다
  const wsRow = (await (await fetch(`${URL_}/rest/v1/workspaces?select=*&id=eq.${ws}`, { headers: H })).json())[0];
  const ctx = { account: { id: wsRow.owner_account_id }, locale: "ko", workspace: wsRow, permissions: new Set<string>(), isOwner: true, can: () => true } as unknown as ConsoleCtx;
  const form = (await (await fetch(`${URL_}/rest/v1/forms?select=status,archived_at&id=eq.${fid}`, { headers: H })).json())[0];
  const setForm = async (b: object) => assert.ok((await fetch(`${URL_}/rest/v1/forms?id=eq.${fid}`, { method: "PATCH", headers: H, body: JSON.stringify(b) })).ok);
  const mcp = async (s: R["status"]) => (await groupFormConversations(ctx, await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: [s] }, limit: 1000 }))).filter((x) => x.kind === "group" && x.form_id === fid);
  const unstartedNeed = async () => (await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], reply: "need" }, limit: 1000 })).filter((r) => r.form_id && !r.started_at).length;
  try {
    for (const archivedNow of [false, true, false]) {
      await setForm(archivedNow ? { status: "archived", archived_at: new Date().toISOString() } : { status: form.status === "archived" ? "closed" : form.status, archived_at: null });
      const [o, c2, z] = [await mcp("open"), await mcp("closed"), await mcp("snoozed")];
      assert.equal(o.length, archivedNow ? 0 : 1, "open 묶음"); assert.equal(c2.length, archivedNow ? 1 : 0, "closed 묶음"); assert.equal(z.length, 0, "snoozed 묶음 없음");
      const d = await inboxToday(ctx, null), need = await listConversations(ctx, { filter: "all", status: "open", adv: { ...parseInbox({}), statuses: ["open"], reply: "need" }, limit: 1000 });
      assert.equal(d.needReply, need.filter((r) => !r.locked && (!r.form_id || r.started_at)).length, "needReply 는 시작 안 된 응답을 세지 않는다");
      assert.equal(d.waitingGrouped.some((x) => "kind" in x && x.form_id === fid), !archivedNow, "오늘 화면 묶음은 보관 전에만 보인다");
      console.log(`실제 보관 ${archivedNow ? "됨" : "안 됨"}: MCP open 묶음 ${o.length}, closed 묶음 ${c2.length}, snoozed 0, 오늘 needReply ${d.needReply}(시작 안 된 응답 ${await unstartedNeed()}개 제외), 오늘 묶음 ${d.waitingGrouped.filter((x) => "kind" in x && x.form_id === fid).length}`);
    }
    // 실제 보관 명령 경로: form-archive, form-status archived/unarchive 가 같은 패치(archived_at, archived_by)와 이벤트 한 줄을 남기고 탭이 따라간다
    const row = async () => (await (await fetch(`${URL_}/rest/v1/forms?select=status,archived_at,archived_by&id=eq.${fid}`, { headers: H })).json())[0];
    const evCount = async () => (await (await fetch(`${URL_}/rest/v1/events?select=id&type=eq.form.status_changed&aggregate_id=eq.${fid}`, { headers: H })).json()).length as number;
    await setForm({ status: "closed", archived_at: null, archived_by: null });
    for (const [archiveOp, archiveBody] of [["form-archive", {}], ["form-status", { status: "archived" }]] as const) {
      const ev0 = await evCount();
      const a = await formOp(ctx, archiveOp, { form_id: fid, ...archiveBody });
      assert.equal(a?.status, 200, `${archiveOp} 200`);
      const r1 = await row();
      assert.equal(r1.status, "archived"); assert.ok(r1.archived_at && r1.archived_by, `${archiveOp}: archived_at, archived_by 가 채워진다`);
      assert.equal((await mcp("open")).length, 0, `${archiveOp}: open 탭에서 빠진다`); assert.equal((await mcp("closed")).length, 1, `${archiveOp}: closed 탭에 나온다`);
      const u2 = await formOp(ctx, "form-status", { form_id: fid, status: "unarchive" });
      assert.equal(u2?.status, 200, "unarchive 200");
      const r2 = await row();
      assert.equal(r2.status, "closed"); assert.equal(r2.archived_at, null); assert.equal(r2.archived_by, null);
      assert.equal((await mcp("open")).length, 1, `${archiveOp}: 꺼내면 open 으로 돌아온다`); assert.equal((await mcp("closed")).length, 0);
      assert.equal((await evCount()) - ev0, 2, `${archiveOp}: 보관, 꺼내기마다 form.status_changed 한 줄`);
      console.log(`${archiveOp}: 보관 -> 꺼내기 확인(archived_at 채움/비움, 탭 이동, 이벤트 2줄)`);
    }
  } finally { await setForm({ status: form.status, archived_at: form.archived_at }); }
} finally { await setStatus(sn.id, "open"); await setStatus(cl.id, "open"); }
console.log("form-tab ok");
