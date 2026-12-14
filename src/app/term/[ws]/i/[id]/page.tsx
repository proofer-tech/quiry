import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { listItems, getItem, getDraft } from "@/lib/consent-items";
import { isPartner } from "@/lib/term-settings";
import PartnerBadge from "@/components/PartnerBadge";
import { termCtx } from "../../../title";
import PublishButton from "../../../PublishButton";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await termCtx((await params).ws)).locale, "term.docTitle") };
}

const TABS = ["text", "result", "re"] as const;
const hash = (h: string) => `${h.slice(0, 4)}…${h.slice(-4)}`;
const day = (iso: string, L: string) => new Date(iso).toLocaleString(L === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

// 약관과 동의 항목 상세(시안 TermItemDetail): 동의 문구 | 안내 메일 탭과 버전 표. 탭 안 내용은 다음 티켓이 채운다.
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { ws, id } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/i/${id}`)}`);
  const ctx = await termCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  const [found, items, draft] = await Promise.all([getItem(ctx.workspace.id, id), listItems(ctx.workspace.id), getDraft(ctx.workspace.id, id)]);
  if (!found) notFound();
  const { item, versions } = found;
  const partner = isPartner(ctx.workspace.plan);
  const canWrite = !ctx.workspace.locked_at && ctx.can("send.write");
  const pub = Object.fromEntries(["btn", "title", "item", "ver", "eff", "note", "req", "ph", "hint", "agree", "cancel", "err.invalid"].map((k) => [k, t(L, `term.pub.${k}`)]).concat([["err.forbidden", t(L, "term.err.forbidden")], ["err.fail", t(L, "term.err.fail")]])) as React.ComponentProps<typeof PublishButton>["T"];
  const want = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "text";
  const tab = want !== "text" && !partner ? "text" : want;
  const href = (k: string) => `/${slug}/i/${id}${k === "text" ? "" : `?tab=${k}`}`;
  const tabEl = (k: (typeof TABS)[number], label: string, locked = false) => locked
    ? <span key={k} className="td-tab" role="tab" aria-selected="false" aria-disabled="true" title={t(L, "term.d.partnerOnly")}>{label}</span>
    : <Link key={k} href={href(k)} className="td-tab" role="tab" aria-selected={tab === k}>{label}</Link>;
  return (
    <div className="sd-shell">
      <aside className="td-side">
        <Link className="td-back" href={`/${slug}`}>{t(L, "term.d.back")}</Link>
        <nav className="td-nav">{items.map((it) => <Link key={it.id} className="td-ni" href={`/${slug}/i/${it.id}`} aria-current={it.id === id ? "page" : undefined}>{it.name}</Link>)}</nav>
      </aside>
      <main className="sd-content"><div className="sd-wrap td-wrap">
        <header className="sd-head"><div>
          <span className="td-eyebrow">{t(L, "term.d.eyebrow", { kind: t(L, item.template_key ? "term.kind.template" : "term.kind.custom") })}</span>
          <h1>{item.name}</h1>
          <p className="sd-sub td-lead">{t(L, item.template_key ? "term.d.lead" : "term.d.leadCustom")}</p>
        </div></header>
        <section className="td-sec first">
          <div className="td-tabs" role="tablist" aria-label={t(L, "term.d.tabsLabel")}>
            <span className="td-tiny">{t(L, "term.d.tabText")}</span>
            {tabEl("text", t(L, "term.d.tabText"))}
            <span className="td-tabsep" />
            <span className="td-tiny">{t(L, "term.d.tabNotice")} <PartnerBadge /></span>
            {tabEl("result", t(L, "term.d.tabResult"), !partner)}
            {tabEl("re", t(L, "term.d.tabRe"), !partner)}
          </div>
          {tab === "text" && draft
            ? <div className="td-slot td-draft"><span>{t(L, "term.pub.draft", { ver: draft.version })}</span>
              <PublishButton ws={slug} textId={draft.id} itemName={item.name} version={draft.version} effectiveOn={draft.effective_on} can={canWrite} T={pub} /></div>
            : <div className="td-slot">{t(L, tab === "text" ? "term.d.slotText" : "term.d.slotNotice")}</div>}
        </section>
        <section className="td-sec">
          <h2>{t(L, "term.ver.title")}</h2>
          <div className="td-tw"><table className="td-tb">
            <thead><tr>{["ver", "state", "at", "note", "hash", "granted"].map((k) => <th key={k} className={k === "granted" ? "td-r" : undefined}>{t(L, `term.ver.col.${k}`)}</th>)}<th><span className="sd-sr">{t(L, "term.ver.col.act")}</span></th></tr></thead>
            <tbody>{versions.map((v, i) => (
              <tr key={v.id}>
                <td style={{ whiteSpace: "nowrap" }}><b>{v.version}</b></td>
                <td><span className={`sd-chip${i === 0 ? " ok" : ""}`}>{t(L, i === 0 ? "term.ver.live" : "term.ver.old")}</span></td>
                <td>{day(v.published_at, L)}</td>
                <td className={v.deploy_note ? undefined : "sd-muted"}>{v.deploy_note || t(L, "term.ver.noNote")}</td>
                <td className="td-mono">{hash(v.body_sha256)}</td>
                <td className="td-r sd-num">{t(L, "term.people", { n: v.granted.toLocaleString(L === "en" ? "en-US" : "ko-KR") })}</td>
                <td className="td-r"><button type="button" className="sd-btn ghost xs" disabled>{t(L, "term.ver.view")}</button></td>
              </tr>))}</tbody>
          </table>{!versions.length && <div className="sd-empty">{t(L, "term.ver.empty")}</div>}</div>
          <p className="sd-muted">{t(L, "term.ver.foot")}</p>
        </section>
      </div></main>
    </div>
  );
}
