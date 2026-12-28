import { formTitle } from "@/lib/form-meta";
import Link from "next/link";
import { Suspense } from "react";
import { isFormOpen, formAccess } from "@/lib/form-submit";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { db, must } from "@/lib/db";
import { baseUrl } from "@/lib/base-url";
import { contactScope, identitiesOf, labelOf } from "@/lib/console-data";
import { PER_OPTIONS, whenKo } from "@/lib/forms-data";
import ContactLink from "@/components/console/ContactLink";
import Icon from "@/components/console/Icon";
import { Late, Sk } from "@/components/console/Skeleton";
import { responseCount } from "@/lib/form-responses";
import type { ConsoleCtx } from "@/lib/console-auth";
import PerPage from "../../../../PerPage";
import FilterBar from "./FilterBar";
import TopActions from "./TopActions";
import { OpenConv, ResponsesImportButton, ResponsesImportHost, ResponsesImportMenu } from "./ImportFlow";
import { ImportEmpty } from "@/components/import/ImportWindow";
import ResponseDetail, { type Item } from "./ResponseDetail";
import { IMPORT_UNDO_MS } from "@/lib/import";
import { importResponsesText, importUndoText } from "@/lib/import-props";
import { memberAvatars } from "@/lib/avatar";
import type { Access } from "../FormShare";
import { formInstall } from "@/lib/install-status";
import { hasFeature } from "@/lib/plan-table";
import type { AvatarStackItem } from "@/components/AvatarStack";
import { t, type Locale } from "@/lib/i18n";
import { replyOf, filterParams, kstDay, matches, parseFilter, show, type FRow } from "@/lib/forms-filter";
import "@/styles/q-base.css";
import "../../../../form-list.css";
import "../../../../form.css";
import "./responses.css";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params;
  return formTitle(p.ws, p.id, "responses");
}

export const dynamic = "force-dynamic";

type Row = { id: string; answers: Record<string, unknown>; submitted_at: string; conversation_id: string | null; import_id: string | null; contact_id: string | null; contact_verified: boolean };

// 설문 응답 표(시안 FormResponses, FormResponsesFilter). 거른 조건은 주소에 남고 CSV 가 같은 파서를 쓴다.
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws, id } = await params;
  const sp = await searchParams;
  const here = `/console/${ws}/f/${id}/responses`;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(here)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = must(await db().from("forms").select("id,title,status,submit_by,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; status: string; submit_by: string; widget_id: string } | null;
  if (!f) notFound();
  if (!(await canSite(ctx, "form.response.read", f.widget_id))) notFound(); // 응답 보기 권한(CSV 포함)

  const base = `/console/${ctx.workspace.slug}/f/${f.id}`;
  const manage = (await canSite(ctx, "form.manage", f.widget_id)) && !ctx.workspace.locked_at && f.status !== "locked" && f.status !== "archived";
  // 탭과 숫자를 먼저 그린다: 숫자는 행을 읽지 않는 count, 표(응답 전부와 대화 상태)는 아래 Suspense 로 뒤에 채운다
  const total = await responseCount(f.id);
  const ms = must(await db().from("memberships").select("account_id").eq("workspace_id", ctx.workspace.id).eq("status", "active")) as { account_id: string }[];
  const accs = ms.length ? must(await db().from("accounts").select("id,avatar_animal,avatar_color").in("id", ms.map((m) => m.account_id))) as { id: string; avatar_animal: string | null; avatar_color: string | null }[] : [];
  const items = memberAvatars(accs);
  const open = isFormOpen(f);
  return (
    <div className="qe">
      <header className="qe-top">
        <div className="qe-crumb">
          <Link href={`/console/${ctx.workspace.slug}`}><Icon name="left" />{t(ctx.locale, "form.res.crumb")}</Link><span aria-hidden="true" className="qe-sub">/</span>
          <b className="qr-title">{f.title}</b>
          <span className={`qe-chip ${open ? "ok" : ""}`}>{t(ctx.locale, open ? "form.res.open" : "form.res.closed")}</span>
        </div>
        <TopActions ws={ctx.workspace.slug} wsName={ctx.workspace.name} locale={ctx.locale} formId={f.id} title={f.title} manage={manage} access={formAccess(f) as Access} members={{ items, count: ms.length }} install={await formInstall(ctx, f.widget_id)} partner={hasFeature(ctx.workspace, "form_embed")} />
      </header>
      <nav className="qe-tabs" role="tablist" aria-label={t(ctx.locale, "form.res.tabs")}>
        <Link className="qe-tab" role="tab" href={base} aria-selected="false">{t(ctx.locale, "form.res.tab.questions")}</Link>
        <Link className="qe-tab" role="tab" href={`${base}/settings`} aria-selected="false">{t(ctx.locale, "form.res.tab.settings")}</Link>
        <Link className="qe-tab" role="tab" href={here} aria-selected="true">{t(ctx.locale, "form.res.tab.responses")}<span className="qr-n qe-num">{total}</span></Link>
      </nav>
      <Suspense fallback={<TableSkeleton locale={ctx.locale} />}>
        <Table ctx={ctx} f={f} sp={sp} here={here} manage={manage} />
      </Suspense>
    </div>
  );
}

// 표 자리 스켈레톤: 도구 줄 한 줄과 행 몇 줄 회색 막대
function TableSkeleton({ locale }: { locale: Locale }) {
  return (
    <main className="qr-content" aria-busy="true">
      <span className="sr-only" role="status">{t(locale, "form.res.loading")}</span>
      <Late>
        <div style={{ display: "flex", gap: 8 }}><Sk w={240} h={32} r="8px" /><Sk w={88} h={32} r="8px" /></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 8 }}>
          {[72, 88, 64, 80, 70, 84, 60, 76].map((w, i) => <Sk key={i} w={`${w}%`} h={14} />)}
        </div>
      </Late>
    </main>
  );
}

async function Table({ ctx, f, sp, here, manage }: { ctx: ConsoleCtx; f: { id: string; title: string; widget_id: string }; sp: Record<string, string | string[] | undefined>; here: string; manage: boolean }) {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const questions = must(await db().from("form_questions").select("key,label,hidden,kind,options,position").eq("form_id", f.id).order("position")) as { key: string; label: string; hidden: boolean; kind: string; options: string[] | null }[];
  // ponytail: 응답 전부를 500건씩 읽어 메모리에서 거르고 자른다(CSV 와 같은 정렬과 판정). 수만 건이 되면 jsonb 검색과 count 로 DB 에서 센다
  const all: Row[] = [];
  for (let from = 0; ; from += 500) {
    const part = must(await db().from("form_responses").select("id,answers,submitted_at,conversation_id,import_id,contact_id,contact_verified").eq("form_id", f.id).eq("draft", false).is("locked_at", null).order("submitted_at", { ascending: false }).order("id").range(from, from + 499)) as Row[];
    all.push(...part);
    if (part.length < 500) break;
  }
  // 대화 상태는 거르기 전에 전부 필요하다. 응답이 가리키는 대화를 200개씩 읽는다.
  const convIds = [...new Set(all.flatMap((r) => (r.conversation_id ? [r.conversation_id] : [])))];
  const conv = new Map<string, { status: string; last_message_sender: string | null }>();
  for (let i = 0; i < convIds.length; i += 200) for (const c of must(await db().from("conversations").select("id,status,last_message_sender").eq("workspace_id", ctx.workspace.id).in("id", convIds.slice(i, i + 200))) as { id: string; status: string; last_message_sender: string | null }[]) conv.set(c.id, c);
  const stateCode = (cid: string | null) => { const c = cid ? conv.get(cid) : null; return !c ? "" : c.status; };
  const replyCode = (cid: string | null) => replyOf(cid ? conv.get(cid) : null);
  const stateOf = (cid: string | null) => { const code = replyCode(cid); return { code, label: code ? t(ctx.locale, `form.res.reply.${code}`) : "" }; };
  const frows: FRow[] = all.map((r) => ({ answers: r.answers ?? {}, submitted_at: r.submitted_at, state: stateCode(r.conversation_id), reply: replyCode(r.conversation_id), linked: !!r.contact_id && r.contact_verified }));
  const flt = parseFilter({ all: (k) => (Array.isArray(sp[k]) ? (sp[k] as string[]) : typeof sp[k] === "string" ? [sp[k] as string] : []), keys: () => Object.keys(sp) });
  const q = one("q").trim().toLowerCase();
  const rows = all.filter((r, i) => matches(frows[i], flt) && (!q || Object.values(r.answers ?? {}).some((v) => show(v).toLowerCase().includes(q))));
  const fOn = flt.st.length || flt.rp || flt.cu || flt.from || flt.to || Object.keys(flt.k).length || Object.keys(flt.t).length;
  const today = kstDay(new Date().toISOString());
  const per = PER_OPTIONS.includes(Number(one("per"))) ? Number(one("per")) : PER_OPTIONS[0];
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const sel = rows.findIndex((r) => r.id === one("r")); // 주소에 남은 응답이 있으면 그 응답이 있는 쪽을 연다
  const page = sel >= 0 ? Math.floor(sel / per) + 1 : Math.min(pages, Math.max(1, Math.floor(Number(one("page"))) || 1));
  const shown = rows.slice((page - 1) * per, page * per);

  // 고객 이름과 대화 상태: 보이는 쪽만 읽는다. 확인된 응답과 가져온 응답(운영자가 이어 준 것)만 고객을 보이고, 고객 범위 밖이면 이름을 숨긴다.
  const linkedId = (r: Row) => (r.contact_verified || r.import_id ? r.contact_id : null);
  const cids = [...new Set(shown.flatMap((r) => linkedId(r) ?? []))];
  const cs = await contactScope(ctx);
  const names = new Map<string, string>();
  const avatars = new Map<string, { avatar_animal: string | null; avatar_color: string | null }>();
  if (cids.length) {
    const cr = must(await db().from("contacts").select("id,name,locked_at,avatar_animal,avatar_color").eq("workspace_id", ctx.workspace.id).in("id", cids)) as { id: string; name: string | null; locked_at: string | null; avatar_animal: string | null; avatar_color: string | null }[];
    const ids = await identitiesOf(ctx, cr.map((c) => c.id));
    for (const c of cr) if (!c.locked_at && (!cs || cs.has(c.id))) { names.set(c.id, labelOf(c.name, ids.get(c.id), ctx.locale)); avatars.set(c.id, c); }
  }
  const emailKeys = new Set((must(await db().from("form_questions").select("key").eq("form_id", f.id).eq("kind", "email")) as { key: string }[]).map((k) => k.key));
  const Q = baseUrl();
  const link = (over: Record<string, string | number>) => { const n = new URLSearchParams(); for (const [k, v] of Object.entries({ q: one("q"), per, ...over })) if (v !== "" && v !== undefined) n.set(k, String(v)); for (const [k, v] of filterParams(flt)) n.append(k, v); return `${here}?${n}`; };
  // 가져온 파일 이름(응답 표의 '가져옴' 표시)과 24시간 안에 되돌릴 수 있는 가장 최근 가져오기(더 보기의 되돌리기)
  const imps = must(await db().from("imports").select("id,file_name,status,counts,applied_at").eq("workspace_id", ctx.workspace.id).eq("form_id", f.id).eq("kind", "form_responses").in("status", ["applied", "undone"]).order("applied_at", { ascending: false }).limit(50)) as { id: string; file_name: string | null; status: string; counts: Record<string, number>; applied_at: string | null }[];
  const impName = new Map(imps.map((i) => [i.id, i.file_name ?? ""]));
  const last = imps.find((i) => i.status === "applied" && i.applied_at && Date.now() - Date.parse(i.applied_at) < IMPORT_UNDO_MS);
  const inbox = `${Q}/console/${ctx.workspace.slug}/inbox?f=all&s=open,snoozed,closed&c=`;
  // 오른쪽 패널(시안 FormResponsesDetail): 지금 쪽 응답을 전부 보낸다. 쪽 끝 이전, 다음은 이웃 쪽 주소로 넘긴다
  const fullFmt = new Intl.DateTimeFormat(ctx.locale === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  const nameKey = questions.find((k) => k.kind === "name")?.key, coKey = questions.find((k) => k.key === "company" || /회사|소속/.test(k.label))?.key;
  const details: Item[] = shown.map((r) => {
    const lid = linkedId(r), cid = lid && names.has(lid) ? lid : null;
    const st = stateOf(r.conversation_id);
    return {
      id: r.id, name: (cid && names.get(cid)) || (nameKey && show(r.answers?.[nameKey])) || t(ctx.locale, "form.res.fallbackName"), company: coKey ? show(r.answers?.[coKey]) : "",
      when: whenKo(r.submitted_at, new Date(), true, ctx.locale), full: fullFmt.format(new Date(r.submitted_at)), reply: st.label, replyCode: st.code,
      contact: cid ? { id: cid, avatar: avatars.get(cid)! } : null,
      answers: questions.map((k) => { const v = show(r.answers?.[k.key]); return { key: k.key, label: k.label, hidden: k.hidden, value: v, okMail: emailKeys.has(k.key) && r.contact_verified && !!v }; }),
      imported: r.import_id ? impName.get(r.import_id) ?? "" : null, conv: r.conversation_id, openable: !!r.import_id && !r.conversation_id && !!r.contact_id,
    };
  });
  const at = (i: number) => (rows[i] ? link({ page: Math.floor(i / per) + 1, r: rows[i].id }) : null);

  // 빈 화면과 표가 같은 Host 아래에 있어야 가져온 뒤 화면이 바뀌어도 토스트가 남는다
  const host = { locale: ctx.locale, ws: ctx.workspace.slug, formId: f.id, labels: importResponsesText(ctx.locale), planHref: `${Q}/console/${ctx.workspace.slug}/settings/plan`,
    undoLabels: { ...importUndoText(ctx.locale), ask: t(ctx.locale, "import.resp.undoAsk"), keep: t(ctx.locale, "import.resp.undoKeep") } };
  const importTitle = t(ctx.locale, "import.win.responses.title");
  if (!all.length) return (
    <ResponsesImportHost {...host}>
      <main className="qr-content qr-none">
        <ImportEmpty app="form" title={t(ctx.locale, "import.resp.emptyTitle")} sub={t(ctx.locale, "import.resp.emptySub")}>
          {manage && <ResponsesImportButton label={importTitle} />}
        </ImportEmpty>
      </main>
    </ResponsesImportHost>
  );

  return (
    <ResponsesImportHost {...host}>
      <main className="qr-content">
        <form method="get" className="qr-tools">
          <label className="qf-srch"><Icon name="search" /><span className="sr-only">{t(ctx.locale, "form.res.search")}</span><input name="q" defaultValue={one("q")} placeholder={t(ctx.locale, "form.res.searchPh")} /></label>
          <input type="hidden" name="per" value={per} />
          {[...filterParams(flt)].map(([k, v], i) => <input key={i} type="hidden" name={k} value={v} />)}
          <FilterBar questions={questions.map((k) => ({ key: k.key, label: k.label, kind: k.kind, hidden: k.hidden, options: k.options ?? [] }))} rows={frows} today={today} locale={ctx.locale} />
          <span className="qr-end" />
          <a className="qe-btn outline qr-csv" href={`${here}/csv?${new URLSearchParams([...(one("q") ? [["q", one("q")]] : []), ...filterParams(flt)])}`} download><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>{t(ctx.locale, "form.res.csv")} <span className="qf-num">({rows.length})</span></a>
          {manage && <ResponsesImportMenu text={{ more: t(ctx.locale, "import.place.more"), import: importTitle, undo: t(ctx.locale, "import.resp.undoMenu") }} undo={last && { id: last.id, n: last.counts.responses ?? 0 }} />}
        </form>
        <div className="qr-tw">
          <table className="qr-tb">
            <thead><tr>
              <th>{t(ctx.locale, "form.res.col.submitted")}</th>
              {questions.map((k) => <th key={k.key} className={k.hidden ? "hidc" : undefined}>{k.hidden && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-label={t(ctx.locale, "form.res.col.hidden")} role="img"><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.4 0 10 7 10 7a18 18 0 0 1-2.16 3.19M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2" /><path d="m2 2 20 20" /></svg>}{k.label || k.key}<span className="mono">{k.key}</span></th>)}
              <th title={t(ctx.locale, "form.res.col.customerTip")}>{t(ctx.locale, "form.res.col.customer")}</th>
              <th>{t(ctx.locale, "form.res.col.conv")}</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => {
                const name = linkedId(r) ? names.get(r.contact_id!) : null;
                const st = stateOf(r.conversation_id);
                return (
                  <tr key={r.id} data-r={r.id} tabIndex={0} className={r.id === one("r") ? "sel" : undefined} aria-selected={r.id === one("r") ? true : undefined}>
                    <td className="qf-num dim">{whenKo(r.submitted_at, new Date(), true, ctx.locale)}{r.import_id && <span className="imc" title={t(ctx.locale, "form.res.importedFrom", { file: impName.get(r.import_id) ?? "" })}>{t(ctx.locale, "form.res.imported")}</span>}</td>
                    {questions.map((k) => {
                      const v = show(r.answers?.[k.key]);
                      const okMail = emailKeys.has(k.key) && r.contact_verified && !!v;
                      return (
                        <td key={k.key} className={v.length > 40 ? "msg" : undefined}>
                          {!v ? <span className="dim">-</span> : v.length > 40 ? <span>{v}</span> : v}
                          {okMail && (
                            <span className="okm" role="img" tabIndex={0} aria-label={t(ctx.locale, "form.res.verified")} aria-describedby={`okm-${r.id}`}>
                              <span className="tip" role="tooltip" id={`okm-${r.id}`}>{t(ctx.locale, "form.res.verifiedMail")}</span><Icon name="check" />
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td>{name && r.contact_id ? <span className="cu"><ContactLink ws={ctx.workspace.slug} id={r.contact_id} locale={ctx.locale} origin={Q}>{name}</ContactLink></span> : <span className="dim">-</span>}</td>
                    <td>{r.import_id && !r.conversation_id ? (r.contact_id ? <OpenConv locale={ctx.locale} ws={ctx.workspace.slug} responseId={r.id} inbox={inbox} /> : <span className="dim">-</span>) : r.conversation_id ? <a className={`cv ${st.label ? st.code : "end"}`} aria-label={st.label ? t(ctx.locale, "form.res.viewConvLabel", { state: st.label }) : t(ctx.locale, "form.res.viewConv")} title={st.code === "end" || st.code === "done" ? t(ctx.locale, `form.res.tip.${st.code}`) : undefined} href={`${Q}/console/${ctx.workspace.slug}/inbox?f=all&s=open,snoozed,closed&c=${r.conversation_id}`}><i />{st.label || t(ctx.locale, "form.res.viewConv")}<Icon name="arrowUpRight" /></a> : <span className="dim">-</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="qf-empty">{t(ctx.locale, q || fOn ? "form.res.emptyFiltered" : "form.res.empty")}</p>}
        </div>
        <nav className="qf-foot" aria-label={t(ctx.locale, "form.res.pageNav")}>
          <span className="qf-num">{rows.length ? `${t(ctx.locale, "form.res.range", { total: rows.length, from: (page - 1) * per + 1, to: (page - 1) * per + shown.length })}${rows.length !== all.length ? t(ctx.locale, "form.res.rangeAll", { all: all.length }) : ""}` : t(ctx.locale, "form.res.none")}</span>
          <div className="qf-pg">
            {page > 1 ? <Link className="qf-pb" aria-label={t(ctx.locale, "form.res.prev")} href={link({ page: page - 1 })}><Icon name="left" /></Link> : <span className="qf-pb" aria-label={t(ctx.locale, "form.res.prev")} aria-disabled="true"><Icon name="left" /></span>}
            {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, a) => (
              <span key={n} style={{ display: "contents" }}>{i > 0 && n - a[i - 1] > 1 && <span className="qf-gap">…</span>}
                <Link className="qf-pb qf-num" href={link({ page: n })} aria-current={n === page ? "page" : undefined}>{n}</Link></span>
            ))}
            {page < pages ? <Link className="qf-pb" aria-label={t(ctx.locale, "form.res.next")} href={link({ page: page + 1 })}><Icon name="link" /></Link> : <span className="qf-pb" aria-label={t(ctx.locale, "form.res.next")} aria-disabled="true"><Icon name="link" /></span>}
          </div>
          <PerPage per={per} options={PER_OPTIONS} locale={ctx.locale} />
        </nav>
      </main>
      <ResponseDetail ws={ctx.workspace.slug} items={details} offset={(page - 1) * per} total={rows.length} selected={sel >= 0 ? one("r") : null} prevHref={at((page - 1) * per - 1)} nextHref={at(page * per)} inbox={inbox} origin={Q} locale={ctx.locale} />
    </ResponsesImportHost>
  );
}
