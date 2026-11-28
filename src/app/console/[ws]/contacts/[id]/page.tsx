import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/console-auth";
import { contactDetail, membersOf, mergeCandidates } from "@/lib/console-data";
import { contactOverview, fmtDuration, type Activity, type ConvCard } from "@/lib/crm-data";
import { db } from "@/lib/db";
import ContactEditor from "@/components/console/ContactEditor";
import MergeButton from "@/components/console/MergeButton";
import { deviceLabel } from "@/components/console/ContactPanel";
import { fmtFull, fmtShort, initial } from "@/components/console/fmt";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "진행 중", snoozed: "보류", closed: "종료" };
const TABS = [["overview", "개요"], ["convs", "문의"], ["activity", "활동"]] as const;
const ACT_ICON: Record<Activity["kind"], React.ComponentProps<typeof Icon>["name"]> = {
  start: "message", reply: "message", notice: "mail", status: "check", assign: "user", identity: "user", merge: "user", edit: "pencil",
};
const watching = (d: { panel_open: boolean; last_active_at: string | null }) => d.panel_open && !!d.last_active_at && Date.now() - Date.parse(d.last_active_at) < 45_000;

// 고객 상세: 왼쪽 프로필과 고객 정보, 오른쪽 개요/문의/활동
export default async function ContactPage({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ tab?: string; edit?: string }> }) {
  const { ws, id } = await params;
  const { tab: tabParam, edit } = await searchParams;
  const tab = TABS.some(([k]) => k === tabParam) ? tabParam! : "overview";
  const ctx = await requireAccount(ws, `/console/${ws}/contacts/${id}`);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">고객을 볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.</div></div>;
  const m = await db().from("contacts").select("merged_into").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (m.data?.merged_into) redirect(`/console/${ws}/contacts/${m.data.merged_into}`);

  const [contact, cands, members] = await Promise.all([contactDetail(ctx, id), mergeCandidates(ctx, id), membersOf(ctx)]);
  if (!contact) return <div className="q-card q-shell"><div className="q-empty-page">고객을 찾을 수 없어요.</div></div>;
  const nameOf = (aid: string | null) => { if (!aid) return null; const x = members.find((y) => y.id === aid); return x?.name ?? x?.email ?? "멤버"; };
  const ov = await contactOverview(ctx, id, nameOf);
  const base = `/console/${ws}/contacts/${id}`;
  const editing = edit === "1" && ctx.can("contact.edit");
  const inboxHref = (c: ConvCard | { id: string; status: string }) => `/console/${ws}/inbox?f=all&s=${c.status}&c=${c.id}`;
  const open = ov.cards.find((c) => c.status === "open");
  const live = contact.devices.some(watching);
  const email = contact.identities.filter((i) => i.kind === "email");
  const phone = contact.identities.filter((i) => i.kind !== "email");

  const Ident = ({ list }: { list: typeof contact.identities }) => list.length ? (
    <>{list.map((i, n) => <span key={n} className="q-ident">{i.display}{i.verified_at && <span className="q-ok-mark" aria-label="확인됨"><Icon name="check" /></span>}</span>)}</>
  ) : <span className="q-none">없음</span>;
  const Row = ({ icon, label, children }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; children: React.ReactNode }) => (
    <div className="q-ckv"><span className="ic" aria-hidden="true"><Icon name={icon} /></span><dt>{label}</dt><dd>{children}</dd></div>
  );
  const ConvList = ({ items }: { items: ConvCard[] }) => items.length === 0 ? <p className="q-empty">문의가 없어요</p> : (
    <div className="q-clist">
      {items.map((c) => (
        <Link key={c.id} href={inboxHref(c)} className="q-citem">
          <span className={`q-cst${c.status === "open" ? " on" : ""}`} aria-label={STATUS[c.status] ?? c.status} />
          <span className="q-cm">
            <span className="q-ct"><b>{c.title}</b><time dateTime={c.at} title={fmtFull(c.at)}>{fmtShort(c.at)}</time></span>
            {c.preview && <span className="q-cp">{c.previewMine ? "멤버: " : ""}{c.preview}</span>}
            <span className="q-cf">
              {c.site && <span className="q-site"><SiteIcon src={c.site.favicon} name={c.site.name} />{c.site.name}</span>}
              <span>{STATUS[c.status] ?? c.status} · {c.assignee ?? "담당자 없음"}</span>
              <span>메시지 {c.messages}</span>
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
  const Feed = ({ items }: { items: Activity[] }) => items.length === 0 ? <p className="q-empty">활동이 없어요</p> : (
    <ol className="q-feed">
      {items.map((a, i) => (
        <li key={i} className={`q-ev ${a.kind}`}>
          <span className="dot" aria-hidden="true"><Icon name={ACT_ICON[a.kind]} /></span>
          <p>{a.text}{a.sub && <em> {a.sub}</em>}</p>
          <time dateTime={a.at} title={fmtFull(a.at)}>{fmtShort(a.at)}</time>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="q-card q-shell q-cdetail">
      <header className="q-cd-top">
        <Link href={`/console/${ws}/contacts`} className="q-btn ghost icon" aria-label="고객 목록"><Icon name="chevronLeft" /></Link>
        <Link href={`/console/${ws}/contacts`} className="q-muted">고객</Link><span className="q-muted" aria-hidden="true">/</span>
        <h1>{contact.label}</h1>
        {live && <span className="q-chip success dot">보는 중</span>}
        <span className="end">
          {ctx.can("contact.edit") && <Link href={`${base}?edit=1#contact-edit`} className="q-btn outline"><Icon name="pencil" />메모 쓰기</Link>}
          {open && <Link href={inboxHref(open)} className="q-btn">진행 중 문의 열기</Link>}
        </span>
      </header>

      <div className="q-cd-body">
        <aside className="q-cd-side" aria-label="고객 정보">
          <div className="q-cd-prof">
            <span className="q-av xl" aria-hidden="true">{initial(contact.label)}</span>
            <div><strong>{contact.label}</strong><small>처음 방문 {fmtShort(ov.firstSeen(contact.created_at))} · 문의 {ov.kpi.total}건</small></div>
            <div className="q-chips"><span className="q-chip brand">{contact.source === "channeltalk" ? "채널톡" : "위젯"}</span>{contact.external_id && <span className="q-chip">회원</span>}</div>
          </div>

          <section>
            <h2 className="q-cd-h">고객 정보{ctx.can("contact.edit") && <Link href={editing ? base : `${base}?edit=1#contact-edit`} className="q-link">{editing ? "닫기" : "편집"}</Link>}</h2>
            <dl className="q-ckvs">
              <Row icon="user" label="이름">{contact.name ?? <span className="q-none">없음</span>}</Row>
              <Row icon="mail" label="이메일"><Ident list={email} /></Row>
              <Row icon="phone" label="휴대폰"><Ident list={phone} /></Row>
              <Row icon="hash" label="회원 ID">{contact.external_id ?? <span className="q-none">없음</span>}</Row>
              <Row icon="clock" label="최근 접속">{contact.last_seen_at ? fmtShort(contact.last_seen_at) : <span className="q-none">없음</span>}</Row>
              <Row icon="globe" label="사이트">{ov.sites.length ? ov.sites.map((s) => <span key={s.id} className="q-site"><SiteIcon src={s.favicon} name={s.name} />{s.name}</span>) : <span className="q-none">없음</span>}</Row>
              <Row icon="link" label="첫 방문 페이지"><span title={ov.firstPage ?? undefined}>{ov.firstPage ?? <span className="q-none">없음</span>}</span></Row>
            </dl>
            {!ctx.can("contact.pii.read") && contact.identities.length > 0 && <p className="q-muted">연락처 일부를 가렸어요.</p>}
          </section>

          <section id="contact-edit" className="q-cd-memo">
            {editing ? <ContactEditor ws={ws} contactId={contact.id} name={contact.name} memo={contact.memo} canEdit /> : (
              <>
                <h3>고객 메모</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{contact.memo || <span className="q-none">없음</span>}</p>
              </>
            )}
          </section>

          <section>
            <h2 className="q-cd-h">기기 {contact.devices.length || ""}</h2>
            {contact.devices.length === 0 ? <p className="q-none">없음</p> : contact.devices.map((d) => (
              <div key={d.id} className="q-cd-dev"><span>{deviceLabel(d.user_agent)}</span>{watching(d) ? <span className="q-chip success dot">보는 중</span> : <span className="q-muted q-num">{fmtShort(d.last_active_at)}</span>}</div>
            ))}
          </section>
        </aside>

        <section className="q-cd-main" aria-label="고객 기록">
          <nav className="q-tabs q-cd-tabs" aria-label="보기">
            {TABS.map(([k, l]) => (
              <Link key={k} href={k === "overview" ? base : `${base}?tab=${k}`} className="q-tab" aria-current={tab === k ? "page" : undefined}>
                {l}{k === "convs" && <span className="q-muted q-num">{ov.kpi.total}</span>}
              </Link>
            ))}
          </nav>
          <div className="q-cd-pane">
            {tab === "overview" && <>
              {cands.length > 0 && (
                <div className="q-cd-dup" role="note">
                  <b>같은 고객 후보 {cands.length}명</b>
                  {cands.map((c) => (
                    <div key={c.contact_id} className="q-cd-duprow">
                      <Link href={`/console/${ws}/contacts/${c.contact_id}`}>{c.name ?? c.value}</Link>
                      <span className="q-muted">같은 {c.kind === "email" ? "이메일" : "휴대폰"} {c.value}</span>
                      {ctx.can("contact.merge") ? <MergeButton ws={ws} from={c.contact_id} into={contact.id} /> : null}
                    </div>
                  ))}
                  {ctx.can("contact.merge") && <span className="q-muted">합치면 되돌릴 수 없어요.</span>}
                </div>
              )}

              <div className="q-kpis">
                <div className="q-kpi"><small>문의</small><b>{ov.kpi.total}건</b><span>진행 중 {ov.kpi.open} · 종료 {ov.kpi.closed}</span></div>
                <div className="q-kpi"><small>평균 첫 응답</small><b>{ov.kpi.firstReplyMs !== null ? fmtDuration(ov.kpi.firstReplyMs) : "없음"}</b><span>{ov.kpi.replied ? `답한 문의 ${ov.kpi.replied}건` : "답한 문의 없음"}</span></div>
                <div className="q-kpi"><small>최근 문의</small><b>{ov.kpi.lastConv ? fmtShort(ov.kpi.lastConv.at) : "없음"}</b><span>{ov.kpi.lastConv?.site?.name ?? " "}</span></div>
                <div className="q-kpi"><small>메일 알림</small><b>{ov.kpi.notices}회</b><span>{ov.kpi.lastNotice ? `마지막 ${fmtShort(ov.kpi.lastNotice)}` : " "}</span></div>
              </div>

              <div className="q-cd-two">
                <div>
                  <div className="q-cd-h2">문의<Link href={`${base}?tab=convs`} className="q-link">전체 {ov.cards.length}건</Link></div>
                  <ConvList items={ov.cards.slice(0, 5)} />
                </div>
                <div>
                  <div className="q-cd-h2">최근 활동<Link href={`${base}?tab=activity`} className="q-link">활동 전체</Link></div>
                  <Feed items={ov.activity.slice(0, 6)} />
                </div>
              </div>
            </>}
            {tab === "convs" && <ConvList items={ov.cards} />}
            {tab === "activity" && <Feed items={ov.activity} />}
          </div>
        </section>
      </div>
    </div>
  );
}
