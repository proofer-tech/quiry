import Link from "next/link";
import { requireAccount } from "@/lib/console-auth";
import { listContacts } from "@/lib/console-data";
import { fmtShort } from "@/components/console/fmt";

export const dynamic = "force-dynamic";

export default async function Contacts({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ q?: string }> }) {
  const { ws } = await params;
  const { q } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/contacts`);
  if (!ctx.can("contact.read")) return <div className="qc-empty-page">고객을 볼 권한이 없습니다.</div>;
  const rows = await listContacts(ctx, q ?? null);
  return (
    <div className="qc-page">
      <div className="qc-page-head">
        <h1 className="qc-h">고객</h1>
        <form className="qc-search" action={`/console/${ws}/contacts`}>
          <input className="qc-input sm" name="q" defaultValue={q ?? ""} placeholder={ctx.can("contact.pii.read") ? "이름, 이메일, 휴대폰" : "이름"} />
        </form>
      </div>
      <div className="qc-table">
        <div className="qc-tr th"><span>고객</span><span>연락처</span><span>대화</span><span>최근 접속</span></div>
        {rows.length === 0 && <p className="qc-empty">고객이 없습니다</p>}
        {rows.map((r) => (
          <Link key={r.id} href={`/console/${ws}/contacts/${r.id}`} className="qc-tr">
            <span className="who"><span className="av">{r.label.slice(0, 1).toUpperCase()}</span>{r.label}{r.source === "channeltalk" && <span className="qc-tag">채널톡 이관</span>}</span>
            <span className="qc-muted">{r.identities.map((i) => i.display).join(", ") || "-"}</span>
            <span>{r.conversation_count}</span>
            <span className="qc-muted">{fmtShort(r.last_seen_at)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
