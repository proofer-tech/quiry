"use client";

import { useMemo, useState, useTransition } from "react";
import { DEFAULT_THEME, themeCss, type Theme } from "@/lib/theme";
import "./preview.css";

type ColorKey = keyof NonNullable<Theme["color"]>;
type RadiusKey = keyof NonNullable<Theme["radius"]>;

const COLORS: [ColorKey, string][] = [
  ["primary", "주색"], ["primaryHover", "주색 hover"], ["primarySoft", "주색 옅은 배경"], ["onPrimary", "주색 위 글자"],
  ["ink", "본문 글자"], ["inkSub", "보조 글자"], ["surface", "바탕"], ["surfaceSoft", "옅은 바탕"], ["line", "선"], ["danger", "경고"],
];
const RADII: [RadiusKey, string][] = [["control", "버튼, 입력"], ["card", "카드"], ["bubble", "말풍선"], ["launcher", "런처 버튼"]];

export default function ThemeEditor(p: {
  initial: Theme;
  saveTheme: (raw: string) => Promise<{ ok: boolean; errors?: string[] }>;
  uploadLogo: (f: FormData) => Promise<{ url?: string; error?: string }>;
}) {
  const [t, setT] = useState<Theme>(p.initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const css = useMemo(() => themeCss(t, ".qp-scope"), [t]);

  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => { setT((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setColor = (k: ColorKey, v: string) => set("color", { ...t.color, [k]: v });
  const setRadius = (k: RadiusKey, v: string) => set("radius", { ...t.radius, [k]: v });
  const setFont = (patch: Partial<NonNullable<Theme["font"]>>) => set("font", { ...t.font, ...patch });

  async function upload(kind: "light" | "dark", file: File | undefined) {
    if (!file) return;
    const f = new FormData();
    f.append("file", file); f.append("kind", kind);
    setErr(null);
    const r = await p.uploadLogo(f);
    if (r.error) setErr(r.error); else set("logo", { ...t.logo, [kind]: r.url });
  }

  return (
    <div className="qs-theme">
      <div>
        <div className="qs-card">
          <h3>이름과 인사말</h3>
          <div className="qs-field"><label>이름</label><input className="qs-input" value={t.name ?? ""} onChange={(e) => set("name", e.target.value)} maxLength={40} /></div>
          <div className="qs-field"><label>인사말</label><input className="qs-input" value={t.greeting ?? ""} onChange={(e) => set("greeting", e.target.value)} maxLength={200} /></div>
        </div>

        <div className="qs-card">
          <h3>색</h3>
          <div className="qs-swatches">
            {COLORS.map(([k, label]) => {
              const v = t.color?.[k] ?? DEFAULT_THEME.color[k] ?? "#000000";
              return (
                <label key={k} className="qs-swatch">
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#000000"} onChange={(e) => setColor(k, e.target.value.toUpperCase())} />
                  <span style={{ flex: 1 }}>{label}</span>
                  <input className="qs-input" style={{ width: 100 }} value={v} onChange={(e) => setColor(k, e.target.value)} />
                </label>
              );
            })}
          </div>
        </div>

        <div className="qs-card">
          <h3>라운드</h3>
          <div className="qs-swatches">
            {RADII.map(([k, label]) => (
              <label key={k} className="qs-swatch">
                <span style={{ flex: 1 }}>{label}</span>
                <input className="qs-input" style={{ width: 100 }} value={t.radius?.[k] ?? ""} onChange={(e) => setRadius(k, e.target.value)} placeholder="6px" />
              </label>
            ))}
          </div>
        </div>

        <div className="qs-card">
          <h3>서체</h3>
          <div className="qs-field"><label>서체 이름</label><input className="qs-input" value={t.font?.family ?? ""} onChange={(e) => setFont({ family: e.target.value })} placeholder="LINESeedKR" /></div>
          <div className="qs-field"><label>보통(400) woff2 주소</label><input className="qs-input" value={t.font?.src?.["400"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 400: e.target.value } })} placeholder="https://..." /></div>
          <div className="qs-field"><label>굵게(700) woff2 주소</label><input className="qs-input" value={t.font?.src?.["700"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 700: e.target.value } })} placeholder="https://..." /></div>
          <div className="qs-field"><label>대체 서체</label><input className="qs-input" value={t.font?.fallback ?? ""} onChange={(e) => setFont({ fallback: e.target.value })} /></div>
          <p className="qs-desc" style={{ margin: 0 }}>서체 서버가 다른 도메인에서 쓰도록 허용(CORS)해야 위젯에 적용됩니다.</p>
        </div>

        <div className="qs-card">
          <h3>로고</h3>
          {(["light", "dark"] as const).map((k) => (
            <div key={k} className="qs-field">
              <label>{k === "light" ? "밝은 배경용" : "주색 배경용(위젯 홈 머리)"}</label>
              <div className="qs-row">
                {t.logo?.[k] ? <img src={t.logo[k]!} alt="" style={{ height: 28, background: k === "dark" ? t.color?.primary : "transparent", padding: 4, borderRadius: 4 }} /> : <span className="qs-badge muted">없음</span>}
                <input type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload(k, e.target.files?.[0])} />
                {t.logo?.[k] && <button className="qs-btn ghost" onClick={() => set("logo", { ...t.logo, [k]: null })}>빼기</button>}
              </div>
            </div>
          ))}
        </div>

        <div className="qs-card">
          <h3>런처</h3>
          <div className="qs-row">
            <div className="qs-field"><label>위치</label>
              <select className="qs-select" value={t.launcher?.position ?? "right"} onChange={(e) => set("launcher", { ...t.launcher, position: e.target.value as "left" | "right" })}>
                <option value="right">오른쪽 아래</option><option value="left">왼쪽 아래</option>
              </select>
            </div>
            <div className="qs-field"><label>가로 여백(px)</label><input className="qs-input" type="number" min={0} max={200} value={t.launcher?.offsetX ?? 20} onChange={(e) => set("launcher", { ...t.launcher, offsetX: Number(e.target.value) })} /></div>
            <div className="qs-field"><label>세로 여백(px)</label><input className="qs-input" type="number" min={0} max={200} value={t.launcher?.offsetY ?? 20} onChange={(e) => set("launcher", { ...t.launcher, offsetY: Number(e.target.value) })} /></div>
          </div>
        </div>

        <div className="qs-row">
          <button className="qs-btn" disabled={pending} onClick={() => start(async () => {
            setErr(null); setMsg(null);
            const r = await p.saveTheme(JSON.stringify(t));
            if (r.ok) setMsg("저장했습니다. 위젯에는 1분 안에 반영됩니다."); else setErr(`값을 확인해 주세요: ${(r.errors ?? []).join(", ")}`);
          })}>{pending ? "저장 중" : "저장"}</button>
          <button className="qs-btn ghost" onClick={() => setT(p.initial)}>되돌리기</button>
          {msg && <span className="qs-msg">{msg}</span>}
          {err && <span className="qs-err">{err}</span>}
        </div>
      </div>

      <div className="qs-preview">
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <span className="qs-label">미리보기</span>
        <Preview t={t} />
      </div>
    </div>
  );
}

// 위젯 홈 화면을 정적으로 그린다(위젯 widget.css 의 배치를 따름)
function Preview({ t }: { t: Theme }) {
  const left = t.launcher?.position === "left";
  return (
    <div className="qp-scope qp-stage">
      <div className="qp-panel" style={{ [left ? "left" : "right"]: t.launcher?.offsetX ?? 20 } as React.CSSProperties}>
        <div className="qp-head">
          {t.logo?.dark ? <img src={t.logo.dark} alt="" className="qp-logo" /> : null}
          <div><strong>{t.name}</strong><small>보통 몇 시간 안에 답변드려요</small></div>
          <span className="qp-x">x</span>
        </div>
        <div className="qp-top"><h4>{t.greeting}</h4><p>언제든 문의를 남겨 주세요.</p></div>
        <div className="qp-cards">
          <div className="qp-card"><button className="qp-btn" type="button">+ 새 문의하기</button></div>
          <div className="qp-card">
            <h5>내 문의</h5>
            <div className="qp-item"><span className="qp-av">{(t.name ?? "Q").slice(0, 1)}</span><span className="qp-nm">문의</span><span className="qp-badge">1</span><span className="qp-pv">답변 드렸습니다. 확인 부탁드려요</span></div>
          </div>
          <div className="qp-bubbles">
            <div className="qp-b them">안녕하세요, 무엇을 도와드릴까요?</div>
            <div className="qp-b me">견적 문의드립니다</div>
          </div>
        </div>
      </div>
      <div className="qp-launcher" style={{ [left ? "left" : "right"]: t.launcher?.offsetX ?? 20, bottom: Math.min(t.launcher?.offsetY ?? 20, 40) } as React.CSSProperties}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="24" height="24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
      </div>
    </div>
  );
}
