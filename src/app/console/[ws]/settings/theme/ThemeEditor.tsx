"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DEFAULT_THEME, type ColorKey, type RadiusKey, type Theme } from "@/lib/theme";

const MAIN_COLORS: [ColorKey, string][] = [["primary", "주 색"], ["primaryHover", "눌렀을 때"], ["primarySoft", "옅은 면"]];
const MORE_COLORS: [ColorKey, string][] = [
  ["onPrimary", "주 색 위 글자"], ["ink", "본문 글자"], ["inkSub", "보조 글자"], ["surface", "바탕"], ["surfaceSoft", "옅은 바탕"], ["page", "콘솔 바탕"],
  ["line", "선"], ["lineStrong", "강조 선"], ["lineInput", "입력 테두리"], ["success", "확인 글자"], ["successSoft", "확인 면"],
  ["danger", "오류 글자"], ["dangerSoft", "오류 면"], ["dangerFill", "위험 버튼"], ["memo", "내부 메모 글자"], ["memoSoft", "내부 메모 면"],
];
const RADII: [RadiusKey, string][] = [["control", "버튼, 입력"], ["card", "카드"], ["panel", "위젯 패널"], ["field", "여러 줄 입력"], ["item", "메뉴 항목"], ["chip", "칩, 배지"], ["bubble", "말풍선"], ["launcher", "런처"]];

// WCAG 대비(상대 휘도)
function lum(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string) {
  const x = lum(a), y = lum(b);
  if (x == null || y == null) return null;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function ColorRow({ k, label, value, onChange }: { k: string; label: string; value: string; onChange: (v: string) => void }) {
  const hex6 = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  return (
    <div className="q-frow">
      <span className="lbl" id={`c-${k}`}>{label}</span>
      <span className="q-frow-ctl">
        <input type="color" className="q-swatch" value={hex6} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-labelledby={`c-${k}`} />
        <input className="q-input sm" value={value} onChange={(e) => onChange(e.target.value)} aria-labelledby={`c-${k}`} aria-invalid={/^#[0-9a-f]{3,8}$/i.test(value) ? undefined : true}
          style={{ width: 140, fontFamily: "ui-monospace, \"SF Mono\", Menlo, monospace" }} />
      </span>
    </div>
  );
}

// 테마 편집: 왼쪽 폼, 오른쪽 실제 위젯 화면(iframe) 미리보기
export default function ThemeEditor(p: {
  initial: Theme;
  previewSrc: string | null;
  saveTheme: (raw: string) => Promise<{ ok: boolean; errors?: string[] }>;
  uploadLogo: (f: FormData) => Promise<{ url?: string; error?: string }>;
}) {
  const [t, setT] = useState<Theme>(p.initial);
  const [saved, setSaved] = useState<Theme>(p.initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [pending, start] = useTransition();
  const frame = useRef<HTMLIFrameElement>(null);

  const color = (k: ColorKey) => t.color?.[k] ?? DEFAULT_THEME.color[k] ?? "";
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => { setT((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setColor = (k: ColorKey, v: string) => set("color", { ...t.color, [k]: v });
  const setRadius = (k: RadiusKey, v: string) => set("radius", { ...t.radius, [k]: v });
  const setFont = (patch: Partial<NonNullable<Theme["font"]>>) => set("font", { ...t.font, ...patch });
  const dirty = useMemo(() => JSON.stringify(t) !== JSON.stringify(saved), [t, saved]);
  const ratio = contrast(color("primary"), color("onPrimary"));

  // 편집 중인 테마를 위젯 iframe 에 보낸다(위젯이 미리보기 모드에서 받아 적용)
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ quiry: true, type: "preview-theme", theme: t }, location.origin);
  }, [t, frameKey]);

  async function upload(kind: "light" | "dark", file: File | undefined) {
    if (!file) return;
    const f = new FormData();
    f.append("file", file); f.append("kind", kind);
    setErr(null);
    const r = await p.uploadLogo(f);
    if (r.error) setErr(r.error); else set("logo", { ...t.logo, [kind]: r.url });
  }

  return (
    <div className="q-split" style={{ gap: 40 }}>
      <div style={{ flex: "1 1 480px", maxWidth: 600, minWidth: 0 }}>
        <section className="q-sec">
          <h2>로고와 이름</h2>
          <div className="q-frow">
            <span className="lbl">로고</span>
            <span className="q-frow-ctl">
              {t.logo?.light
                ? <img src={t.logo.light} alt="현재 로고" style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />
                : <span className="q-rail-logo" style={{ width: 40, height: 40, margin: 0, fontSize: 17 }} aria-hidden="true">{(t.name ?? "q").slice(0, 1)}</span>}
              <label className="q-btn outline" style={{ cursor: "pointer" }}>
                파일 올리기
                <input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload("light", e.target.files?.[0])} />
              </label>
              {t.logo?.light && <button type="button" className="q-btn ghost" onClick={() => set("logo", { ...t.logo, light: null })}>빼기</button>}
              <span className="q-muted">png, svg, jpg, webp · 800KB 이하</span>
            </span>
          </div>
          <label className="q-frow"><span className="lbl">이름</span><input className="q-input" value={t.name ?? ""} onChange={(e) => set("name", e.target.value)} maxLength={40} /></label>
          <label className="q-frow top">
            <span className="lbl">인사말</span>
            <span className="q-field">
              <textarea className="q-textarea" style={{ minHeight: 72 }} value={t.greeting ?? ""} onChange={(e) => set("greeting", e.target.value)} maxLength={200} />
              <span className="q-field-desc">새 문의를 시작할 때 입력창 위에 안내 문구로 보여요. 상담원 메시지로 보이지 않아요.</span>
            </span>
          </label>
        </section>

        <section className="q-sec">
          <h2>색</h2>
          {MAIN_COLORS.map(([k, label]) => <ColorRow key={k} k={k} label={label} value={color(k)} onChange={(v) => setColor(k, v)} />)}
          <div className="q-frow">
            <span className="lbl">글자 대비</span>
            {ratio == null ? <span className="q-muted">색 값을 확인해 주세요</span>
              : ratio >= 4.5 ? <span className="q-chip success">주 색 위 흰 글자 {ratio.toFixed(1)}:1 통과</span>
              : <span className="q-chip danger">주 색 위 글자 {ratio.toFixed(1)}:1, 4.5:1 미만</span>}
          </div>
        </section>

        <section className="q-sec">
          <h2>런처</h2>
          <div className="q-frow">
            <span className="lbl">위치</span>
            <div className="q-tabs" role="tablist" aria-label="런처 위치">
              {(["left", "right"] as const).map((pos) => (
                <button key={pos} type="button" role="tab" className="q-tab" aria-selected={(t.launcher?.position ?? "right") === pos}
                  onClick={() => set("launcher", { ...t.launcher, position: pos })}>{pos === "left" ? "왼쪽 아래" : "오른쪽 아래"}</button>
              ))}
            </div>
          </div>
          <div className="q-frow">
            <span className="lbl">화면 끝에서</span>
            <span className="q-frow-ctl">
              <label className="q-muted" htmlFor="lx">가로</label>
              <input id="lx" className="q-input sm q-num" type="number" min={0} max={200} value={t.launcher?.offsetX ?? 24} onChange={(e) => set("launcher", { ...t.launcher, offsetX: Number(e.target.value) })} style={{ width: 88, textAlign: "right" }} />
              <span className="q-muted">px</span>
              <label className="q-muted" htmlFor="ly" style={{ marginLeft: 8 }}>세로</label>
              <input id="ly" className="q-input sm q-num" type="number" min={0} max={200} value={t.launcher?.offsetY ?? 24} onChange={(e) => set("launcher", { ...t.launcher, offsetY: Number(e.target.value) })} style={{ width: 88, textAlign: "right" }} />
              <span className="q-muted">px</span>
            </span>
          </div>
        </section>

        <section className="q-sec">
          <details className="q-details">
            <summary>고급: 나머지 색, 모서리, 서체</summary>
            <div className="q-details-body">
              {MORE_COLORS.map(([k, label]) => <ColorRow key={k} k={k} label={label} value={color(k)} onChange={(v) => setColor(k, v)} />)}
              {RADII.map(([k, label]) => (
                <label key={k} className="q-frow"><span className="lbl">{label}</span>
                  <input className="q-input sm q-num" value={t.radius?.[k] ?? ""} placeholder={DEFAULT_THEME.radius[k]} onChange={(e) => setRadius(k, e.target.value)} style={{ width: 120 }} />
                </label>
              ))}
              <label className="q-frow"><span className="lbl">서체 이름</span><input className="q-input sm" value={t.font?.family ?? ""} onChange={(e) => setFont({ family: e.target.value })} placeholder="LINESeedKR" /></label>
              <label className="q-frow"><span className="lbl">보통(400)</span><input className="q-input sm" value={t.font?.src?.["400"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 400: e.target.value } })} placeholder="https://.../font.woff2" /></label>
              <label className="q-frow"><span className="lbl">굵게(700)</span><input className="q-input sm" value={t.font?.src?.["700"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 700: e.target.value } })} placeholder="https://.../font-bold.woff2" /></label>
              <label className="q-frow"><span className="lbl">대체 서체</span><input className="q-input sm" value={t.font?.fallback ?? ""} onChange={(e) => setFont({ fallback: e.target.value })} /></label>
              <p className="q-field-desc">서체 주소는 https 로 시작해야 하고, 서체 서버가 다른 도메인에서 쓰도록 허용(CORS)해야 위젯에 적용됩니다. 비워 두면 기본 LINESeedKR 을 씁니다.</p>
              <div className="q-frow">
                <span className="lbl">주 색 위 로고</span>
                <span className="q-frow-ctl">
                  {t.logo?.dark ? <img src={t.logo.dark} alt="주 색 위 로고" style={{ height: 28, background: color("primary"), padding: 4, borderRadius: 6 }} /> : <span className="q-none">없음</span>}
                  <label className="q-btn outline" style={{ cursor: "pointer" }}>파일 올리기<input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload("dark", e.target.files?.[0])} /></label>
                  {t.logo?.dark && <button type="button" className="q-btn ghost" onClick={() => set("logo", { ...t.logo, dark: null })}>빼기</button>}
                </span>
              </div>
            </div>
          </details>
        </section>

        <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}>
          <button type="button" className="q-btn" disabled={pending || !dirty} aria-busy={pending} onClick={() => start(async () => {
            setErr(null); setMsg(null);
            const r = await p.saveTheme(JSON.stringify(t));
            if (r.ok) { setSaved(t); setMsg("저장했습니다. 위젯에는 1분 안에 반영됩니다."); setFrameKey((k) => k + 1); }
            else setErr(`값을 확인해 주세요: ${(r.errors ?? []).join(", ")}`);
          })}>{pending ? "저장 중" : "저장"}</button>
          <button type="button" className="q-btn ghost" disabled={!dirty} onClick={() => { setT(saved); setMsg(null); }}>되돌리기</button>
          <span className="end" role="status">
            {err ? <span className="q-err">{err}</span> : msg ? <span className="q-chip success">{msg}</span> : dirty ? <span className="q-muted">저장하지 않은 변경이 있어요</span> : null}
          </span>
        </div>
      </div>

      <section className="q-preview" aria-label="위젯 미리보기">
        <span className="q-muted" style={{ fontSize: "var(--q-fs-meta)", fontWeight: 700 }}>미리보기 · 실제 위젯 화면</span>
        <div className="q-preview-stage">
          {p.previewSrc
            ? <iframe key={frameKey} ref={frame} src={p.previewSrc} title="위젯 미리보기" onLoad={() => frame.current?.contentWindow?.postMessage({ quiry: true, type: "preview-theme", theme: t }, location.origin)} />
            : <p className="q-empty">위젯이 없어 미리볼 수 없습니다. 위젯과 설치에서 위젯을 먼저 만드세요.</p>}
        </div>
      </section>
    </div>
  );
}
