import Link from "next/link";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { audit, done, newSecret, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/widgets?${q}`;

type W = { id: string; key: string; name: string; allowed_origins: string[]; theme_override: Record<string, unknown>; identity_secret: string; created_at: string };
const BASE = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";

function origins(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(s)))].slice(0, 30);
}

export default async function Widgets({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ w?: string; ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "widget.read", "settings/widgets");
  const manage = ctx.can("widget.manage");
  const list = must(await db().from("widgets").select("id,key,name,allowed_origins,theme_override,identity_secret,created_at")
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

  return (
    <>
      <h1>위젯</h1>
      <p className="qs-desc">사이트마다 위젯을 하나씩 둡니다. 설치 코드는 페이지 로딩을 막지 않습니다(첫 상호작용 전까지 iframe 과 추가 요청 없음).</p>
      {sp.ok === "rotated" && <p className="qs-msg">서명 비밀값을 새로 만들었습니다. 로그인 사이트의 서버 설정도 바꿔야 합니다.</p>}
      {sp.ok === "1" && <p className="qs-msg">저장했습니다.</p>}
      {sp.e && <p className="qs-err">{({ key: "키는 영문 소문자, 숫자, 하이픈 2~40자입니다.", dup: "같은 키가 이미 있습니다.", json: "테마 덮어쓰기는 JSON 객체여야 합니다." } as Record<string, string>)[sp.e] ?? "다시 확인해 주세요."}</p>}

      <div className="qs-card">
        <div className="qs-row">
          {list.map((w) => (
            <Link key={w.id} href={backTo(ws, `w=${w.key}`)} className={`qs-badge ${w.id === cur?.id ? "" : "muted"}`} style={{ textDecoration: "none" }}>{w.name} ({w.key})</Link>
          ))}
        </div>
      </div>

      {cur && (
        <>
          <div className="qs-card">
            <h3>설치 코드</h3>
            <p className="qs-desc" style={{ marginBottom: 8 }}>닫는 body 태그 앞이나 head 에 넣습니다. 첫 줄(스텁)은 로드 전에도 Quiry.open() 등을 부를 수 있게 합니다.</p>
            <code className="qs-code">{`${stub}\n<script src="${BASE}/w.js" data-workspace="${ws}" data-widget="${cur.key}" async></script>`}</code>
            <p className="qs-desc" style={{ marginBottom: 0 }}>위젯 화면 주소: <a href={`${BASE}/w/${ws}/${cur.key}`} target="_blank" rel="noreferrer">{`${BASE}/w/${ws}/${cur.key}`}</a></p>
          </div>

          <form action={save} className="qs-card">
            <h3>설정</h3>
            <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
            <div className="qs-field"><label>이름</label><input className="qs-input" name="name" defaultValue={cur.name} disabled={!manage} /></div>
            <div className="qs-field">
              <label>허용 도메인(한 줄에 하나, 예: https://proofer.tech)</label>
              <textarea className="qs-textarea" name="origins" defaultValue={cur.allowed_origins.join("\n")} disabled={!manage} />
            </div>
            <div className="qs-field">
              <label>테마 덮어쓰기(JSON, 워크스페이스 테마 위에 겹침. 예: {`{"color":{"primary":"#45AF66"}}`})</label>
              <textarea className="qs-textarea" name="theme_override" defaultValue={Object.keys(cur.theme_override ?? {}).length ? JSON.stringify(cur.theme_override, null, 2) : ""} disabled={!manage} />
            </div>
            {manage && <button className="qs-btn">저장</button>}
          </form>

          {manage && (
            <div className="qs-card">
              <h3>로그인 사이트 연결(identify 서명)</h3>
              <p className="qs-desc">로그인한 사용자를 확인 코드 없이 같은 고객으로 잇습니다. 서명은 반드시 사이트 서버에서 만들고, 비밀값을 브라우저에 두지 마세요.</p>
              <span className="qs-label">서명 비밀값</span>
              <code className="qs-code">{cur.identity_secret}</code>
              <span className="qs-label">서버(Node)에서 서명 만들기</span>
              <code className="qs-code">{`import { createHmac } from "node:crypto";\nconst hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");\n// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })`}</code>
              <form action={rotate}>
                <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
                <button className="qs-btn danger">비밀값 재발급</button>
              </form>
            </div>
          )}
        </>
      )}

      {manage && (
        <form action={create} className="qs-card">
          <h3>위젯 추가</h3>
          <div className="qs-row">
            <div className="qs-field"><label>키</label><input className="qs-input" name="key" placeholder="new-site" required /></div>
            <div className="qs-field"><label>이름</label><input className="qs-input" name="name" placeholder="새 사이트" required /></div>
          </div>
          <div className="qs-field"><label>허용 도메인</label><textarea className="qs-textarea" name="origins" placeholder="https://example.com" /></div>
          <button className="qs-btn">추가</button>
        </form>
      )}
    </>
  );
}
