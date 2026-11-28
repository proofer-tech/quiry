"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DEFAULT_THEME, type ColorKey, type RadiusKey, type Theme } from "@/lib/theme";
import { mountQuiry, quiry } from "@/components/embed/quiry";

const MAIN_COLORS: [ColorKey, string][] = [["primary", "주 색"], ["primaryHover", "눌렀을 때"], ["primarySoft", "옅은 면"]];
const MORE_COLORS: [ColorKey, string][] = [
  ["onPrimary", "주 색 위 글자"], ["ink", "본문 글자"], ["inkSub", "보조 글자"], ["surface", "바탕"], ["surfaceSoft", "옅은 바탕"], ["page", "콘솔 바탕"],
  ["line", "선"], ["lineStrong", "강조 선"], ["lineInput", "입력 테두리"], ["success", "확인 글자"], ["successSoft", "확인 면"],
  ["danger", "오류 글자"], ["dangerSoft", "오류 면"], ["dangerFill", "위험 버튼"], ["memo", "내부 메모 글자"], ["memoSoft", "내부 메모 면"],
];
const RADII: [RadiusKey, string][] = [["control", "버튼, 입력"], ["card", "카드"], ["panel", "위젯 패널"], ["field", "여러 줄 입력"], ["item", "메뉴 항목"], ["chip", "칩, 배지"], ["bubble", "메시지"], ["launcher", "런처"]];

// 끌어서 위젯에 놓는 색 묶음(주 색, 눌렀을 때, 옅은 면)
const PRESETS: [string, string, string][] = [
  ["#344FE0", "#0020B6", "#EEF2FF"], ["#1F7A4D", "#145C39", "#E7F6EC"], ["#6B4FD8", "#4B32B0", "#F0ECFF"],
  ["#C2410C", "#9A3412", "#FFF1E8"], ["#0E7C86", "#095A61", "#E3F5F6"], ["#111827", "#000000", "#F3F4F6"],
];
const COLOR_MIME = "application/x-quiry-colors";
const LAUNCHER = 56;
const clamp = (v: number) => Math.max(0, Math.min(200, Math.round(v)));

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

// 테마 편집: 폼과 이 페이지에 실제로 뜬 위젯. 런처를 끌어 위치를 정하고, 색과 로고를 위젯에 끌어다 놓는다
export default function ThemeEditor(p: {
  initial: Theme;
  preview: { ws: string; widget: string } | null;
  saveTheme: (raw: string) => Promise<{ ok: boolean; errors?: string[] }>;
  uploadLogo: (f: FormData) => Promise<{ url?: string; error?: string }>;
}) {
  const [t, setT] = useState<Theme>(p.initial);
  const [saved, setSaved] = useState<Theme>(p.initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [drag, setDrag] = useState(false);
  const [drop, setDrop] = useState<{ rect: DOMRect; over: boolean } | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const color = (k: ColorKey) => t.color?.[k] ?? DEFAULT_THEME.color[k] ?? "";
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => { setT((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setColor = (k: ColorKey, v: string) => set("color", { ...t.color, [k]: v });
  const setRadius = (k: RadiusKey, v: string) => set("radius", { ...t.radius, [k]: v });
  const setFont = (patch: Partial<NonNullable<Theme["font"]>>) => set("font", { ...t.font, ...patch });
  const dirty = useMemo(() => JSON.stringify(t) !== JSON.stringify(saved), [t, saved]);
  const ratio = contrast(color("primary"), color("onPrimary"));

  // 편집 중인 위젯을 이 페이지에 미리보기 모드로 띄운다
  const pvWs = p.preview?.ws, pvWidget = p.preview?.widget;
  useEffect(() => {
    if (!pvWs || !pvWidget) return;
    const off = mountQuiry({ "data-workspace": pvWs, "data-widget": pvWidget, "data-preview": "1" });
    quiry()?.theme?.(tRef.current);
    return off;
  }, [pvWs, pvWidget]);

  // 편집 중인 테마를 위젯에 보낸다(런처 위치, 색, 위젯 화면)
  useEffect(() => { quiry()?.theme?.(t); }, [t]);

  const parts = () => {
    const root = document.querySelector<HTMLElement>("[data-quiry]")?.shadowRoot;
    return { launcher: root?.querySelector<HTMLElement>(".l") ?? null, panel: root?.querySelector<HTMLElement>(".p") ?? null };
  };

  // 런처 끌기: 놓는 자리에 따라 왼쪽, 오른쪽과 여백이 정해진다
  useEffect(() => {
    if (!pvWidget) return;
    let el: HTMLElement | null = null;
    let grab = { dx: 0, dy: 0 };
    const move = (e: PointerEvent) => {
      const x = e.clientX - grab.dx, y = e.clientY - grab.dy;
      const left = x + LAUNCHER / 2 < window.innerWidth / 2;
      setT((cur) => ({ ...cur, launcher: { position: left ? "left" : "right", offsetX: clamp(left ? x : window.innerWidth - x - LAUNCHER), offsetY: clamp(window.innerHeight - y - LAUNCHER) } }));
      setMsg(null);
    };
    const up = (e: PointerEvent) => { el?.releasePointerCapture(e.pointerId); el?.removeEventListener("pointermove", move); setDrag(false); };
    const down = (e: PointerEvent) => {
      if (!el) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      el.setPointerCapture(e.pointerId);
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up, { once: true });
      setDrag(true);
    };
    const attach = () => {
      const l = parts().launcher;
      if (!l || l === el) return;
      el = l;
      el.style.cursor = "grab";
      el.style.touchAction = "none";
      el.setAttribute("aria-label", "런처 위치 옮기기");
      el.addEventListener("pointerdown", down);
    };
    const timer = setInterval(attach, 300);
    attach();
    return () => { clearInterval(timer); el?.removeEventListener("pointerdown", down); };
  }, [pvWidget]);

  async function upload(kind: "light" | "dark", file: File | undefined) {
    if (!file) return;
    const f = new FormData();
    f.append("file", file); f.append("kind", kind);
    setErr(null);
    const r = await p.uploadLogo(f);
    if (r.error) setErr(r.error); else setT((cur) => ({ ...cur, logo: { ...cur.logo, [kind]: r.url } }));
  }

  const applyPreset = useCallback((c: [string, string, string]) => {
    setT((cur) => ({ ...cur, color: { ...cur.color, primary: c[0], primaryHover: c[1], primarySoft: c[2] } }));
    setMsg(null);
  }, []);

  // 색 묶음이나 이미지 파일을 끌고 들어오면 위젯 위에 놓을 자리를 띄운다(위젯 화면은 iframe 이라 페이지가 직접 받는다)
  useEffect(() => {
    if (!pvWidget) return;
    const accepts = (e: DragEvent) => !!e.dataTransfer && (e.dataTransfer.types.includes(COLOR_MIME) || e.dataTransfer.types.includes("Files"));
    const enter = (e: DragEvent) => {
      if (!accepts(e)) return;
      const { launcher, panel } = parts();
      if (!launcher) return;
      const a = launcher.getBoundingClientRect(), b = panel?.getBoundingClientRect();
      const rect = b && b.width ? new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right) - Math.min(a.left, b.left), Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top)) : a;
      setDrop((d) => d ?? { rect, over: false });
    };
    const end = () => setDrop(null);
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragend", end); window.removeEventListener("drop", end); };
  }, [pvWidget]);

  function onWidgetDrop(e: React.DragEvent) {
    e.preventDefault();
    setDrop(null);
    const colors = e.dataTransfer.getData(COLOR_MIME);
    if (colors) { try { applyPreset(JSON.parse(colors)); } catch { /* 무시 */ } return; }
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
    if (file) upload("light", file);
  }

  const lp = t.launcher?.position ?? "right", lx = t.launcher?.offsetX ?? 24, ly = t.launcher?.offsetY ?? 24;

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
              <span className="q-dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDrop(null); upload("light", [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"))); }}>이미지를 끌어다 놓기</span>
            </span>
          </div>
          <label className="q-frow"><span className="lbl">이름</span><input className="q-input" value={t.name ?? ""} onChange={(e) => set("name", e.target.value)} maxLength={40} /></label>
          <label className="q-frow top">
            <span className="lbl">인사말</span>
            <span className="q-field">
              <textarea className="q-textarea" style={{ minHeight: 72 }} value={t.greeting ?? ""} onChange={(e) => set("greeting", e.target.value)} maxLength={200} />
            </span>
          </label>
        </section>

        <section className="q-sec">
          <h2>색</h2>
          {MAIN_COLORS.map(([k, label]) => <ColorRow key={k} k={k} label={label} value={color(k)} onChange={(v) => setColor(k, v)} />)}
          <div className="q-frow">
            <span className="lbl">글자 대비</span>
            {ratio == null ? <span className="q-muted">색 값을 확인해 주세요</span>
              : ratio >= 4.5 ? <span className="q-chip success">주 색 위 글자 {ratio.toFixed(1)}:1 통과</span>
              : <span className="q-chip danger">주 색 위 글자 {ratio.toFixed(1)}:1, 4.5:1 미만</span>}
          </div>
          <div className="q-frow">
            <span className="lbl">색 묶음</span>
            <span className="q-frow-ctl q-presets">
              {PRESETS.map((c) => (
                <button key={c[0]} type="button" className="q-preset" draggable aria-label={`색 묶음 ${c[0]}`} title={c[0]}
                  onDragStart={(e) => { e.dataTransfer.setData(COLOR_MIME, JSON.stringify(c)); e.dataTransfer.effectAllowed = "copy"; }}
                  onClick={() => applyPreset(c)}>
                  <span style={{ background: c[0] }} /><span style={{ background: c[1] }} /><span style={{ background: c[2] }} />
                </button>
              ))}
            </span>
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
            <span className="lbl">여백</span>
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
              <label className="q-frow"><span className="lbl">보통 400</span><input className="q-input sm" value={t.font?.src?.["400"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 400: e.target.value } })} placeholder="https://.../font.woff2" /></label>
              <label className="q-frow"><span className="lbl">굵게 700</span><input className="q-input sm" value={t.font?.src?.["700"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 700: e.target.value } })} placeholder="https://.../font-bold.woff2" /></label>
              <label className="q-frow"><span className="lbl">대체 서체</span><input className="q-input sm" value={t.font?.fallback ?? ""} onChange={(e) => setFont({ fallback: e.target.value })} /></label>
              <p className="q-field-desc">서체 주소는 https:// 로 시작해야 해요.</p>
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
            if (r.ok) { setSaved(t); setMsg("저장했어요."); }
            else setErr(`값을 확인해 주세요: ${(r.errors ?? []).join(", ")}`);
          })}>{pending ? "저장 중" : "저장"}</button>
          <button type="button" className="q-btn ghost" disabled={!dirty} onClick={() => { setT(saved); setMsg(null); }}>되돌리기</button>
          <span className="end" role="status">
            {err ? <span className="q-err">{err}</span> : msg ? <span className="q-chip success">{msg}</span> : dirty ? <span className="q-muted">저장하지 않은 변경이 있어요</span> : null}
          </span>
        </div>
      </div>

      {!p.preview && <p className="q-empty" style={{ flex: "1 1 300px" }}>위젯이 없어요. 위젯과 설치에서 위젯을 추가해 주세요.</p>}

      {drag && (
        <div className="q-guides" aria-hidden="true">
          <span className="q-guide h" style={{ bottom: ly + LAUNCHER / 2, [lp]: 0, width: lx }} />
          <span className="q-guide-lbl" style={{ bottom: ly + LAUNCHER / 2 + 6, [lp]: Math.max(4, lx / 2 - 30) }}>가로 {lx}px</span>
          <span className="q-guide v" style={{ bottom: 0, [lp]: lx + LAUNCHER / 2, height: ly }} />
          <span className="q-guide-lbl" style={{ bottom: Math.max(4, ly / 2 - 10), [lp]: lx + LAUNCHER / 2 + 8 }}>세로 {ly}px</span>
        </div>
      )}
      {drop && (
        <div className={`q-dropover${drop.over ? " over" : ""}`} style={{ left: drop.rect.left - 8, top: drop.rect.top - 8, width: drop.rect.width + 16, height: drop.rect.height + 16 }}
          onDragOver={(e) => { e.preventDefault(); if (!drop.over) setDrop({ ...drop, over: true }); }}
          onDragLeave={() => setDrop({ ...drop, over: false })}
          onDrop={onWidgetDrop}>
          <span className="q-chip brand">여기에 놓기</span>
        </div>
      )}
    </div>
  );
}
