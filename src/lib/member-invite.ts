import "server-only";
import { db, must } from "./db";
import { esc, facts, mailLayout, sendMail } from "./mail";
import { INTL_LOCALE, t, type Locale } from "./i18n";
import { baseUrl } from "./base-url";
import { hideBrandOf } from "@/lib/brand";

// 초대를 만들고 초대 메일을 보낸다. 콘솔과 MCP 가 같이 쓴다. groupIds 는 이 워크스페이스 그룹만 남긴다(권한 검사는 부르는 쪽 몫).
export async function createInvite(
  c: { account: { id: string; name: string | null; email: string }; workspace: { id: string; slug: string; name: string }; locale: Locale },
  email: string, groupIds: string[],
) {
  const valid = must(await db().from("permission_groups").select("id,name").eq("workspace_id", c.workspace.id).in("id", groupIds.length ? groupIds : ["00000000-0000-0000-0000-000000000000"])) as { id: string; name: string }[];
  const r = must(await db().from("invitations").insert({ workspace_id: c.workspace.id, email, group_ids: valid.map((g) => g.id), invited_by: c.account.id }).select("id").single()) as { id: string };
  const link = `${baseUrl()}/login?next=${encodeURIComponent(`/console/${c.workspace.slug}`)}`;
  const inviter = c.account.name ?? c.account.email;
  const gnames = valid.map((g) => g.name).join(", ") || t(c.locale, "mail.common.none");
  const exp = new Date(Date.now() + 14 * 86400_000).toLocaleDateString(INTL_LOCALE[c.locale], { month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  const wsRow = (await db().from("workspaces").select("theme,plan,hide_brand").eq("id", c.workspace.id).maybeSingle()).data as { plan?: string; hide_brand?: boolean; theme?: { logo?: { light?: string | null } } } | null;
  const logo = wsRow?.theme?.logo?.light ?? null;
  await sendMail({
    to: email, workspaceId: c.workspace.id,
    locale: c.locale, // 초대 메일은 초대한 사람의 언어
    subject: t(c.locale, "mail.invite.subject", { inviter, workspace: c.workspace.name }),
    text: `${t(c.locale, "mail.invite.title", { workspace: c.workspace.name })}\n${t(c.locale, "mail.invite.body", { inviter })}\n\n${t(c.locale, "mail.invite.fact.workspace")}: ${c.workspace.name}\n${t(c.locale, "mail.invite.fact.groups")}: ${gnames}\n${t(c.locale, "mail.invite.fact.expires")}: ${exp}\n\n${t(c.locale, "mail.invite.button")}: ${link}\n\n${t(c.locale, "mail.invite.footNote")}`,
    html: mailLayout({
      brand: { name: c.workspace.name, logo }, preheader: t(c.locale, "mail.invite.preheader"), title: t(c.locale, "mail.invite.title", { workspace: c.workspace.name }),
      body: `<p style="margin:0 0 16px;color:#5B6172">${esc(t(c.locale, "mail.invite.body", { inviter }))}</p>${facts([[t(c.locale, "mail.invite.fact.workspace"), esc(c.workspace.name)], [t(c.locale, "mail.invite.fact.groups"), esc(gnames)], [t(c.locale, "mail.invite.fact.expires"), exp]])}`,
      hint: t(c.locale, "mail.invite.hint", { date: exp }), button: { label: t(c.locale, "mail.invite.button"), url: link },
      footNote: t(c.locale, "mail.invite.footNote"), hideBrand: hideBrandOf(wsRow),
    }, c.locale),
  });
  return { id: r.id, groupIds: valid.map((g) => g.id) };
}
