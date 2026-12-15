// 로컬 QA DB 로 배포 알림을 끝까지 돌린다(실제 메일은 보내지 않고 발송 직전 메일을 받아 적는다).
// 실행: sh scripts/e2e-term-notify.sh  (로컬 QA DB 에 20261216070000 이 적용돼 있어야 한다)
import { cmdConsent, getItem } from "../src/lib/consent-items";
import { compareUrl, queueChangeNotice, noticeSchedule, realIo } from "../src/lib/term-notify";
import { addGroupRecipients, dispatchSend, type Deliver } from "../src/lib/send-data";
import { db, must } from "../src/lib/db";

const WS = process.env.E2E_WS!, SLUG = "proofer", ITEM = process.env.E2E_ITEM!, TO = process.env.E2E_TO ?? "internal-test@example.com";
const actor = "00000000-0000-0000-0000-000000000000";
(async () => {
  const old = must(await db().from("contact_identities").select("contact_id").eq("workspace_id", WS).eq("kind", "email").eq("value", TO).maybeSingle()) as { contact_id: string } | null;
  let c = { id: old?.contact_id ?? "" };
  if (!old) {
    c = must(await db().from("contacts").insert({ workspace_id: WS, name: "내부 테스트" }).select("id").single()) as { id: string };
    must(await db().from("contact_identities").insert({ workspace_id: WS, contact_id: c.id, kind: "email", value: TO, verified_at: new Date().toISOString() }).select("id").single());
  }
  await cmdConsent(WS, actor, "grant" as never, { contact_id: c.id, item_id: ITEM, source: "operator" });
  const eff = new Date(Date.now() + 9 * 3600_000 + 10 * 86400_000).toISOString().slice(0, 10);
  const draft = (await db().rpc("cmd_consent", { p_ws: WS, p_actor: actor, p_action: "text_create", p_args: { item_id: ITEM, effective_on: eff, body: "[선택] 새 문구 e2e" } })).data as { id: string };
  const plan = noticeSchedule(eff, false, new Date());
  console.log("시행일", eff, "보낼 시각", plan.at.toISOString(), "ok", plan.ok);
  const pub = await cmdConsent<{ item_id: string; effective_on: string; notify_at: string }>(WS, actor, "text_publish", { text_id: draft.id, deploy_note: "e2e 배포", notify: "consenters", unfavorable: false });
  console.log("배포 응답", pub);
  const got = (await getItem(WS, pub.item_id))!;
  const i = got.versions.findIndex((v) => v.id === draft.id);
  const queued: [string, number][] = [];
  const enq = async (id: string, d: number) => { queued.push([id, d]); };
  const io = { ...realIo, add: ((w: string, a: never, inp: never) => addGroupRecipients(w, a, inp, enq)) as typeof addGroupRecipients };
  const r = await queueChangeNotice(WS, { type: "system" }, { textId: draft.id, itemId: pub.item_id, itemName: got.item.name, site: "프루퍼", effectiveOn: pub.effective_on, compareUrl: compareUrl(SLUG, pub.item_id, got.versions[i].version, got.versions[i + 1]?.version ?? null), sendAt: new Date(pub.notify_at) }, io);
  console.log("큐 등록", r, "지연(초)", queued.map((q) => Math.round(q[1])));
  console.log("예약 전 dispatch", await dispatchSend(r!.send_id, undefined, enq));
  const sent: { to: string; subject: string; html: string; text: string }[] = [];
  const deliver: Deliver = async (m) => { sent.push({ to: m.to, subject: m.subject, html: m.html, text: m.text }); return { id: "e2e-local" }; };
  must(await db().from("sends").update({ scheduled_at: new Date(Date.now() - 1000).toISOString() }).eq("id", r!.send_id).select("id").single()); // 예약 시각이 된 것으로 본다
  console.log("예약 시각 뒤 dispatch", await dispatchSend(r!.send_id, deliver, enq));
  console.log("보낸 메일", sent.length, "건 → ", sent[0]?.to, "|", sent[0]?.subject);
  console.log("본문(text):\n" + sent[0]?.text);
  console.log("링크 포함", { 비교: /\?vs=/.test(sent[0]?.html ?? ""), 철회: /\/u\/[A-Za-z0-9_-]{20}/.test(sent[0]?.html ?? "") });
  const rec = must(await db().from("send_recipients").select("id,email,status,sent_at").eq("send_id", r!.send_id)) as unknown[];
  const notice = must(await db().from("consent_notices").select("kind,cycle_key,email,status,sent_at").eq("workspace_id", WS).eq("cycle_key", draft.id)) as unknown[];
  console.log("send_recipients", JSON.stringify(rec)); console.log("consent_notices", JSON.stringify(notice));
})().catch((e) => { console.error(e); process.exit(1); });
