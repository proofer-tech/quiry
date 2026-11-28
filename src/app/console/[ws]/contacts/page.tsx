import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import { listContacts } from "@/lib/console-data";
import { fmtShort, initial } from "@/components/console/fmt";
import Icon from "@/components/console/Icon";

export const dynamic = "force-dynamic";

type Ident = { kind: string; display: string; verified_at: string | null };

function Cell({ list }: { list: Ident[] }) {
  if (!list.length) return <span className="none">없음</span>;
  return <>{list.map((i, n) => <span key={n} style={{ display: "inline-flex", alignItems: "center", marginRight: 8 }}>{i.display}{i.verified_at && <span className="q-ok-mark" aria-label="확인됨"><Icon name="check" /></span>}</span>)}</>;
}

// 고객 목록: 같은 연락처를 확인한 방문자는 한 고객으로 합쳐진 결과다
export default async function Contacts({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ q?: string }> }) {
  const { ws } = await params;
  const { q } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/contacts`);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">고객을 볼 권한이 없습니다.</div></div>;
  const rows = await listContacts(ctx, q ?? null);
  return (
    <div className="q-card q-page">
      <header className="q-page-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1>고객</h1>
          <p className="q-desc">같은 이메일이나 휴대폰을 확인한 방문자는 한 고객으로 합쳐 보여요.</p>
        </div>
      </header>

      <div className="q-toolbar">
        <form action={`/console/${ws}/contacts`} role="search">
          <label className="q-search" style={{ width: 320, maxWidth: "100%" }}>
            <Icon name="search" />
            <span className="sr-only">고객 검색</span>
            <input name="q" defaultValue={q ?? ""} placeholder={ctx.can("contact.pii.read") ? "이름, 이메일, 휴대폰" : "이름"} />
          </label>
        </form>
        <span className="q-muted q-num" style={{ marginLeft: "auto" }}>{rows.length}명{rows.length >= 200 ? " (최근 200명)" : ""}</span>
      </div>

      {rows.length === 0 ? (
        <div className="q-note" style={{ textAlign: "center", padding: "40px 16px" }}>{q ? `"${q}"에 맞는 고객이 없습니다.` : "아직 고객이 없습니다. 위젯으로 첫 문의가 들어오면 여기에 보여요."}</div>
      ) : (
        <div className="q-table-wrap">
          <table className="q-table" style={{ minWidth: 760 }}>
            <thead><tr><th>이름</th><th>이메일</th><th>휴대폰</th><th className="is-num">문의</th><th>최근 접속</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                      <span className={`q-av sm${initial(r.label) === "?" ? " muted" : ""}`} aria-hidden="true">{initial(r.label)}</span>
                      <Link href={`/console/${ws}/contacts/${r.id}`} style={{ fontWeight: 700 }}>{r.label}</Link>
                      {r.source === "channeltalk" && <span className="q-muted">채널톡에서 이관</span>}
                    </span>
                  </td>
                  <td><Cell list={r.identities.filter((i) => i.kind === "email")} /></td>
                  <td className="q-num"><Cell list={r.identities.filter((i) => i.kind !== "email")} /></td>
                  <td className="is-num">{r.conversation_count}</td>
                  <td className="q-num">{r.last_seen_at ? fmtShort(r.last_seen_at) : <span className="none">없음</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="q-muted">체크 표시는 고객이 확인 코드로 직접 확인한 연락처입니다.</p>
    </div>
  );
}
