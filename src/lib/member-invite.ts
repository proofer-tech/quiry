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
  const wsRow = (await db().from("workspaces").select("theme,plan,plan_override,hide_brand,workspace_app_packs(pack)").eq("id", c.workspace.id).maybeSingle()).data as { plan?: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; hide_brand?: boolean; theme?: { logo?: { light?: string | null } } } | null;
  const logo = wsRow?.theme?.logo?.light ?? null;
  await sendMail({
    to: email, workspaceId: c.workspace.id, locale: c.locale, // 초대 메일은 초대한 사람의 언어
    from: process.env.ACCOUNT_MAIL_FROM || undefined, // 계정 메일 발신 주소(quiry.me 도메인). 없으면 기본 발신 주소
    ...inviteMail({ locale: c.locale, inviter, workspace: c.workspace.name, groups: gnames, exp, link, logo, hide: hideBrandOf(wsRow, "chat") }),
  });
  return { id: r.id, groupIds: valid.map((g) => g.id) };
}

// 초대 메일 본문(제목, 텍스트, html). 순수 함수라 렌더 시험이 바로 부른다
export function inviteMail(i: { locale: Locale; inviter: string; workspace: string; groups: string; exp: string; link: string; logo: string | null; hide: boolean }) {
  const L = i.locale;
  return {
    subject: t(L, "mail.invite.subject", { inviter: i.inviter, workspace: i.workspace }),
    text: `${t(L, "mail.invite.title", { workspace: i.workspace })}\n${t(L, "mail.invite.body", { inviter: i.inviter })}\n\n${t(L, "mail.invite.fact.workspace")}: ${i.workspace}\n${t(L, "mail.invite.fact.groups")}: ${i.groups}\n${t(L, "mail.invite.fact.expires")}: ${i.exp}\n\n${t(L, "mail.invite.button")}: ${i.link}\n\n${t(L, "mail.invite.footNote")}`,
    html: mailLayout({
      brand: { name: i.workspace, logo: i.logo }, preheader: t(L, "mail.invite.preheader"), title: t(L, "mail.invite.title", { workspace: i.workspace }),
      body: `<p style="margin:0 0 16px;color:#5B6172">${esc(t(L, "mail.invite.body", { inviter: i.inviter }))}</p>${facts([[t(L, "mail.invite.fact.workspace"), esc(i.workspace)], [t(L, "mail.invite.fact.groups"), esc(i.groups)], [t(L, "mail.invite.fact.expires"), i.exp]])}`,
      hint: t(L, "mail.invite.hint", { date: i.exp }), button: { label: t(L, "mail.invite.button"), url: i.link },
      footNote: t(L, "mail.invite.footNote"), hideBrand: i.hide,
    }, L),
  };
}
