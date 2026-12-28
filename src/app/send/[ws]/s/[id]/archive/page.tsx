import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { getSend, listRecipients } from "@/lib/send-data";
import { baseUrl } from "@/lib/base-url";
import LkIcon from "@/app/link/LkIcon";
import Icon from "@/components/console/Icon";
import { sendCtx } from "../../../../title";
import { dayTime, stamp } from "../../../../fmt";
import { SendOff } from "../../../../SendOff";

export const dynamic = "force-dynamic";
const PER = 50;

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  const { ws, id } = await params;
  const ctx = await sendCtx(ws);
  const s = ctx.can("send.read") ? await getSend(ctx.workspace.id, id) : null;
  return s?.import_id ? {} : { title: t(ctx.locale, "send.archive.docTitle") };
}

// 받는 사람별 기록(시안 NewsArchive): 누가 받고 열고 눌렀는지, 반송과 답장
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const { ws, id } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/s/${id}/archive`)}`);
  const ctx = await sendCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  if (!servicesOn(ctx.workspace.settings).send) return <SendOff L={L} slug={slug} />;
  const s = await getSend(ctx.workspace.id, id);
  if (!s) notFound();
  if (s.import_id) redirect(`/console/${slug}`);
  const state = (["all", "opened", "sent", "bounced"] as const).find((x) => x === sp.state) ?? "all";
  const q = (sp.q ?? "").slice(0, 100);
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, total } = await listRecipients(ctx.workspace.id, id, { q, state, page, per: PER });
  const pages = Math.max(1, Math.ceil(total / PER));
  const href = (n: number) => { const u = new URLSearchParams(); if (q) u.set("q", q); if (state !== "all") u.set("state", state); if (n > 1) u.set("page", String(n)); const x = u.toString(); return `/console/${slug}/s/${id}/archive${x ? `?${x}` : ""}`; };
  const stateOf = (r: (typeof rows)[number]) => r.bounced_at ? "bounced" : r.opened_at ? "opened" : r.status === "sent" ? "sent" : r.status;
  return (
    <div className="sd-shell">
      <header className="sd-top">
        <Link href={`/console/${slug}/s/${id}`} className="sd-ib" aria-label={t(L, "send.compose.back")} title={t(L, "send.compose.back")}><LkIcon name="left" /></Link>
        <span className="sd-prod"><Icon name="send" /><span>{t(L, "send.console.product")}</span></span><span className="sd-vsep" /><span className="sd-muted">{s.subject}</span>
      </header>
      <main className="sd-content"><div className="sd-wrap">
        <header className="sd-head"><div><h1>{t(L, "send.archive.title")}</h1><p className="sd-sub">{s.status === "scheduled" && s.scheduled_at ? t(L, "send.archive.subWait", { time: dayTime(s.scheduled_at, L), n: s.recipient_count }) : t(L, "send.archive.sub", { n: s.recipient_count })}</p></div></header>
        <form className="sd-tools" action={`/console/${slug}/s/${id}/archive`} method="get">
          <label className="sd-srch"><LkIcon name="search" /><input name="q" defaultValue={q} placeholder={t(L, "send.archive.search")} aria-label={t(L, "send.archive.search")} maxLength={100} /></label>
          <span className="sd-sel"><select className="sd-input sm" name="state" defaultValue={state} aria-label={t(L, "send.archive.state")}>
            {(["all", "opened", "sent", "bounced"] as const).map((k) => <option key={k} value={k}>{t(L, `send.archive.state.${k}`)}</option>)}</select></span>
          <button type="submit" className="sd-btn outline xs">{t(L, "send.archive.apply")}</button>
        </form>
        <div className="sd-list sd-arch" role="table" aria-label={t(L, "send.archive.title")}>
          <div className="sd-row hd" role="row">
            <span role="columnheader">{t(L, "send.archive.col.name")}</span><span role="columnheader">{t(L, "send.archive.col.email")}</span><span role="columnheader">{t(L, "send.archive.col.state")}</span>
            <span role="columnheader">{t(L, "send.archive.col.opened")}</span><span role="columnheader">{t(L, "send.archive.col.links")}</span><span role="columnheader">{t(L, "send.archive.col.reply")}</span>
          </div>
          {rows.map((r) => (
            <div key={r.id} className="sd-row" role="row">
              <span role="cell">{r.contact_id ? <a className="sd-name" href={`${baseUrl()}/console/${slug}/contacts/${r.contact_id}`}>{r.name || t(L, "send.archive.noName")}</a> : (r.name || t(L, "send.archive.noName"))}</span>
              <span role="cell" className="sd-muted">{r.email}</span>
              <span role="cell"><span className={`sd-chip ${stateOf(r) === "opened" ? "ok" : stateOf(r) === "bounced" || stateOf(r) === "failed" ? "memo" : ""}`}>{t(L, `send.archive.st.${stateOf(r)}`)}</span></span>
              <span role="cell" className="sd-muted">{r.opened_at ? stamp(r.opened_at, L) : "-"}</span>
              <span role="cell" className="sd-muted">{r.links.length ? r.links.map((u) => u.replace(/^https?:\/\//, "")).join(", ") : "-"}</span>
              <span role="cell">{r.replied_at ? (r.conversation_id ? <a className="sd-link" href={`${baseUrl()}/console/${slug}/inbox?c=${r.conversation_id}`}>{t(L, "send.archive.replied")}</a> : t(L, "send.archive.replied")) : ""}</span>
            </div>
          ))}
          {!rows.length && <div className="sd-empty">{t(L, "send.archive.empty")}</div>}
        </div>
        {pages > 1 && <div className="sd-foot"><span>{t(L, "send.archive.total", { n: total })}</span>
          <span className="sd-pg"><Link className="sd-pb" aria-disabled={page <= 1} href={href(Math.max(1, page - 1))}><LkIcon name="left" /></Link><span className="sd-pb" aria-current="page">{page}</span><Link className="sd-pb" aria-disabled={page >= pages} href={href(Math.min(pages, page + 1))}><LkIcon name="right" /></Link></span></div>}
      </div></main>
    </div>
  );
}
