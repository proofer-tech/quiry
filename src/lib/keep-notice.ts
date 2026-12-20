import "server-only";
import { loadPlanTable } from "./plan-load";
import { plansWithLimit } from "./plan-table";
import { db, must } from "./db";
import { DEFAULT_LOCALE, INTL_LOCALE, isLocale, t, type Locale } from "./i18n";
import { baseUrl } from "./base-url";
import { esc, mailLayout, sendMail } from "./mail";

// Business 가 끝나 소유 Free 가 2개 이상이 된 소유자에게 보내는 안내 메일(이용약관 제9조 제3항 "회사는 소유자에게 이를 알리고").
// 첫 메일은 keep_required_at 이 생긴 뒤 cron 이 처음 도는 때 보내고, 그 발송 시각을 새 keep_required_at 으로 삼아 7일을 센다.
// 3일 남았을 때 한 번 더 보낸다. 고르면 keep_required_at 이 지워져 더 가지 않는다.
// 발송 기록은 기존 알림 방식(notifications + deliveries)이라 마이그레이션이 없다: type workspace.keep_required / workspace.keep_reminder.
const DAY = 86400_000;
type Row = { id: string; owner_account_id: string; keep_required_at: string };
type Acc = { id: string; email: string; locale: string | null };

const when = (ms: number, L: Locale) => new Date(ms).toLocaleDateString(INTL_LOCALE[L], { month: "long", day: "numeric", timeZone: "Asia/Seoul" });

export function keepNoticeMail(L: Locale, kind: "first" | "reminder", count: number, deadline: number) {
  const k = kind === "first" ? "mail.keepNotice" : "mail.keepRemind";
  const date = when(deadline, L), url = `${baseUrl()}/console`;
  const lines = [t(L, `${k}.body`, { count: String(count), date }), t(L, "mail.keepNotice.auto", { date })];
  return {
    subject: t(L, `${k}.title`),
    text: `${lines.join("\n\n")}\n\n${t(L, "mail.keepNotice.button")}: ${url}\n\n${t(L, "mail.keepNotice.footNote")}`,
    html: mailLayout({
      brand: { name: t(L, "mail.shell.fromName") }, preheader: lines[0].slice(0, 100), title: t(L, `${k}.title`),
      body: lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join(""),
      hint: t(L, "mail.invite.hint", { date }), button: { label: t(L, "mail.keepNotice.button"), url }, footNote: t(L, "mail.keepNotice.footNote"),
    }, L),
  };
}

// 알림 기록 + 발송(deliveries). 성공하면 알림 행의 created_at 을 돌려준다
async function sendOne(acc: Acc, wsId: string, type: string, mail: ReturnType<typeof keepNoticeMail>, L: Locale, count: number) {
  const n = must(await db().from("notifications").insert({
    workspace_id: wsId, type, audience: "operator", recipient_account_id: acc.id,
    payload: { title: mail.subject, lines: [mail.text], url: `${baseUrl()}/console`, free_count: count, locale: L },
  }).select("id,created_at").single()) as { id: string; created_at: string };
  const d = must(await db().from("deliveries").insert({ notification_id: n.id, target: { email: acc.email }, status: "pending" }).select("id").single()) as { id: string };
  try {
    await sendMail({ to: acc.email, subject: mail.subject, html: mail.html, text: mail.text, locale: L });
    await db().from("deliveries").update({ status: "sent", attempts: 1, sent_at: new Date().toISOString() }).eq("id", d.id);
    return n.created_at;
  } catch (e) {
    await db().from("deliveries").update({ status: "failed", attempts: 1, last_error: (e as Error).message.slice(0, 300) }).eq("id", d.id);
    return null;
  }
}

export async function sendKeepNotices(now = Date.now()) {
  await loadPlanTable();
  const rows = must(await db().from("workspaces").select("id,owner_account_id,keep_required_at")
    .in("plan", plansWithLimit("workspace_limit")).is("deleted_at", null).is("locked_at", null).not("keep_required_at", "is", null).not("owner_account_id", "is", null)) as Row[];
  const byOwner = new Map<string, Row[]>();
  for (const r of rows) byOwner.set(r.owner_account_id, [...(byOwner.get(r.owner_account_id) ?? []), r]);
  let first = 0, reminder = 0;
  for (const [ownerId, ws] of byOwner) {
    const since = ws.map((w) => w.keep_required_at).sort()[0]; // 같은 시각으로 맞춰 두므로 가장 이른 값이 이번 고르기의 시작
    const acc = (await db().from("accounts").select("id,email,locale").eq("id", ownerId).maybeSingle()).data as Acc | null;
    if (!acc?.email) continue;
    const L: Locale = isLocale(acc.locale) ? acc.locale : DEFAULT_LOCALE;
    const sent = must(await db().from("notifications").select("type").eq("recipient_account_id", ownerId).in("type", ["workspace.keep_required", "workspace.keep_reminder"]).gte("created_at", since)) as { type: string }[];
    const hasFirst = sent.some((s) => s.type === "workspace.keep_required"), hasRemind = sent.some((s) => s.type === "workspace.keep_reminder");
    if (!hasFirst) {
      const at = await sendOne(acc, ws[0].id, "workspace.keep_required", keepNoticeMail(L, "first", ws.length, now + 7 * DAY), L, ws.length);
      if (!at) continue;
      // 7일은 첫 메일을 보낸 시각부터 센다. 알림 행의 시각을 그대로 써서 "시작 이후 발송 기록" 판정이 이어지게 한다
      must(await db().from("workspaces").update({ keep_required_at: at }).eq("owner_account_id", ownerId).not("keep_required_at", "is", null).select("id"));
      first++;
    } else if (!hasRemind && now - Date.parse(since) >= 4 * DAY) {
      if (await sendOne(acc, ws[0].id, "workspace.keep_reminder", keepNoticeMail(L, "reminder", ws.length, Date.parse(since) + 7 * DAY), L, ws.length)) reminder++;
    }
  }
  return { first, reminder };
}
