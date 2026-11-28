import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db, must } from "@/lib/db";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import SiteIcon from "@/components/console/SiteIcon";
import { audit, done, newSecret, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/widgets?${q}`;

type W = { id: string; key: string; name: string; allowed_origins: string[]; favicon: string | null; theme_override: Record<string, unknown>; identity_secret: string; created_at: string };
const BASE = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";

function origins(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(s)))].slice(0, 30);
}

export default async function Widgets({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ w?: string; ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "widget.read", "settings/widgets");
  const manage = ctx.can("widget.manage");
  const list = must(await db().from("widgets").select("id,key,name,allowed_origins,favicon,theme_override,identity_secret,created_at")
    .eq("workspace_id", ctx.workspace.id).order("created_at")) as W[];
  const cur = list.find((w) => w.key === sp.w) ?? list[0];

  async function create(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const key = str(f, "key", 40).toLowerCase(), name = str(f, "name", 80);
    if (!/^[a-z0-9-]{2,40}$/.test(key) || !name) redirect(backTo(ws, "e=key"));
    const r = await db().from("widgets").insert({ workspace_id: c.workspace.id, key, name, allowed_origins: origins(str(f, "origins", 2000)) }).select("id").single();
    if (r.error) redirect(backTo(ws, "e=dup"));
    await audit(c, "widget.created", "widget", r.data!.id, { key, name });
    const o1 = firstConcreteOrigin(origins(str(f, "origins", 2000)));
    if (o1) { const id1 = r.data!.id as string; after(() => refreshFavicon({ id: id1 }, o1, true)); }
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=1`));
  }

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const id = str(f, "id", 40), key = str(f, "key", 40);
    let override: Record<string, unknown> = {};
    const raw = str(f, "theme_override", 8000);
    if (raw) {
      try { override = JSON.parse(raw); } catch { redirect(backTo(ws, `w=${key}&e=json`)); }
      if (!override || typeof override !== "object" || Array.isArray(override)) redirect(backTo(ws, `w=${key}&e=json`));
    }
    must(await db().from("widgets").update({ name: str(f, "name", 80), allowed_origins: origins(str(f, "origins", 2000)), theme_override: override })
      .eq("id", id).eq("workspace_id", c.workspace.id).select("id").single());
    await audit(c, "widget.updated", "widget", id, { key });
    // 허용 도메인이 바뀌었을 수 있으니 파비콘을 다시 받는다
    const o2 = firstConcreteOrigin(origins(str(f, "origins", 2000)));
    if (o2) after(() => refreshFavicon({ id }, o2, true));
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=1`));
  }

  async function rotate(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const id = str(f, "id", 40), key = str(f, "key", 40);
    must(await db().from("widgets").update({ identity_secret: newSecret() }).eq("id", id).eq("workspace_id", c.workspace.id).select("id").single());
    await audit(c, "widget.secret_rotated", "widget", id, { key });
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=rotated`));
  }

  const stub = `<script>window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError","onUnread"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});</script>`;

  const msg = sp.ok === "rotated" ? "서명 비밀값을 새로 만들었습니다. 로그인 사이트의 서버 설정도 바꿔야 합니다." : sp.ok === "1" ? "저장했습니다." : null;
  const errMsg = sp.e ? (({ key: "키는 영문 소문자, 숫자, 하이픈 2~40자입니다.", dup: "같은 키가 이미 있습니다.", json: "테마 덮어쓰기는 JSON 객체여야 합니다." } as Record<string, string>)[sp.e] ?? "다시 확인해 주세요.") : null;

  return (
    <>
      <header className="q-head">
        <div>
          <h1>위젯과 설치</h1>
          <p className="q-desc">사이트마다 위젯을 하나씩 둡니다. 설치 코드는 페이지 로딩을 막지 않습니다(첫 상호작용 전까지 iframe 과 추가 요청 없음).</p>
        </div>
      </header>
      {msg && <p className="q-flash" role="status">{msg}</p>}
      {errMsg && <p className="q-flash err" role="alert">{errMsg}</p>}

      <div className="q-split" style={{ paddingTop: msg || errMsg ? 16 : 0 }}>
        <nav className="q-glist" aria-label="위젯 목록">
          {list.map((w) => (
            <Link key={w.id} href={backTo(ws, `w=${w.key}`)} className="q-gitem" aria-current={w.id === cur?.id ? "true" : undefined}>
              <b className="q-gitem-title"><SiteIcon src={w.favicon} name={w.name} />{w.name}</b><small>{w.key} · 허용 도메인 {w.allowed_origins.length}개</small>
            </Link>
          ))}
          {list.length === 0 && <p className="q-muted">아직 위젯이 없습니다.</p>}
        </nav>

        <div style={{ flex: "1 1 480px", minWidth: 0 }}>
          {cur && (
            <>
              <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
                <h2>설치 코드</h2>
                <p className="q-desc">닫는 body 태그 앞이나 head 에 넣습니다. 첫 줄(스텁)은 로드 전에도 Quiry.open() 등을 부를 수 있게 합니다.</p>
                <code className="q-code">{`${stub}\n<script src="${BASE}/w.js" data-workspace="${ws}" data-widget="${cur.key}" async></script>`}</code>
                <p className="q-muted">위젯 화면 주소 <a className="q-link" href={`${BASE}/w/${ws}/${cur.key}`} target="_blank" rel="noreferrer">{`${BASE}/w/${ws}/${cur.key}`}</a></p>
              </section>

              <form action={save} className="q-sec">
                <h2>설정</h2>
                <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
                <label className="q-frow"><span className="lbl">이름</span><input className="q-input" name="name" defaultValue={cur.name} disabled={!manage} /></label>
                <label className="q-frow top"><span className="lbl">허용 도메인</span>
                  <span className="q-field">
                    <textarea className="q-textarea mono" name="origins" defaultValue={cur.allowed_origins.join("\n")} disabled={!manage} />
                    <span className="q-field-desc">한 줄에 하나, 예: https://proofer.tech</span>
                  </span>
                </label>
                <label className="q-frow top"><span className="lbl">테마 덮어쓰기</span>
                  <span className="q-field">
                    <textarea className="q-textarea mono" name="theme_override" defaultValue={Object.keys(cur.theme_override ?? {}).length ? JSON.stringify(cur.theme_override, null, 2) : ""} disabled={!manage} />
                    <span className="q-field-desc">JSON, 워크스페이스 테마 위에 겹칩니다. 예: {`{"color":{"primary":"#45AF66"}}`}</span>
                  </span>
                </label>
                {manage && <div className="q-actions"><button className="q-btn">저장</button></div>}
              </form>

              {manage && (
                <section className="q-sec">
                  <h2>로그인 사이트 연결(identify 서명)</h2>
                  <p className="q-desc">로그인한 사용자를 확인 코드 없이 같은 고객으로 잇습니다. 서명은 반드시 사이트 서버에서 만들고, 비밀값을 브라우저에 두지 마세요.</p>
                  <div className="q-field"><span className="lbl">서명 비밀값</span><code className="q-code">{cur.identity_secret}</code></div>
                  <div className="q-field"><span className="lbl">서버(Node)에서 서명 만들기</span>
                    <code className="q-code">{`import { createHmac } from "node:crypto";\nconst hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");\n// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })`}</code>
                  </div>
                  <form action={rotate} className="q-actions">
                    <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
                    <button className="q-btn danger">비밀값 재발급</button>
                    <span className="q-muted">재발급하면 기존 서명은 바로 무효가 됩니다.</span>
                  </form>
                </section>
              )}
            </>
          )}

          {manage && (
            <form action={create} className="q-sec">
              <h2>위젯 추가</h2>
              <label className="q-frow"><span className="lbl">키</span><input className="q-input" name="key" placeholder="new-site" required /></label>
              <label className="q-frow"><span className="lbl">이름</span><input className="q-input" name="name" placeholder="새 사이트" required /></label>
              <label className="q-frow top"><span className="lbl">허용 도메인</span><textarea className="q-textarea mono" name="origins" placeholder="https://example.com" /></label>
              <div className="q-actions"><button className="q-btn outline">추가</button></div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
