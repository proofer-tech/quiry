import "server-only";
import { loadPlanTable } from "./plan-load";
import { planLimit } from "./plan-table";
import { db, must } from "./db";
import { esc, mailLayout, sendMail } from "./mail";
import { t, type Locale } from "./i18n";
import { baseUrl } from "./base-url";

// 한도에 도달한 워크스페이스 소유자에게 안내 메일을 보낸다. 큐 잡은 DB 트리거가 한 번만 넣는다(contacts_plan_notify).
export async function runContactLimitJob(j: Record<string, unknown>) {
  // 중복 방지: mailed_at 을 먼저 선점한 쪽만 보낸다. 보내기 실패하면 되돌려 재시도가 다시 보내게 한다.
  const claimed = must(await db().from("workspaces").update({ contact_limit_mailed_at: new Date().toISOString() }).eq("id", String(j.workspace_id)).is("contact_limit_mailed_at", null).select("id")) as { id: string }[];
  if (!claimed.length) return;
  try { await sendLimitMail(j); } catch (e) {
    await db().from("workspaces").update({ contact_limit_mailed_at: null }).eq("id", String(j.workspace_id));
    throw e;
  }
}

async function sendLimitMail(j: Record<string, unknown>) {
  const ws = must(await db().from("workspaces").select("id,slug,name,owner_account_id,theme,locked_at").eq("id", String(j.workspace_id)).maybeSingle()) as
    { id: string; slug: string; name: string; owner_account_id: string | null; locked_at: string | null; theme: { logo?: { light?: string | null } } } | null;
  if (!ws?.owner_account_id || ws.locked_at) return; // 잠긴 워크스페이스는 알림 메일을 보내지 않는다
  const owner = must(await db().from("accounts").select("email,locale").eq("id", ws.owner_account_id).maybeSingle()) as { email: string; locale: string } | null;
  if (!owner) return;
  const L: Locale = owner.locale === "en" ? "en" : "ko";
  const url = `${baseUrl()}/console/${ws.slug}/contacts`;
  const title = t(L, "mail.contactLimit.title");
  await sendMail({
    to: owner.email, locale: L, workspaceId: ws.id,
    subject: t(L, "mail.contactLimit.subject", { workspace: ws.name }),
    text: `${title}\n${t(L, "mail.contactLimit.body")}\n\n${t(L, "mail.contactLimit.button")}: ${url}\n\n${t(L, "mail.contactLimit.footNote")}`,
    html: mailLayout({
      brand: { name: ws.name, logo: ws.theme?.logo?.light ?? null }, preheader: t(L, "mail.contactLimit.preheader"), title,
      body: `<p style="margin:0 0 16px;color:#5B6172">${esc(t(L, "mail.contactLimit.body"))}</p>`,
      button: { label: t(L, "mail.contactLimit.button"), url }, footNote: t(L, "mail.contactLimit.footNote"),
    }, L),
  });
}

// 콘솔 배너용: 연락처 한도가 있는 플랜이고 한도에 도달했는가
export async function contactLimitReached(workspaceId: string) {
  await loadPlanTable();
  const w = must(await db().from("workspaces").select("plan,plan_override,contact_limit_notified_at").eq("id", workspaceId).maybeSingle()) as { plan: string; plan_override: unknown; contact_limit_notified_at: string | null } | null;
  return !!w && planLimit(w, "contact_limit") !== null && !!w.contact_limit_notified_at;
}
