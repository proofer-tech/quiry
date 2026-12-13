import Link from "next/link";
import { ExportButton } from "@/components/console/ExportButton";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/console-auth";
import { deleteWorkspaceData } from "@/lib/privacy";
import { RETENTION } from "@/lib/legal";
import AttachmentGet from "@/components/console/AttachmentGet";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import { contactLimitReached } from "@/lib/plan";
import { attachmentList, unreadTotal } from "@/lib/console-data";
import { t } from "@/lib/i18n";
import { mergeTheme, themeCss } from "@/lib/theme";
import RealtimeBridge from "@/components/console/RealtimeBridge";
import FamilyMode from "@/components/console/FamilyMode";
import { settingsHome } from "@/lib/settings-apps";
import NavLink from "@/components/console/NavLink";
import { Popover } from "@/components/console/Popover";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";
import AppRail from "@/components/console/AppRail";
import { baseUrl, leadBaseUrl, profileUrl } from "@/lib/base-url";
import ConsoleHelpButton from "@/components/console/ConsoleHelpButton";
import "@/styles/q-base.css";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

// 콘솔 공통 틀: 아이콘 레일, 계정 메뉴, 실시간 갱신. 색, 모서리, 서체는 워크스페이스 테마(--q-*) 하나에서 온다.
export default async function ConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/inbox`, { allowLocked: true, allowOverLimit: true });
  // 삭제 예약된 워크스페이스: 30일 동안 내보내기와(소유자만) 바로 지우기만 보인다
  if (ctx.workspace.deleted_at) {
    const L0 = ctx.locale;
    const when = new Date(Date.parse(ctx.workspace.deleted_at) + RETENTION.workspaceGraceDays * 86_400_000).toLocaleDateString(L0 === "en" ? "en-US" : "ko-KR");
    async function deleteNow(f: FormData) {
      "use server";
      const c = await requireAccount(ws);
      if (!c.workspace.deleted_at || !c.isOwner || String(f.get("typed") ?? "").trim() !== c.workspace.name) return;
      await deleteWorkspaceData(c.workspace.id, c.account.id);
      redirect("/console");
    }
    const files = ctx.can("workspace.export") ? await attachmentList(ctx.workspace.id) : [];
    return (
      <div className="qc"><div className="qc-main"><div className="q-card q-shell" style={{ padding: 32, display: "flex", flexDirection: "column", gap: 12, maxWidth: 560, margin: "48px auto" }}>
        <h1>{t(L0, "settings.privacy.pendingTitle")}</h1>
        <p>{t(L0, "settings.privacy.pendingBody", { date: when })}</p>
        {ctx.can("workspace.export") && (
          <div style={{ display: "flex", gap: 8 }}>
            <ExportButton ws={ws} name={ctx.workspace.name} label={t(L0, "settings.privacy.exportJson")} />
            <a className="q-btn outline" href={`/api/console/${ws}/export?format=csv`}>{t(L0, "settings.privacy.exportCsv")}</a>
          </div>
        )}
        {files.length > 0 && (
          <section aria-label={t(L0, "settings.privacy.filesTitle")}>
            <h2>{t(L0, "settings.privacy.filesTitle")}</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8, maxHeight: 280, overflowY: "auto" }}>
              {files.map((f) => (
                <li key={f.path} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ minWidth: 0 }}><b style={{ wordBreak: "break-all" }}>{f.name}</b><br /><span className="q-muted">{[f.who, new Date(f.at).toLocaleDateString(L0 === "en" ? "en-US" : "ko-KR")].filter(Boolean).join(" · ")}</span></span>
                  <AttachmentGet ws={ws} conversation={f.conversation} path={f.path} name={f.name} label={t(L0, "settings.privacy.fileGet")} fail={t(L0, "settings.privacy.fileFail")} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {ctx.isOwner ? (
          <div><ConfirmDialog locale={L0} trigger={t(L0, "settings.privacy.deleteNow")} title={t(L0, "settings.privacy.deleteNowTitle")} body={t(L0, "settings.privacy.deleteNowBody")}
            confirm={t(L0, "settings.privacy.deleteConfirm")} expect={ctx.workspace.name} expectHint={t(L0, "settings.privacy.typeName", { name: ctx.workspace.name })} action={deleteNow} /></div>
        ) : <span className="q-muted">{t(L0, "settings.privacy.deleteNowOwnerOnly")}</span>}
      </div></div></div>
    );
  }
  // 잠긴 워크스페이스(Free 1개만 남김, 시안 WorkspacePickLocked): 잠금 안내와 내보내기만 보인다. 멤버에게도 같다
  if (ctx.workspace.locked_at) {
    const L0 = ctx.locale;
    const over = ctx.workspace.locked_at === ctx.workspace.contact_locked_at; // 연락처 1,000명 초과(requireAccount 가 locked_at 에 합쳐 둔다)
    return (
      <div className="qc"><div className="qc-main"><div className="q-card q-shell" style={{ padding: 32, display: "flex", flexDirection: "column", gap: 12, maxWidth: 560, margin: "48px auto" }}>
        <h1>{t(L0, over ? "console.locked.overTitle" : "console.locked.title")}</h1>
        <p>{t(L0, over ? "console.locked.overBody" : "console.locked.body")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {over && ctx.can("contact.delete") && <a className="q-btn" href={`${leadBaseUrl()}/${ctx.workspace.slug}`}>{t(L0, "console.locked.overDelete")}</a>}
          {ctx.can("workspace.export") && <>
            <ExportButton ws={ws} name={ctx.workspace.name} label={t(L0, "settings.privacy.exportJson")} />
            <a className="q-btn outline" href={`/api/console/${ws}/export?format=csv`}>{t(L0, "settings.privacy.exportCsv")}</a>
          </>}
          <Link className="q-btn outline" href="/console">{t(L0, "console.locked.back")}</Link>
        </div>
      </div></div></div>
    );
  }
  const unread = await unreadTotal(ctx);
  const limitHit = ctx.isOwner && await contactLimitReached(ctx.workspace.id);
  const theme = mergeTheme(ctx.workspace.theme);
  const base = `/console/${ctx.workspace.slug}`;
  const me = ctx.account.name ?? ctx.account.email;
  const L = ctx.locale;
  return (
    <div className="qc">
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme, ":root") }} />
      {/* 마지막으로 연 워크스페이스 기록(워크스페이스 선택 화면의 "최근" 태그) */}
      <script dangerouslySetInnerHTML={{ __html: `document.cookie="q_last_ws=${ctx.workspace.slug};path=/;max-age=31536000;samesite=lax"` }} />
      <RealtimeBridge url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} workspaceId={ctx.workspace.id} unread={unread} />
      <nav className="q-rail" aria-label={t(L, "console.shell.railLabel")}>
        <Link href={`${baseUrl()}/family`} className="q-rail-logo" aria-label={t(L, "console.shell.logoLabel", { workspace: ctx.workspace.name })} title={ctx.workspace.name}>
          {theme.logo?.light ? <img src={theme.logo.light} alt="" /> : <span aria-hidden="true">{(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)}</span>}
        </Link>
        <FamilyMode family={<Link className="q-rail-item" href={`${baseUrl()}/family`} title={t(L, "family.rail.homeLabel")} aria-label={t(L, "family.rail.homeLabel")}><Icon name="home" /></Link>} app={<NavLink href={`${base}/inbox`} label={t(L, "console.inbox.title")} icon="inbox" unread={unread} locale={L} />} />
        <div className="q-rail-spacer" />
        <FamilyMode family={<AppRail forceInbox current={null} L={L} ws={ctx.workspace} account={ctx.account.id} settings={ctx.workspace.settings} can={ctx.can} />} app={<AppRail current="inbox" L={L} ws={ctx.workspace} account={ctx.account.id} settings={ctx.workspace.settings} can={ctx.can} />} />
        <ConsoleHelpButton label={t(L, "console.shell.contactProofer")} unreadLabel={t(L, "console.shell.contactProoferUnread")} spot="console-rail" className="q-rail-item q-rail-doc" />
        {/* 매뉴얼(/docs)은 새 탭으로 연다. 767 이하 아래 탭에는 넣지 않는다 */}
        <a className="q-rail-item q-rail-doc" href={L === "en" ? "/en/docs" : "/docs"} target="_blank" rel="noopener" title={t(L, "console.shell.manual")} aria-label={t(L, "console.shell.manual")}><Icon name="book" /></a>
        <FamilyMode family={<NavLink href={settingsHome("family", base)} match={`${base}/settings`} label={t(L, "console.shell.settings")} icon="settings" locale={L} />} app={<NavLink href={settingsHome("inquiry", base)} match={`${base}/settings`} label={t(L, "console.shell.settings")} icon="settings" locale={L} />} />
        {/* 767 이하: 계정 메뉴 대신 내 정보로 바로 이동하는 탭(CSS 로 그 폭에서만 보인다) */}
        <NavLink href={profileUrl(ctx.workspace.slug)} match={`${base}/settings`} label={t(L, "console.shell.profile")} locale={L} mobile><Avatar who={ctx.account} label={me} /></NavLink>
        <Popover className="q-me" summary={<summary aria-label={t(L, "console.shell.accountButton", { name: me })} aria-haspopup="menu">
            <Avatar who={ctx.account} label={me} />
          </summary>}>
          <div className="q-pop" role="menu" aria-label={t(L, "console.shell.accountMenu")}>
            <div className="q-me-head">
              <Avatar who={ctx.account} label={me} size="" />
              <span className="q-me-who"><b>{me}</b><span>{ctx.account.email}</span><span>{ctx.isOwner ? t(L, "console.shell.workspaceOwner", { workspace: ctx.workspace.name }) : ctx.workspace.name}</span></span>
            </div>
            <div className="q-me-sep" role="separator" />
            <Link className="q-me-item" role="menuitem" href={profileUrl(ctx.workspace.slug)}><Icon name="user" />{t(L, "console.shell.profile")}<span className="ch"><Icon name="link" /></span></Link>
            <form action="/auth/logout" method="post"><button className="q-me-item" role="menuitem"><Icon name="logout" />{t(L, "console.shell.logout")}</button></form>
          </div>
        </Popover>
      </nav>
      <div className="qc-main">
        {limitHit && <div className="q-notice" role="status" style={{ margin: 12 }}><div className="q-notice-body"><b>{t(L, "console.plan.contactLimitTitle")}</b><p>{t(L, "console.plan.contactLimitBody")}</p></div></div>}
        {children}
      </div>
    </div>
  );
}
