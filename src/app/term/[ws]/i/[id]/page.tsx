import { fillNotice } from "@/lib/consent-notice";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { listItems, getItem, getDraft, termSites } from "@/lib/consent-items";
import { showNoNotice, noticeSchedule, priorVers } from "@/lib/term-notice-rule";
import { noticeLabels, requestName } from "@/lib/consent-notice-mail";
import { kstToday } from "@/lib/term-public";
import { readNotice } from "@/lib/term-settings";
import { hasFeature } from "@/lib/plan-table";
import { listTemplates } from "@/lib/send-templates";
import { groupFrom } from "@/lib/send-data";
import { sendBaseUrl, baseUrl, termBaseUrl } from "@/lib/base-url";
import { SEND_ROUTES } from "@/lib/send-routes";
import NoticeWhen from "../../../NoticeWhen";
import { Fav } from "@/components/console/SitePick";
import PartnerBadge from "@/components/PartnerBadge";
import { termCtx } from "../../../title";
import PublishButton from "../../../PublishButton";
import TextEditor from "../../../TextEditor";
import VersionRow from "../../../VersionRow";
import NoticeButton from "../../../NoticeButton";
import type { WhyT } from "../../../NoticePreview";
import { AD_KEYS } from "@/lib/term-notify";
import type { PvT } from "../../../NoticePreview";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  if (!(await currentUser())) return {};
  return { title: t((await termCtx((await params).ws)).locale, "term.docTitle") };
}

const TABS = ["text", "result", "re"] as const;
const hash = (h: string) => `${h.slice(0, 4)}…${h.slice(-4)}`;
// 짧은 날짜(KST): 올해면 "12. 14", 지난해면 "2024. 10. 28"
const short = (iso: string) => { const k = (x: number) => new Date(x + 9 * 36e5), d = k(new Date(iso).getTime()), y = d.getUTCFullYear(), md = `${d.getUTCMonth() + 1}. ${d.getUTCDate()}`; return y === k(Date.now()).getUTCFullYear() ? md : `${y}. ${md}`; };
const day = (iso: string, L: string) => new Date(iso).toLocaleString(L === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

// 약관과 동의 항목 상세(시안 TermItemDetail): 동의 문구 | 안내 메일 탭과 버전 표. 탭 안 내용은 다음 티켓이 채운다.
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ tab?: string; site?: string }> }) {
  const { ws, id } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/i/${id}`)}`);
  const ctx = await termCtx(ws);
  await requirePermission(ctx, "term.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  const [found, draft, sites] = await Promise.all([getItem(ctx.workspace.id, id), getDraft(ctx.workspace.id, id), termSites(ctx.workspace.id)]);
  if (!found) notFound();
  const { item, versions } = found;
  const site = sites.find((x) => x.id === item.widget_id) ?? null;
  const items = await listItems(ctx.workspace.id, item.widget_id); // 왼쪽 목록은 같은 사이트 항목만
  const partner = hasFeature(ctx.workspace, "consent_notice_mail");
  const canWrite = !ctx.workspace.locked_at && ctx.can("term.write");
  const pubKeys = ["btn", "title", "item", "ver", "eff", "effHint", "note", "req", "ph", "hint", "agree", "cancel", "close", "err.invalid", "err.too_close", "warn.notify", "btnNotify", "err.too_long", ...["label", "none", "noneHint", "yes", "yesHint", "to", "toV", "when", "whenV", "how", "howV", "unf", "unfHint", "pv", "foot", "saved", "privacy", "off", "msg", "msgHint", "msgPh"].map((k) => `nt.${k}`)];
  const pvT = { ...Object.fromEntries(["open", "busy", "subject", "from", "to", "toV", "none", "fail", "foot"].map((k) => [k, t(L, `term.pub.pv.${k}`)])), label: t(L, "term.pub.nt.pv") } as PvT;
  const privacy = item.template_key === "privacy"; // 개인정보 수집, 이용 동의는 바뀐 내용을 새로 동의받아야 한다
  const ad = AD_KEYS.includes(item.template_key ?? ""); // 광고 수신 동의 메일에는 이유 문장이 없어 고르기를 숨긴다
  const whyT = Object.fromEntries(["label", "none", "ph", "feature", "law", "wording", "custom"].map((k) => [k, t(L, `term.pub.why.${k}`)])) as WhyT;
  const exT = Object.fromEntries(["btn", "title", "unf", "when", "rule", "now", "at", "go", "cancel", "msg", "unfOff"].map((k) => [k, t(L, k === "msg" ? "term.pub.nt.msg" : k === "cancel" ? "term.pub.cancel" : `term.pub.ex.${k}`)])) as React.ComponentProps<typeof NoticeButton>["T"];
  const exE = { "err.late": t(L, "term.pub.err.late"), "err.notice_exists": t(L, "term.pub.err.notice_exists"), "err.superseded": t(L, "term.pub.err.superseded"), "err.too_long": t(L, "term.pub.err.too_long"), "err.fail": t(L, "term.err.fail"), "err.forbidden": t(L, "term.err.forbidden"), "err.invalid": t(L, "term.err.fail") };
  const pub = Object.fromEntries([...pubKeys.map((k) => [k, t(L, `term.pub.${k}`)]), ["pv", pvT], ["why", whyT], ["err.forbidden", t(L, "term.err.forbidden")], ["err.fail", t(L, "term.err.fail")]]) as React.ComponentProps<typeof PublishButton>["T"];
  const tbT = Object.fromEntries(["bold", "italic", "ul", "ol", "link", "table", "site", "siteBtn", "raw", "rawAria", "wys", "apply", "unlink", "linkBad", "addRow", "addCol", "delRow", "delCol", "delTable"].map((k) => [k, t(L, `term.ed.tb.${k}`)])) as React.ComponentProps<typeof TextEditor>["L"];
  const edT = Object.fromEntries([...["editing", "basedOn", "firstVer", "verHint", "recv", "recvHint", "eff", "effHint", "body", "ph", "preview", "empty", "create", "save", "saved"].map((k) => [k, t(L, `term.ed.${k}`)]), ...["invalid", "forbidden", "fail"].map((k) => [`err.${k}`, t(L, `term.ed.err.${k}`)])]) as React.ComponentProps<typeof TextEditor>["T"];
  const today = kstToday(new Date());
  const liveId = versions.find((v) => v.effective_on <= today)?.id;
  const seed = draft ? null : (versions.find((v) => v.id === liveId) ?? versions[0] ?? null);
  const want = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "text";
  const tab = want !== "text" && !partner ? "text" : want;
  const href = (k: string) => `/console/${slug}/i/${id}${k === "text" ? "" : `?tab=${k}`}`;
  const notice = async (k: "result" | "re") => {
    const key = k === "re" ? "consent_reconfirm" : "consent_result";
    const tpl = (await listTemplates(ctx.workspace.id, "mail")).find((x) => x.system && x.system_key === key);
    if (!tpl) return <div className="td-slot">{t(L, "term.n.missing")}</div>;
    const when = readNotice(ctx.workspace.settings);
    const write = ctx.can("term.write") && !ctx.workspace.locked_at;
    const fills = ["site", "name", "consent", "optout"];
    const sw = await groupFrom(ctx.workspace.id, item.widget_id, k === "re" ? "reconfirm" : "result");
    const adKey = ad ? item.template_key! : "marketing_email";
    const filled = fillNotice(key, tpl, { ...sw.names, requestLabel: requestName(adKey, L), what: t(L, `term.n.re.what.${adKey}`), requestedOn: new Date(), resultLabel: t(L, "term.n.tbl.resName"), labels: noticeLabels(L) });
    const para = (b: (typeof filled.blocks)[number]) => ("runs" in b ? b.runs.map((r) => r.text).join("") : "");
    const nRows = k === "re" ? 0 : 4; // fillNotice 가 첫 문단 뒤에 보내는 쪽 표 네 줄을 넣는다
    const rows = filled.blocks.slice(1, 1 + nRows).map((b) => ("runs" in b ? [b.runs[0].text.trim(), b.runs[1]?.text ?? ""] : ["", ""]));
    const paras = filled.blocks.filter((_, i) => i === 0 || i > nRows).map(para);
    const company = [sw.sender.company ?? ctx.workspace.name, sw.sender.address, sw.sender.contact].filter(Boolean).join(" · ");
    const opts = k === "re" ? [{ v: "30", label: t(L, "term.n.when.30") }, { v: "14", label: t(L, "term.n.when.14") }] : [{ v: "now", label: t(L, "term.n.when.now") }, { v: "d7", label: t(L, "term.n.when.d7") }];
    return (
      <div className="td-two">
        <div className="td-f2">
          <div className="td-sech"><h2>{t(L, k === "re" ? "term.n.reTitle" : "term.n.resTitle")} {!partner && <PartnerBadge />}</h2><a className="sd-chip" href={`${sendBaseUrl()}/console/${slug}`}>{t(L, "term.n.chip")}</a></div>
          <p className="sd-muted">{t(L, k === "re" ? "term.n.re.lead" : "term.n.res.lead")}</p>
          <div className="td-fills">{fills.map((f) => <div key={f} className="td-mr"><span>{t(L, `term.n.fill.${f}`)}</span><span>{t(L, `term.n.fill.${f}From`)}</span></div>)}</div>
          <div className="td-frow"><span className="sd-muted">{t(L, "term.n.when")}</span><NoticeWhen ws={slug} kind={k === "re" ? "reconfirm" : "result"} value={k === "re" ? String(when.reconfirm) : when.result} options={opts} can={write} err={t(L, "term.err.fail")} /></div>
          <div className="td-frow"><span className="sd-muted">{t(L, "term.n.via")}</span><span className="sd-muted">{t(L, "term.n.viaVal")} <a className="td-link" href={`${baseUrl()}${SEND_ROUTES.senders(slug)}`}>{t(L, "term.n.senders")}</a></span></div>
          <p className="td-tiny">{t(L, "term.n.foot")}</p>
        </div>
        <div className="td-f2">
          <div className="td-sech"><h2>{t(L, "term.n.preview")}</h2></div>
          <div className="td-card td-mail">
            <div className="td-nh"><b>{filled.subject}</b><span className="td-tiny">{sw.name}{sw.address ? ` <${sw.address}>` : ""}</span></div>
            <div className="td-nb">
              <p>{paras[0]}</p>
              {rows.length > 0 && <div className="td-math">{rows.map(([k2, v]) => <div key={k2} className="td-mr"><span>{k2}</span><span>{v}</span></div>)}</div>}
              {paras.slice(1).map((p, i) => <p key={i}>{p}</p>)}
              {k === "re" && <div className="td-nbtn"><span className="sd-btn outline">{t(L, "term.n.keep")}</span><span className="sd-btn">{t(L, "term.n.stop")}</span></div>}
            </div>
            <div className="td-nf">{company}<br />{t(L, "term.n.legal")}{k === "re" ? ` ${t(L, "term.n.noAd")}` : <> <u>{t(L, "term.n.withdraw")}</u></>}</div>
          </div>
          <p className="td-tiny">{t(L, "term.n.previewFoot")}</p>
        </div>
      </div>
    );
  };
  const tabEl = (k: (typeof TABS)[number], label: string, locked = false) => locked
    ? <span key={k} className="td-tab" role="tab" aria-selected="false" aria-disabled="true" title={t(L, "term.n.locked")}>{label}</span>
    : <Link key={k} href={href(k)} className="td-tab" role="tab" aria-selected={tab === k}>{label}</Link>;
  return (
    <div className="sd-shell td-shell">
      <aside className="td-side">
        <Link className="td-back" href={`/console/${slug}${site ? `?site=${encodeURIComponent(site.key)}` : ""}`}>{t(L, "term.d.back")}</Link>
        <nav className="td-nav">{items.map((it) => <Link key={it.id} className="td-ni" href={`/console/${slug}/i/${it.id}`} aria-current={it.id === id ? "page" : undefined}>{it.name}</Link>)}</nav>
      </aside>
      <main className="sd-content"><div className="sd-wrap td-wrap">
        <header className="sd-head"><div>
          <span className="td-eyebrow">{t(L, "term.d.eyebrow", { kind: t(L, item.template_key ? "term.kind.template" : "term.kind.custom") })}</span>
          <h1>{item.name}</h1>
          <p className="sd-sub td-lead">{t(L, item.template_key ? "term.d.lead" : "term.d.leadCustom")}</p>
        </div>
        {site && <div className="td-pick"><span className="td-site" title={t(L, "term.d.site")}><Fav src={site.icon} name={site.name} size={22} /><b>{site.name}</b>{site.domain && <span className="sd-muted">{site.domain}</span>}</span></div>}</header>
        <div className="td-banner warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></svg><div><b>{t(L, "term.draft.title")}</b>{t(L, "term.d.draftBody")}</div></div>
        <section className="td-sec first">
          <div className="td-tabs" role="tablist" aria-label={t(L, "term.d.tabsLabel")}>
            {tabEl("text", t(L, "term.d.tabText"))}
            <span className="td-tabsep" />
            <span className="td-tiny">{t(L, "term.d.tabNotice")} {!partner && <PartnerBadge />}</span>
            {tabEl("result", t(L, "term.d.tabResult"), !partner)}
            {tabEl("re", t(L, "term.d.tabRe"), !partner)}
          </div>
          {tab === "text" ? (
            <div className="td-vsplit">
              <aside className="td-vcol" aria-label={t(L, "term.ver.title")}>
                <div className="td-sech"><h2>{t(L, "term.ver.title")}</h2><span className="td-tiny">{t(L, "term.d.vcount", { n: versions.length + 1 })}</span></div>
                <div className="td-vlist" role="list">
                  <div className="td-vi" role="listitem" aria-current="true"><span className="td-vit"><b>{t(L, "term.d.vnew")}</b><span className="sd-chip memo">{t(L, "term.d.vdraft")}</span></span><small>{versions[0] ? t(L, "term.d.vbase", { ver: versions[0].version }) : t(L, "term.ed.firstVer")}</small></div>
                  {versions.map((v) => (
                    <VersionRow key={v.id} url={`${termBaseUrl()}/${encodeURIComponent(slug)}/${id}/${encodeURIComponent(v.version)}`} note={v.deploy_note}
                      T={{ view: t(L, "term.ver.view"), modal: t(L, "term.ver.modal"), layer: t(L, "term.ver.layer"), inline: t(L, "term.ver.inline"), page: t(L, "term.ver.page"), close: t(L, "term.ver.close"), memo: t(L, "term.d.vmemo", { note: "{note}" }), noMemo: t(L, "term.d.vnoMemo") }}
                      head={<><b title={t(L, "term.d.vhash", { h: hash(v.body_sha256) })}>{v.version}</b><span className={`sd-chip${v.id === liveId ? " ok" : ""}`}>{t(L, v.id === liveId ? "term.ver.live" : v.effective_on > today ? "term.ver.soon" : "term.ver.old")}</span>{showNoNotice(v, today, versions) && <span className="sd-chip memo">{t(L, "term.ver.noNotice")}</span>}</>}
                      meta={<span className="td-vim"><span className="td-by" title={`${v.by ? `${v.by} · ` : ""}${t(L, "term.d.vat", { at: day(v.published_at, L) })}`}>{v.by && <i aria-label={v.by}>{[...v.by][0]}</i>}{short(v.published_at)}</span>{canWrite && showNoNotice(v, today, versions) && noticeSchedule(v.effective_on, false, new Date()).ok && <NoticeButton ws={slug} textId={v.id} effectiveOn={v.effective_on} lang={L} T={exT} E={exE} P={pvT} hint={t(L, "term.pub.nt.msgHint")} ph={t(L, "term.pub.nt.msgPh")} Y={ad ? undefined : whyT} note={privacy ? t(L, "term.pub.nt.privacy") : undefined} />}<span className="td-vn" title={t(L, "term.ver.col.granted")}>{t(L, "term.people", { n: v.granted.toLocaleString(L === "en" ? "en-US" : "ko-KR") })}</span></span>} />
                  ))}
                </div>
                <p className="td-tiny">{t(L, "term.d.vfoot")}</p>
              </aside>
              <div className="td-vedit">
                {seed && <p className="td-tiny">{t(L, "term.ed.seeded", { ver: seed.version })}</p>}
                <TextEditor key={draft?.id ?? "new"} ws={slug} itemId={id} itemName={item.name} textId={draft?.id ?? null} initial={draft?.body ?? seed?.body ?? ""} effectiveOn={draft?.effective_on ?? ""} base={versions[0]?.version ?? null} version={draft?.version ?? null} can={canWrite} T={versions.length ? { ...edT, ph: "" } : edT} L={tbT}>
              {draft && <PublishButton ws={slug} textId={draft.id} itemName={item.name} version={draft.version} liveNote={versions[0] ? t(L, "term.pub.liveNote", { live: versions[0].version }) : null} effectiveOn={draft.effective_on} can={canWrite} consenters={items.find((x) => x.id === id)?.granted ?? 0} prior={priorVers(versions, draft.body)} ad={ad} privacy={privacy} site={site?.name ?? ctx.workspace.name} today={kstToday(new Date())} lang={L} T={pub} />}
            </TextEditor>
              </div>
            </div>
          ) : await notice(tab as "result" | "re")}
        </section>
      </div></main>
    </div>
  );
}
