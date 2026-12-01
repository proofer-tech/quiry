// 알림 시나리오 시험. 큐를 거치지 않고 소비자와 잡 함수를 직접 부른다(운영 워커가 큐를 먼저 가져가므로).
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/test-notify.ts
// 실제 메일 수신 주소는 환경변수 OWNER_EMAIL 을 쓴다(최대 2통). 시험 데이터는 source_id 'test-n-' 로 만들고 끝나면 지운다.
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { db, must, rpc, type EventRow } from "../src/lib/db";
import { defaultDeps, deliver, type Deps } from "../src/lib/notify/core";
import { getAdapter } from "../src/lib/notify/registry";
import { onContactEvent, runContactJob } from "../src/lib/notify/contact";
import { onOperatorEvent, runOperatorJob } from "../src/lib/notify/operator";
import type { Adapter, NotificationRow } from "../src/lib/notify/types";

const REAL_TO = process.env.OWNER_EMAIL ?? "";
if (!REAL_TO) throw new Error("OWNER_EMAIL 이 필요합니다");
const results: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail: unknown) => { results.push({ name, ok }); console.log(ok ? "PASS" : "FAIL", name, JSON.stringify(detail)); };

const scheduled: { kind: string; payload: Record<string, unknown>; delaySec: number }[] = [];
const sent: { kind: string; n: NotificationRow }[] = [];
const fake = (kind: Adapter["kind"]): Adapter => ({ ...getAdapter(kind)!, async send(n) { sent.push({ kind, n }); return { status: "sent" }; } });
const fakeDeps: Deps = { now: () => new Date(), schedule: async (kind, payload, delaySec) => { scheduled.push({ kind, payload, delaySec }); }, adapter: (k) => fake(k as Adapter["kind"]) };
const realDeps: Deps = { ...fakeDeps, adapter: defaultDeps.adapter };
const lastJob = (kind: string) => scheduled.filter((s) => s.kind === kind).pop()!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function latestEvent(convId: string, type: string, pred: (e: EventRow) => boolean = () => true) {
  const rows = must(await db().from("events").select("*").eq("aggregate_id", convId).eq("type", type).order("id", { ascending: false }).limit(5)) as EventRow[];
  const e = rows.find(pred);
  if (!e) throw new Error(`event ${type} not found`);
  return e;
}

async function main() {
  const ws = must(await db().from("workspaces").select("id,slug").eq("slug", "proofer").single()) as { id: string; slug: string };
  const widget = must(await db().from("widgets").select("id").eq("workspace_id", ws.id).eq("key", "proofer").single()) as { id: string };
  const group = must(await db().from("permission_groups").select("id").eq("workspace_id", ws.id).eq("name", "상담").single()) as { id: string };
  const opEmailAdapter = must(await db().from("channel_adapters").select("id").eq("workspace_id", ws.id).eq("kind", "email").eq("audience", "operator").single()) as { id: string };

  const u = await db().auth.admin.createUser({ email: "test-n-op@quiry.invalid", email_confirm: true });
  if (u.error) throw u.error;
  const opId = u.data.user!.id;
  must(await db().from("accounts").insert({ id: opId, email: "test-n-op@quiry.invalid", name: "test-n op" }).select("id"));
  must(await db().from("memberships").insert({ workspace_id: ws.id, account_id: opId }).select("account_id"));
  must(await db().from("membership_groups").insert({ workspace_id: ws.id, account_id: opId, group_id: group.id }).select("group_id"));
  must(await db().from("subscriptions").insert({ workspace_id: ws.id, adapter_id: opEmailAdapter.id, account_id: opId, target: { email: REAL_TO } }).select("id"));

  const contact = must(await db().from("contacts").insert({ workspace_id: ws.id, name: "test-n", source: "quiry", source_id: "test-n-contact" }).select("id").single()) as { id: string };
  must(await db().from("contact_identities").insert({ workspace_id: ws.id, contact_id: contact.id, kind: "email", value: REAL_TO }).select("id"));
  const device = must(await db().from("devices").insert({ workspace_id: ws.id, contact_id: contact.id, user_agent: "test-n" }).select("id").single()) as { id: string };
  const first = await rpc<{ conversation_id: string }>("cmd_contact_send", {
    p_device: device.id, p_widget: widget.id, p_conversation: null, p_body: "[시험] 첫 문의", p_spot: "test-n", p_page_url: "https://proofer.tech/test?x=1",
  });
  const conv = first.conversation_id;
  await db().from("conversations").update({ source_id: "test-n-conv" }).eq("id", conv);
  const opSend = (body: string) => rpc("cmd_operator_send", { p_account: opId, p_conversation: conv, p_body: body, p_kind: "message" });
  const isOpMsg = (e: EventRow) => e.payload.sender_type === "operator";

  try {
    // (a) 답장 뒤 고객이 위젯을 보고 있으면 미발송, 다시 예약
    await opSend("[시험] 답장 1");
    let r: Record<string, unknown> = await onContactEvent(await latestEvent(conv, "message.created", isOpMsg), fakeDeps);
    await db().from("devices").update({ panel_open: true, last_active_at: new Date().toISOString() }).eq("id", device.id);
    const before = sent.length;
    r = await runContactJob(lastJob("contact_notify").payload, fakeDeps);
    check("(a) 보고 있으면 미발송 후 재예약", r.result === "active_rescheduled" && sent.length === before && lastJob("contact_notify").delaySec === 45, { r, delay: lastJob("contact_notify").delaySec });
    const stale = await runContactJob({ ...scheduled.filter((s) => s.kind === "contact_notify")[0].payload }, fakeDeps);
    check("(a2) 미뤄진 뒤 옛 잡은 무시", stale.result === "stale", stale);

    // (b) 고객이 읽으면 취소
    await rpc("cmd_contact_read", { p_device: device.id, p_conversation: conv });
    r = await runContactJob(lastJob("contact_notify").payload, fakeDeps);
    const st = must(await db().from("contact_notify_state").select("pending_since").eq("conversation_id", conv).single()) as { pending_since: string | null };
    check("(b) 읽으면 취소", r.result === "read_cancelled" && st.pending_since === null, { r, st });

    // (c) 짧은 간격 답장 3개가 한 알림으로 묶임(실제 메일 1통)
    await db().from("devices").update({ panel_open: false }).eq("id", device.id);
    const outcomes: string[] = [];
    for (const i of [1, 2, 3]) {
      await sleep(30);
      await opSend(`[시험] 묶음 답장 ${i}`);
      outcomes.push((await onContactEvent(await latestEvent(conv, "message.created", isOpMsg), fakeDeps)).result);
    }
    r = await runContactJob(lastJob("contact_notify").payload, realDeps);
    const n1 = must(await db().from("notifications").select("payload").eq("conversation_id", conv).eq("audience", "contact").order("created_at", { ascending: false }).limit(1).single()) as { payload: { lines: string[]; url: string } };
    check("(c) 3개 묶음, 메일 1통", outcomes.join() === "scheduled,batched,batched" && r.result === "sent" && (r as { messages: number }).messages === 3
      && n1.payload.url.includes(`quiry_open=${conv}`), { outcomes, r, url: n1.payload.url });

    // (d) 최소 간격: 방금 보냈으니 미룸, 시간이 지난 것으로 바꾸면 새 답장만 보냄
    await sleep(30);
    await opSend("[시험] 간격 시험 답장");
    await onContactEvent(await latestEvent(conv, "message.created", isOpMsg), fakeDeps);
    r = await runContactJob(lastJob("contact_notify").payload, fakeDeps);
    const d1 = r.result === "min_interval_rescheduled" && Number(r.delaySec) > 1790;
    await db().from("contact_notify_state").update({ last_sent_at: new Date(Date.now() - 31 * 60 * 1000).toISOString() }).eq("conversation_id", conv);
    const r2 = await runContactJob(lastJob("contact_notify").payload, fakeDeps);
    check("(d) 최소 간격 지킴", d1 && r2.result === "sent", { first: r, second: r2 });

    // (e) 운영자 알림: 디바운스와 보고 있는 운영자 제외
    const ce = async (body: string) => {
      await sleep(30);
      await rpc("cmd_contact_send", { p_device: device.id, p_widget: widget.id, p_conversation: conv, p_body: body, p_spot: null, p_page_url: null });
      return (await onOperatorEvent(await latestEvent(conv, "message.created", (e) => e.payload.sender_type === "contact"), fakeDeps)).result;
    };
    const o1 = [await ce("[시험] 고객 메시지 A"), await ce("[시험] 고객 메시지 B")];
    await db().from("operator_presence").upsert({ account_id: opId, conversation_id: conv, workspace_id: ws.id, last_seen_at: new Date().toISOString() });
    const s1 = sent.length;
    const e1 = await runOperatorJob(lastJob("operator_notify").payload, fakeDeps);
    const viewingSkipped = (e1 as { recipients?: { skipped?: string }[] }).recipients?.[0]?.skipped === "viewing" && sent.length === s1;
    await db().from("operator_presence").delete().eq("account_id", opId).eq("conversation_id", conv);
    const o2 = await ce("[시험] 고객 메시지 C");
    const e2 = await runOperatorJob(lastJob("operator_notify").payload, realDeps); // 실제 메일 2통째
    const rec = (e2 as { recipients?: { account: string; deliveries?: { status: string }[] }[] }).recipients ?? [];
    check("(e) 운영자 디바운스, 보는 중 제외", o1.join() === "scheduled,batched" && viewingSkipped && o2 === "scheduled"
      && rec[0]?.account === opId && rec[0]?.deliveries?.[0]?.status === "sent", { o1, e1, o2, e2 });

    const nOp = must(await db().from("notifications").select("payload").eq("conversation_id", conv).eq("audience", "operator").eq("recipient_account_id", opId).order("created_at", { ascending: false }).limit(1).single()) as { payload: { url: string } };
    check("(e2) 구성원 알림 url 에 to=<받는 계정 id>", nOp.payload.url.includes(`&c=${conv}&to=${opId}`), { url: nOp.payload.url });

    // (f) 웹훅 서명
    const secret = "test-n-secret-0123456789abcdef";
    let got: { sig: string; body: string } | null = null;
    const srv = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { got = { sig: String(req.headers["x-quiry-signature"]), body: b }; res.end("ok"); }); });
    await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", () => ok()));
    const port = (srv.address() as { port: number }).port;
    const hook = must(await db().from("channel_adapters").insert({ workspace_id: ws.id, kind: "webhook", name: "test-n-hook", audience: "operator", config: { url: `http://127.0.0.1:${port}/hook`, secret } }).select("*").single()) as never;
    const n = must(await db().from("notifications").insert({ workspace_id: ws.id, type: "test", audience: "operator", conversation_id: conv, recipient_account_id: opId,
      payload: { workspace_name: "test", title: "웹훅 시험", lines: ["줄"], url: "https://quiry.vercel.app" } }).select("*").single()) as NotificationRow;
    const fr = await deliver(n, [{ adapter: hook, target: {} }], defaultDeps);
    srv.close();
    const g = got as { sig: string; body: string } | null;
    const expect = g ? createHmac("sha256", secret).update(g.body).digest("hex") : "";
    check("(f) 웹훅 서명", fr[0].status === "sent" && !!g && g.sig === expect, { fr, sigMatch: g?.sig === expect });

    // (g) 낡은 잡을 다시 돌려도 알림이 늘지 않음
    const count = async () => (must(await db().from("notifications").select("id").eq("conversation_id", conv).eq("audience", "contact")) as unknown[]).length;
    const c0 = await count();
    const g1 = await runContactJob(scheduled.filter((s) => s.kind === "contact_notify")[0].payload, fakeDeps);
    check("(g) 중복 실행 무해", g1.result === "stale" && (await count()) === c0, { g1, c0 });
  } finally {
    const convs = must(await db().from("conversations").select("id").eq("contact_id", contact.id)) as { id: string }[];
    for (const c of convs) await db().from("events").delete().eq("aggregate_id", c.id);
    await db().from("events").delete().eq("aggregate_id", contact.id);
    await db().from("notifications").delete().eq("recipient_account_id", opId);
    await db().from("contacts").delete().eq("id", contact.id);
    await db().from("subscriptions").delete().eq("account_id", opId);
    await db().from("operator_presence").delete().eq("account_id", opId);
    await db().from("memberships").delete().eq("account_id", opId);
    await db().from("accounts").delete().eq("id", opId);
    await db().auth.admin.deleteUser(opId);
    await db().from("channel_adapters").delete().eq("name", "test-n-hook");
    console.log("cleaned");
  }
  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
