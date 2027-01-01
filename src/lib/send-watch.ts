import "server-only";
// 발송 정지 확인(cron 이 10분마다 부른다). 큐와 worker 가 멈췄을 수 있어 둘 다 거치지 않는다: DB 를 직접 읽고 SES 와 웹훅을 바로 부른다.
// 알리는 곳은 결제 지급 실패 알림과 같은 프루퍼 운영 워크스페이스(OPERATOR_WORKSPACE_SLUG, 기본 proofer)의 소유자 메일과 운영자 웹훅이다.
import { baseUrl } from "./base-url";
import { db, must, rpc } from "./db";
import { esc, sendMail } from "./mail";
import { adaptersOf, createNotification, defaultDeps, deliver } from "./notify/core";

export const STALL_MINUTES = 30;
export const REPEAT_HOURS = 24; // 같은 문제는 하루에 한 번만 알린다
export type Stalls = {
  queues: { queue: string; count: number; oldest: string }[];
  mails: { id: string; workspace: string; kind: "change" | "result" | "reconfirm"; scheduled_at: string; waiting: number; reason: "late" | "carried" | "paused" }[];
  notices: { id: string; workspace: string; notify_at: string }[];
};
const KIND = { change: "약관 변경 고지", result: "처리 결과 통지", reconfirm: "재확인 안내" };
const REASON = { late: "예약 시각 지남", carried: "하루 한도로 이월", paused: "발송 일시중지" };
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export const stallItems = (s: Stalls): { key: string; line: string }[] => [
  ...s.queues.map((q) => ({ key: `queue:${q.queue}`, line: `작업 큐 ${q.queue}: ${q.count}건이 ${kst(q.oldest)} 부터 처리되지 않았어요. worker 주소와 상태를 확인해 주세요.` })),
  ...s.mails.map((m) => ({ key: `send:${m.id}`, line: `${KIND[m.kind]} (${m.workspace}): ${kst(m.scheduled_at)} 예약, ${m.waiting}명 대기, ${REASON[m.reason]} (발송 ${m.id})` })),
  ...s.notices.map((n) => ({ key: `notice:${n.id}`, line: `약관 변경 고지 (${n.workspace}): ${kst(n.notify_at)} 에 보내야 했는데 발송이 만들어지지 않았어요 (판 ${n.id})` })),
];

export type WatchIo = {
  stalls: () => Promise<Stalls>;
  recent: (keys: string[], since: Date) => Promise<Set<string>>;
  alert: (title: string, lines: string[], key: string) => Promise<void>; // 한 곳에도 못 보내면 던진다
  mark: (keys: string[], at: Date) => Promise<void>;
};
export const realWatch: WatchIo = {
  stalls: () => rpc<Stalls>("send_watch", { p_minutes: STALL_MINUTES }),
  recent: async (keys, since) => new Set((must(await db().from("ops_alerts").select("key").in("key", keys).gt("alerted_at", since.toISOString())) as { key: string }[]).map((r) => r.key)),
  mark: async (keys, at) => { must(await db().from("ops_alerts").upsert(keys.map((key) => ({ key, alerted_at: at.toISOString() })), { onConflict: "key" }).select("key")); },
  alert: async (title, lines, key) => {
    const slug = process.env.OPERATOR_WORKSPACE_SLUG || "proofer";
    const ws = must(await db().from("workspaces").select("id,name,owner_account_id").eq("slug", slug).maybeSingle()) as { id: string; name: string; owner_account_id: string | null } | null;
    const owner = ws?.owner_account_id ? must(await db().from("accounts").select("email").eq("id", ws.owner_account_id).maybeSingle()) as { email: string } | null : null;
    let sent = 0;
    if (owner?.email) await sendMail({ to: owner.email, subject: title, text: lines.join("\n"), html: lines.map((l) => `<p>${esc(l)}</p>`).join("") }).then(() => sent++, (e) => console.error("[send-watch] alert mail", e instanceof Error ? e.message : "error"));
    try {
      const hooks = ws ? (await adaptersOf(ws.id, "operator")).filter((a) => a.kind === "webhook") : [];
      if (ws && hooks.length) {
        const { row } = await createNotification({
          workspace_id: ws.id, type: "send.stalled", audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: null,
          payload: { batch_key: key, workspace_name: ws.name, locale: "ko", title, lines, url: `${baseUrl()}/console/${slug}`, form_id: "", form_name: "", status: "", started_via: "" },
        });
        sent += (await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), defaultDeps)).filter((r) => r.status === "sent").length;
      }
    } catch (e) { console.error("[send-watch] alert webhook", e instanceof Error ? e.message : "error"); }
    if (!sent) throw new Error("send_watch_alert_failed");
  },
};

export async function watchSends(now = new Date(), io: WatchIo = realWatch): Promise<{ found: number; alerted: number }> {
  const items = stallItems(await io.stalls());
  if (!items.length) return { found: 0, alerted: 0 };
  const seen = await io.recent(items.map((i) => i.key), new Date(now.getTime() - REPEAT_HOURS * 3600_000));
  const fresh = items.filter((i) => !seen.has(i.key));
  if (!fresh.length) return { found: items.length, alerted: 0 };
  console.error("[send-watch]", items.map((i) => i.line).join(" / "));
  // 새 문제가 하나라도 있으면 지금 남은 문제를 모두 한 통에 싣는다. 보내지 못하면 표시하지 않아 다음 실행이 다시 알린다
  await io.alert(`quiry 발송이 멈춰 있어요 (${items.length}건)`, items.map((i) => i.line), `send-watch:${now.toISOString()}`);
  await io.mark(items.map((i) => i.key), now);
  return { found: items.length, alerted: fresh.length };
}
