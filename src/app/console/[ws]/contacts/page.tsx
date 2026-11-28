import { Suspense } from "react";
import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import { membersOf } from "@/lib/console-data";
import { contactsIndex, savedSearches, sitesOf, VIEWS, fmtDuration, type ContactQuery } from "@/lib/crm-data";
import { fmtShort, initial } from "@/components/console/fmt";
import Icon from "@/components/console/Icon";
import SiteIcon from "@/components/console/SiteIcon";
import { ContactsBodySkeleton } from "@/components/console/Skeleton";
import AutoForm from "@/components/console/crm/AutoForm";
import { deleteSearch, saveSearch } from "./actions";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

const STATUS: [string, string][] = [["open", "진행 중"], ["waiting", "답변 대기"], ["snoozed", "보류"], ["closed", "종료"], ["none", "문의 없음"]];
const SEEN: [string, string][] = [["", "전체"], ["today", "오늘"], ["7d", "7일 이내"], ["30d", "30일 이내"]];
const FIRST: [string, string][] = [["", "전체"], ["7d", "7일 이내"], ["30d", "30일 이내"], ["90d", "90일 이내"]];
const CONTACT: [string, string][] = [["email", "이메일 있음"], ["phone", "휴대폰 있음"], ["verified", "확인됨"]];
const SRC: [string, string][] = [["widget", "위젯"], ["channeltalk", "채널톡"]];
const SORT: [string, string][] = [["seen", "최근 접속순"], ["conv", "최근 문의순"], ["first", "처음 방문순"], ["name", "이름순"]];
const MULTI = ["site", "st", "who", "ct", "src"] as const;

// 고객 목록: 왼쪽 검색과 필터, 오른쪽 결과
export default async function Contacts({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/contacts`);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">고객을 볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.</div></div>;

  return (
    <Suspense key={JSON.stringify(sp)} fallback={<ContactsFallback />}>
      <ContactsBody ws={ws} sp={sp} ctx={ctx} />
    </Suspense>
  );
}

// 조회 중에는 표 몸통만 스켈레톤으로 둔다(필터 열은 조회 결과가 있어야 그려진다)
function ContactsFallback() {
  return (
    <div className="q-card q-shell q-crm">
      <aside className="q-fside" aria-hidden="true" />
      <section className="q-res" aria-label="고객 목록"><header className="q-res-head"><h1>고객</h1></header><ContactsBodySkeleton /></section>
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof requireAccount>>;
async function ContactsBody({ ws, sp, ctx }: { ws: string; sp: SP; ctx: Ctx }) {
  const f: ContactQuery = {
    q: one(sp.q), sites: list(sp.site), status: list(sp.st), who: list(sp.who), seen: one(sp.seen), contact: list(sp.ct), src: list(sp.src),
    first: one(sp.first), view: one(sp.view) ?? "all", sort: one(sp.sort) ?? "seen",
  };
  const [{ rows, total, matched, viewCounts, facet }, sites, members, saved] = await Promise.all([contactsIndex(ctx, f), sitesOf(ctx), membersOf(ctx), savedSearches(ctx)]);
  const siteOf = new Map(sites.map((s) => [s.id, s]));
  const nameOf = (id: string) => { const m = members.find((x) => x.id === id); return m?.name ?? m?.email ?? "멤버"; };
  const base = `/console/${ws}/contacts`;

  // 현재 조건에서 값 하나를 빼거나 바꾼 주소
  const href = (patch: Record<string, string | string[] | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string[]> = {
      q: list(sp.q), site: f.sites!, st: f.status!, who: f.who!, seen: list(sp.seen), ct: f.contact!, src: f.src!, first: list(sp.first),
      view: f.view === "all" ? [] : [f.view!], sort: f.sort === "seen" ? [] : [f.sort!],
    };
    for (const [k, v] of Object.entries(patch)) cur[k] = v === null ? [] : Array.isArray(v) ? v : [v];
    for (const [k, vs] of Object.entries(cur)) vs.forEach((v) => p.append(k, v));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const without = (k: (typeof MULTI)[number], v: string) => href({ [k]: list(sp[k]).filter((x) => x !== v) });

  const chips: { label: string; to: string }[] = [
    ...(f.q ? [{ label: `검색: ${f.q}`, to: href({ q: null }) }] : []),
    ...f.sites!.map((v) => ({ label: `사이트: ${siteOf.get(v)?.name ?? "알 수 없음"}`, to: without("site", v) })),
    ...f.status!.map((v) => ({ label: STATUS.find(([k]) => k === v)?.[1] ?? v, to: without("st", v) })),
    ...f.who!.map((v) => ({ label: `담당자: ${nameOf(v)}`, to: without("who", v) })),
    ...(f.seen ? [{ label: `최근 접속 ${SEEN.find(([k]) => k === f.seen)?.[1] ?? ""}`, to: href({ seen: null }) }] : []),
    ...f.contact!.map((v) => ({ label: CONTACT.find(([k]) => k === v)?.[1] ?? v, to: without("ct", v) })),
    ...f.src!.map((v) => ({ label: `유입: ${SRC.find(([k]) => k === v)?.[1] ?? v}`, to: without("src", v) })),
    ...(f.first ? [{ label: `처음 방문 ${FIRST.find(([k]) => k === f.first)?.[1] ?? ""}`, to: href({ first: null }) }] : []),
  ];

  const Check = ({ name, value, label, n, checked, icon }: { name: string; value: string; label: string; n?: number; checked: boolean; icon?: React.ReactNode }) => (
    <label className="q-check q-fopt"><input type="checkbox" name={name} value={value} defaultChecked={checked} />{icon}<span className="t">{label}</span>{n !== undefined && <span className="n">{n}</span>}</label>
  );
  const Radio = ({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) => (
    <label className="q-check q-fopt"><input type="radio" name={name} value={value} defaultChecked={checked} /><span className="t">{label}</span></label>
  );
  const Sec = ({ title, count, open, children }: { title: string; count?: number; open?: boolean; children: React.ReactNode }) => (
    <details className="q-fsec" open={open || !!count}>
      <summary>{title}{count ? <span className="cnt">{count}개 선택</span> : null}<Icon name="chevronDown" /></summary>
      <div className="q-fopts">{children}</div>
    </details>
  );

  return (
    <div className="q-card q-shell q-crm">
      <AutoForm action={base} className="q-fside">
        {f.view !== "all" && <input type="hidden" name="view" value={f.view} />}
        {f.sort !== "seen" && <input type="hidden" name="sort" value={f.sort} />}
        <div className="q-fsearch">
          <label className="q-search">
            <Icon name="search" />
            <span className="sr-only">고객 검색</span>
            <input type="search" name="q" defaultValue={f.q ?? ""} placeholder={ctx.can("contact.pii.read") ? "이름, 이메일, 휴대폰, 문의 내용" : "이름, 문의 내용"} />
          </label>
        </div>
        <div className="q-fbody">
          <Sec title="사이트" count={f.sites!.length} open>
            {sites.map((s) => <Check key={s.id} name="site" value={s.id} label={s.name} checked={f.sites!.includes(s.id)} n={facet("sites", (r) => r.sites.includes(s.id))} icon={<SiteIcon src={s.favicon} name={s.name} />} />)}
          </Sec>
          <Sec title="문의 상태" count={f.status!.length} open>
            {STATUS.map(([k, l]) => <Check key={k} name="st" value={k} label={l} checked={f.status!.includes(k)}
              n={facet("status", (r) => k === "open" ? r.open > 0 : k === "waiting" ? !!r.waitingSince : k === "snoozed" ? r.snoozed > 0 : k === "closed" ? r.total > 0 && r.open + r.snoozed === 0 : r.total === 0)} />)}
          </Sec>
          {members.length > 0 && (
            <Sec title="담당자" count={f.who!.length}>
              {members.map((m) => <Check key={m.id} name="who" value={m.id} label={m.name ?? m.email} checked={f.who!.includes(m.id)} n={facet("who", (r) => r.assignees.includes(m.id))} />)}
            </Sec>
          )}
          <Sec title="최근 접속" count={f.seen ? 1 : 0}>
            {SEEN.map(([k, l]) => <Radio key={k} name="seen" value={k} label={l} checked={(f.seen ?? "") === k} />)}
          </Sec>
          <Sec title="연락처" count={f.contact!.length}>
            {CONTACT.map(([k, l]) => <Check key={k} name="ct" value={k} label={l} checked={f.contact!.includes(k)}
              n={facet("contact", (r) => k === "email" ? r.identities.some((i) => i.kind === "email") : k === "phone" ? r.identities.some((i) => i.kind !== "email") : r.identities.some((i) => !!i.verified_at))} />)}
          </Sec>
          <Sec title="유입" count={f.src!.length}>
            {SRC.map(([k, l]) => <Check key={k} name="src" value={k} label={l} checked={f.src!.includes(k)} n={facet("src", (r) => (r.source === "channeltalk" ? "channeltalk" : "widget") === k)} />)}
          </Sec>
          <Sec title="처음 방문" count={f.first ? 1 : 0}>
            {FIRST.map(([k, l]) => <Radio key={k} name="first" value={k} label={l} checked={(f.first ?? "") === k} />)}
          </Sec>
        </div>
        <div className="q-ffoot">
          <Link className="q-btn outline" href={base}>초기화</Link>
          {saved ? <button className="q-btn outline" formAction={saveSearch.bind(null, ws, chips.map((c) => c.label).join(", ") || "전체 고객")}>검색 저장</button> : <button className="q-btn">검색</button>}
        </div>
      </AutoForm>

      <section className="q-res" aria-label="고객 목록">
        <header className="q-res-head">
          <h1>고객</h1>
          <span className="q-muted q-num">{matched === total ? `${total}명` : `${matched}명 / 전체 ${total}명`}</span>
          <AutoForm action={base} className="end">
            {Object.entries(sp).filter(([k]) => k !== "sort").flatMap(([k, v]) => list(v).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />))}
            <label className="sr-only" htmlFor="crm-sort">정렬</label>
            <select id="crm-sort" name="sort" className="q-input sm" defaultValue={f.sort}>{SORT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <noscript><button className="q-btn outline">정렬</button></noscript>
          </AutoForm>
        </header>
        <nav className="q-spots" aria-label="빠른 보기">
          {VIEWS.map(([k, l]) => (
            <Link key={k} href={href({ view: k === "all" ? null : k })} className="q-spot" aria-current={f.view === k ? "page" : undefined}>{l} <b>{viewCounts[k] ?? 0}</b></Link>
          ))}
        </nav>
        {saved && saved.length > 0 && (
          <div className="q-active" aria-label="저장한 검색">
            저장한 검색
            {saved.map((x) => (
              <span key={x.id} className="q-pill">
                <Link href={x.query ? `${base}?${x.query}` : base}>{x.name}</Link>
                <form action={deleteSearch.bind(null, ws, x.id)}><button className="q-pill-x" aria-label={`${x.name} 삭제`}><Icon name="x" /></button></form>
              </span>
            ))}
          </div>
        )}
        {chips.length > 0 && (
          <div className="q-active" aria-label="적용한 필터">
            필터
            {chips.map((c) => <Link key={c.label} href={c.to} className="q-pill">{c.label}<Icon name="x" label="빼기" /></Link>)}
            <Link href={href({ q: null, site: null, st: null, who: null, seen: null, ct: null, src: null, first: null })} className="q-link">모두 지우기</Link>
          </div>
        )}
        <div className="q-res-body">
          {rows.length === 0 ? (
            <p className="q-empty">{total === 0 ? "아직 고객이 없어요" : "조건에 맞는 고객이 없어요"}</p>
          ) : (
            <table className="q-table q-crm-table">
              <thead><tr><th>고객</th><th>사이트</th><th>문의</th><th>최근 문의</th><th>최근 접속</th><th>처음 방문</th><th>유입</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const sub = r.identities.find((i) => i.kind === "email")?.display ?? r.identities[0]?.display;
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/console/${ws}/contacts/${r.id}`} className="q-who">
                          <span className={`q-av sm${initial(r.label) === "?" ? " muted" : ""}`} aria-hidden="true">{initial(r.label)}</span>
                          <span className="q-who-t"><b>{r.label}</b>{sub && sub !== r.label && <small>{sub}</small>}</span>
                        </Link>
                      </td>
                      <td><span className="q-favs">{r.sites.map((s) => siteOf.get(s)).filter(Boolean).map((s) => <span key={s!.id} title={s!.name}><SiteIcon src={s!.favicon} name={s!.name} /></span>)}</span></td>
                      <td>{r.open > 0 ? <span className="q-chip brand dot">진행 중 {r.open}</span> : r.total > 0 ? <span className="q-muted">{r.snoozed ? `보류 ${r.snoozed}` : `종료 ${r.closed}`}</span> : <span className="q-none">없음</span>}{r.total > r.open && r.open > 0 && <span className="q-muted q-num"> / {r.total}</span>}</td>
                      <td className="q-num">{r.waitingSince ? <span className="q-wait">답변 대기 {fmtDuration(Date.now() - Date.parse(r.waitingSince))}</span> : r.lastConvAt ? fmtShort(r.lastConvAt) : <span className="q-none">없음</span>}</td>
                      <td className="q-num">{r.last_seen_at ? fmtShort(r.last_seen_at) : <span className="q-none">없음</span>}</td>
                      <td className="q-num">{fmtShort(r.firstSeen)}</td>
                      <td className="q-muted">{r.source === "channeltalk" ? "채널톡" : "위젯"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {matched > rows.length && <p className="q-muted" style={{ padding: "12px 24px" }}>{rows.length}명까지 보여요. 조건을 더 좁혀 주세요.</p>}
        </div>
      </section>
    </div>
  );
}
