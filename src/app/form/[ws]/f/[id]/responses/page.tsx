import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { db, must } from "@/lib/db";
import { baseUrl } from "@/lib/base-url";
import { contactScope, identitiesOf, labelOf } from "@/lib/console-data";
import { PER_OPTIONS, whenKo } from "@/lib/forms-data";
import ContactLink from "@/components/console/ContactLink";
import Icon from "@/components/console/Icon";
import PerPage from "../../../../PerPage";
import "@/styles/q-base.css";
import "../../../../form-list.css";
import "../../../../form.css";
import "./responses.css";

export const dynamic = "force-dynamic";

type Row = { id: string; answers: Record<string, unknown>; submitted_at: string; conversation_id: string | null; contact_id: string | null; contact_verified: boolean };
const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));

// 설문 응답 표(시안 FormResponses). 필터 칩과 CSV 는 다른 티켓이다.
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws, id } = await params;
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const here = `/${ws}/f/${id}/responses`;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(here)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = must(await db().from("forms").select("id,title,status,submit_by,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; status: string; submit_by: string; widget_id: string } | null;
  if (!f) notFound();
  const readable = (await canSite(ctx, "conversation.read.all", f.widget_id)) || (await canSite(ctx, "conversation.read.assigned", f.widget_id));
  if (!readable) notFound();

  const questions = must(await db().from("form_questions").select("key,label,hidden,position").eq("form_id", f.id).order("position")) as { key: string; label: string; hidden: boolean }[];
  // ponytail: 응답 전부를 읽어 메모리에서 거르고 자른다(상한 2000). 수천 건이 되면 jsonb 검색과 range 로 DB 에서 자른다
  const all = must(await db().from("form_responses").select("id,answers,submitted_at,conversation_id,contact_id,contact_verified").eq("form_id", f.id).eq("draft", false).order("submitted_at", { ascending: false }).limit(2000)) as Row[];
  const q = one("q").trim().toLowerCase();
  const rows = q ? all.filter((r) => Object.values(r.answers ?? {}).some((v) => show(v).toLowerCase().includes(q))) : all;
  const per = PER_OPTIONS.includes(Number(one("per"))) ? Number(one("per")) : PER_OPTIONS[0];
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(one("page"))) || 1));
  const shown = rows.slice((page - 1) * per, page * per);

  // 고객 이름과 대화 상태: 보이는 쪽만 읽는다. 고객은 확인된 응답에만 이어져 있고, 고객 범위 밖이면 이름을 숨긴다.
  const cids = [...new Set(shown.flatMap((r) => (r.contact_id && r.contact_verified ? [r.contact_id] : [])))];
  const cs = await contactScope(ctx);
  const names = new Map<string, string>();
  if (cids.length) {
    const cr = must(await db().from("contacts").select("id,name,locked_at").eq("workspace_id", ctx.workspace.id).in("id", cids)) as { id: string; name: string | null; locked_at: string | null }[];
    const ids = await identitiesOf(ctx, cr.map((c) => c.id));
    for (const c of cr) if (!c.locked_at && (!cs || cs.has(c.id))) names.set(c.id, labelOf(c.name, ids.get(c.id), ctx.locale));
  }
  const convIds = shown.flatMap((r) => (r.conversation_id ? [r.conversation_id] : []));
  const conv = new Map<string, { status: string; last_message_sender: string | null }>();
  if (convIds.length) for (const c of must(await db().from("conversations").select("id,status,last_message_sender").eq("workspace_id", ctx.workspace.id).in("id", convIds)) as { id: string; status: string; last_message_sender: string | null }[]) conv.set(c.id, c);
  const stateOf = (cid: string | null) => { const c = cid ? conv.get(cid) : null; return !c ? "" : c.status === "closed" ? "종료" : c.status === "snoozed" ? "보류" : c.last_message_sender === "contact" ? "답장 대기" : "진행 중"; };

  const emailKeys = new Set((must(await db().from("form_questions").select("key").eq("form_id", f.id).eq("kind", "email")) as { key: string }[]).map((k) => k.key));
  const Q = baseUrl();
  const link = (over: Record<string, string | number>) => { const n = new URLSearchParams(); for (const [k, v] of Object.entries({ q: one("q"), per, ...over })) if (v !== "" && v !== undefined) n.set(k, String(v)); return `${here}?${n}`; };
  const base = `/${ctx.workspace.slug}/f/${f.id}`;
  const open = f.status === "open" && f.submit_by !== "private";

  return (
    <div className="qe">
      <header className="qe-top">
        <div className="qe-crumb">
          <Link href={`/${ctx.workspace.slug}`}><Icon name="left" />설문</Link><span aria-hidden="true" className="qe-sub">/</span>
          <b className="qr-title">{f.title}</b>
          <span className={`qe-chip ${open ? "ok" : ""}`}>{open ? "공개 중" : "비공개"}</span>
        </div>
      </header>
      <nav className="qe-tabs" role="tablist" aria-label="설문 편집">
        <Link className="qe-tab" role="tab" href={base} aria-selected="false">질문</Link>
        <Link className="qe-tab" role="tab" href={`${base}/settings`} aria-selected="false">설정</Link>
        <Link className="qe-tab" role="tab" href={here} aria-selected="true">응답<span className="qr-n qe-num">{all.length}</span></Link>
      </nav>
      <main className="qr-content">
        <form method="get" className="qr-tools">
          <label className="qf-srch"><Icon name="search" /><span className="sr-only">응답 검색</span><input name="q" defaultValue={one("q")} placeholder="답변 전체에서 검색" /></label>
          <input type="hidden" name="per" value={per} />
          <div className="qr-chips" role="group" aria-label="필터" />
        </form>
        <div className="qr-tw">
          <table className="qr-tb">
            <thead><tr>
              <th>제출</th>
              {questions.map((k) => <th key={k.key} className={k.hidden ? "hidc" : undefined}>{k.hidden && <Icon name="lock" />}{k.label || k.key}<span className="mono">{k.key}</span></th>)}
              <th title="회원 ID나 인증한 연락처로 확인된 응답은 quiry 고객에 이어져요. 이름에 올리면 요약 카드, 누르면 고객 상세">quiry 고객</th>
              <th>대화</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => {
                const name = r.contact_id && r.contact_verified ? names.get(r.contact_id) : null;
                const st = stateOf(r.conversation_id);
                return (
                  <tr key={r.id}>
                    <td className="qf-num dim">{whenKo(r.submitted_at)}</td>
                    {questions.map((k) => {
                      const v = show(r.answers?.[k.key]);
                      const okMail = emailKeys.has(k.key) && r.contact_verified && !!v;
                      return (
                        <td key={k.key} className={v.length > 40 ? "msg" : undefined}>
                          {!v ? <span className="dim">-</span> : v.length > 40 ? <span>{v}</span> : v}
                          {okMail && (
                            <span className="okm" role="img" tabIndex={0} aria-label="확인됨" aria-describedby={`okm-${r.id}`}>
                              <span className="tip" role="tooltip" id={`okm-${r.id}`}>확인 코드로 확인한 이메일</span><Icon name="check" />
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td>{name && r.contact_id ? <span className="cu"><ContactLink ws={ctx.workspace.slug} id={r.contact_id} locale={ctx.locale} origin={Q}>{name}</ContactLink></span> : <span className="dim">-</span>}</td>
                    <td>{r.conversation_id ? <>{st && <span className="st">{st}</span>}<a className="go" href={`${Q}/console/${ctx.workspace.slug}/inbox?f=all&s=open,snoozed,closed&c=${r.conversation_id}`}>대화 보기<Icon name="arrowUpRight" /></a></> : <span className="dim">-</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="qf-empty">{q ? "조건에 맞는 응답이 없어요." : "아직 받은 응답이 없어요."}</p>}
        </div>
        <nav className="qf-foot" aria-label="응답 페이지">
          <span className="qf-num">{rows.length ? `${rows.length}개 중 ${(page - 1) * per + 1}-${(page - 1) * per + shown.length}` : "0개"}</span>
          <div className="qf-pg">
            {page > 1 ? <Link className="qf-pb" aria-label="이전 페이지" href={link({ page: page - 1 })}><Icon name="left" /></Link> : <span className="qf-pb" aria-label="이전 페이지" aria-disabled="true"><Icon name="left" /></span>}
            {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, a) => (
              <span key={n} style={{ display: "contents" }}>{i > 0 && n - a[i - 1] > 1 && <span className="qf-gap">…</span>}
                <Link className="qf-pb qf-num" href={link({ page: n })} aria-current={n === page ? "page" : undefined}>{n}</Link></span>
            ))}
            {page < pages ? <Link className="qf-pb" aria-label="다음 페이지" href={link({ page: page + 1 })}><Icon name="link" /></Link> : <span className="qf-pb" aria-label="다음 페이지" aria-disabled="true"><Icon name="link" /></span>}
          </div>
          <PerPage per={per} options={PER_OPTIONS} />
        </nav>
      </main>
    </div>
  );
}
