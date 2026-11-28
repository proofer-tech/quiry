"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DEFAULT_THEME, type ColorKey, type RadiusKey, type Theme } from "@/lib/theme";
import { colorLabel, radiusLabel } from "@/lib/settings/theme-validate";
import { t as tr, type Locale } from "@/lib/i18n";
import { mountQuiry, quiry } from "@/components/embed/quiry";

const MAIN_KEYS: ColorKey[] = ["primary", "primaryHover", "primarySoft"];
const MORE_KEYS: ColorKey[] = ["onPrimary", "ink", "inkSub", "surface", "surfaceSoft", "page", "line", "lineStrong", "lineInput", "success", "successSoft", "danger", "dangerSoft", "dangerFill", "memo", "memoSoft"];
const RADIUS_KEYS: RadiusKey[] = ["control", "card", "panel", "field", "item", "chip", "bubble", "launcher"];

// 색 묶음(주 색, 눌렀을 때, 옅은 면)
const PRESETS: [string, string, string][] = [
  ["#344FE0", "#0020B6", "#EEF2FF"], ["#1F7A4D", "#145C39", "#E7F6EC"], ["#0B1020", "#000000", "#F3F4F6"],
  ["#E8590C", "#C2410C", "#FFF1E8"], ["#7A5AF8", "#5B3FD0", "#F0ECFF"], ["#0E7C86", "#095A61", "#E3F5F6"],
];
const LAUNCHER = 56;
const POP_W = 320;
type Target = "brand" | "color" | "launcher";
type Pop = { target: Target; top: number; left: number; pinned: boolean };
const POP_KEY: Record<Target, string> = { brand: "settings.theme.brandSection", color: "settings.theme.colorSection", launcher: "settings.theme.launcher" };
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

// 테마 편집: 폼과 이 페이지에 실제로 뜬 위젯. 런처를 끌어 위치를 정하고, 위젯에 마우스를 올리면 그 자리의 설정 팝오버가 뜬다
export default function ThemeEditor(p: {
  locale: Locale;
  initial: Theme;
  preview: { ws: string; widget: string } | null;
  saveTheme: (raw: string) => Promise<{ ok: boolean; errors?: string[] }>;
  uploadLogo: (f: FormData) => Promise<{ url?: string; error?: string }>;
}) {
  const L = p.locale;
  const t$ = (key: string, vars?: Record<string, string | number>) => tr(L, key, vars);
  const MAIN_COLORS = MAIN_KEYS.map((k): [ColorKey, string] => [k, colorLabel(L, k)]);
  const MORE_COLORS = MORE_KEYS.map((k): [ColorKey, string] => [k, colorLabel(L, k)]);
  const RADII = RADIUS_KEYS.map((k): [RadiusKey, string] => [k, radiusLabel(L, k)]);
  const [t, setT] = useState<Theme>(p.initial);
  const [saved, setSaved] = useState<Theme>(p.initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [drag, setDrag] = useState(false);
  const [pop, setPop] = useState<Pop | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hover = useRef<"frame" | "launcher" | "pop" | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const color = (k: ColorKey) => t.color?.[k] ?? DEFAULT_THEME.color[k] ?? "";
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => { setT((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setColor = (k: ColorKey, v: string) => set("color", { ...t.color, [k]: v });
  const setRadius = (k: RadiusKey, v: string) => set("radius", { ...t.radius, [k]: v });
  const setFont = (patch: Partial<NonNullable<Theme["font"]>>) => set("font", { ...t.font, ...patch });
  const dirty = useMemo(() => JSON.stringify(t) !== JSON.stringify(saved), [t, saved]);
  const changes = useMemo(() => (Object.keys({ ...t, ...saved }) as (keyof Theme)[]).filter((k) => JSON.stringify(t[k]) !== JSON.stringify(saved[k])).length, [t, saved]);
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

  // 팝오버: 위젯 옆, 마우스를 올린 자리 높이에 띄운다
  const openPop = useCallback((target: Target, y: number, pinned: boolean) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const pr = parts().panel?.getBoundingClientRect() ?? parts().launcher?.getBoundingClientRect();
    if (!pr) return;
    const onRight = pr.left + pr.width / 2 > window.innerWidth / 2;
    const left = onRight ? Math.max(8, pr.left - POP_W - 12) : Math.min(window.innerWidth - POP_W - 8, pr.right + 12);
    const top = Math.max(16, Math.min(y, window.innerHeight - 380));
    setPop((cur) => ({ target, top, left, pinned: pinned || (cur?.pinned && cur.target === target) || false }));
  }, []);
  const closeSoon = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { if (!hover.current) setPop((cur) => (cur?.pinned ? cur : null)); }, 280);
  }, []);
  const keepOpen = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };

  useEffect(() => {
    if (!pvWidget) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (e.origin !== location.origin || !d || d.quiry !== true || typeof d.type !== "string" || !d.type.startsWith("edit-")) return;
      if (d.type === "edit-leave") { if (hover.current === "frame") hover.current = null; return closeSoon(); }
      hover.current = "frame";
      const frame = parts().panel?.querySelector("iframe")?.getBoundingClientRect();
      if (!frame || !d.rect || !(d.target in POP_KEY)) return;
      openPop(d.target as Target, frame.top + d.rect.y, d.type === "edit-pin");
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPop(null); };
    window.addEventListener("message", onMsg);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("message", onMsg); window.removeEventListener("keydown", onKey); };
  }, [pvWidget, openPop, closeSoon]);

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
      setPop(null);
    };
    const enter = () => { if (el) { hover.current = "launcher"; openPop("launcher", el.getBoundingClientRect().top - 200, false); } };
    const leave = () => { if (hover.current === "launcher") hover.current = null; closeSoon(); };
    const attach = () => {
      const l = parts().launcher;
      if (!l || l === el) return;
      el = l;
      el.style.cursor = "grab";
      el.style.touchAction = "none";
      el.setAttribute("aria-label", t$("settings.theme.moveLauncher"));
      el.addEventListener("pointerdown", down);
      el.addEventListener("mouseenter", enter);
      el.addEventListener("mouseleave", leave);
    };
    const timer = setInterval(attach, 300);
    attach();
    return () => { clearInterval(timer); el?.removeEventListener("pointerdown", down); el?.removeEventListener("mouseenter", enter); el?.removeEventListener("mouseleave", leave); };
  }, [pvWidget, openPop, closeSoon]);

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



  const lp = t.launcher?.position ?? "right", lx = t.launcher?.offsetX ?? 24, ly = t.launcher?.offsetY ?? 24;

  return (
    <div className="q-split" style={{ gap: 40 }}>
      <div style={{ flex: "1 1 480px", maxWidth: 600, minWidth: 0 }}>
        <section className="q-sec">
          <h2>{t$("settings.theme.brandSection")}</h2>
          <div className="q-frow">
            <span className="lbl">{t$("settings.general.logo")}</span>
            <span className="q-frow-ctl" style={{ gap: 16 }}>
              {t.logo?.light
                ? <img src={t.logo.light} alt={t$("settings.general.currentLogo")} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />
                : <span className="q-rail-logo" style={{ width: 40, height: 40, margin: 0, fontSize: 17 }} aria-hidden="true">{(t.name ?? "q").slice(0, 1)}</span>}
              <label className="q-btn outline xs" style={{ cursor: "pointer" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5" /><path d="M12 3v12" /></svg>{t$("settings.general.uploadFile")}
                <input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload("light", e.target.files?.[0])} />
              </label>
              {t.logo?.light && <button type="button" className="q-btn ghost" onClick={() => set("logo", { ...t.logo, light: null })}>{t$("settings.general.removeLogo")}</button>}
              <span className="q-muted">{t$("settings.general.logoHint")}</span>
            </span>
          </div>
          <label className="q-frow"><span className="lbl">{t$("common.name")}</span><input className="q-input" value={t.name ?? ""} onChange={(e) => set("name", e.target.value)} maxLength={40} /></label>
          <label className="q-frow top">
            <span className="lbl">{t$("settings.theme.greeting")}</span>
            <span className="q-field">
              <textarea className="q-textarea" style={{ minHeight: 72 }} value={t.greeting ?? ""} onChange={(e) => set("greeting", e.target.value)} maxLength={200} />
            </span>
          </label>
        </section>

        <section className="q-sec">
          <h2>{t$("settings.theme.colorSection")}</h2>
          {MAIN_COLORS.map(([k, label]) => <ColorRow key={k} k={k} label={label} value={color(k)} onChange={(v) => setColor(k, v)} />)}
          <div className="q-frow">
            <span className="lbl">{t$("settings.theme.presets")}</span>
            <span className="q-frow-ctl q-presets">
              {PRESETS.map((c) => (
                <button key={c[0]} type="button" className="q-preset" aria-label={t$("settings.theme.presetAria", { hex: c[0] })} title={c[0]} onClick={() => applyPreset(c)}>
                  <span style={{ background: c[0] }} /><span style={{ background: c[1] }} /><span style={{ background: c[2] }} />
                </button>
              ))}
            </span>
          </div>
          <div className="q-frow">
            <span className="lbl">{t$("settings.theme.contrast")}</span>
            {ratio == null ? <span className="q-muted">{t$("settings.theme.contrastInvalid")}</span>
              : ratio >= 4.5 ? <span className="q-chip success"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{t$("settings.theme.contrastPass", { ratio: ratio.toFixed(1) })}</span>
              : <span className="q-chip danger">{t$("settings.theme.contrastFail", { ratio: ratio.toFixed(1) })}</span>}
          </div>
        </section>

        <section className="q-sec">
          <h2>{t$("settings.theme.launcher")}</h2>
          <div className="q-frow">
            <span className="lbl">{t$("settings.theme.position")}</span>
            <div className="q-tabs" role="tablist" aria-label={t$("settings.theme.positionAria")}>
              {(["left", "right"] as const).map((pos) => (
                <button key={pos} type="button" role="tab" className="q-tab" aria-selected={(t.launcher?.position ?? "right") === pos}
                  onClick={() => set("launcher", { ...t.launcher, position: pos })}>{pos === "left" ? t$("settings.theme.bottomLeft") : t$("settings.theme.bottomRight")}</button>
              ))}
            </div>
          </div>
          <div className="q-frow">
            <span className="lbl">{t$("settings.theme.offset")}</span>
            <span className="q-frow-ctl">
              <label className="q-muted" htmlFor="lx">{t$("settings.theme.horizontal")}</label>
              <input id="lx" className="q-input sm q-num" type="number" min={0} max={200} value={t.launcher?.offsetX ?? 24} onChange={(e) => set("launcher", { ...t.launcher, offsetX: Number(e.target.value) })} style={{ width: 88, textAlign: "right" }} />
              <span className="q-muted">px</span>
              <label className="q-muted" htmlFor="ly" style={{ marginLeft: 8 }}>{t$("settings.theme.vertical")}</label>
              <input id="ly" className="q-input sm q-num" type="number" min={0} max={200} value={t.launcher?.offsetY ?? 24} onChange={(e) => set("launcher", { ...t.launcher, offsetY: Number(e.target.value) })} style={{ width: 88, textAlign: "right" }} />
              <span className="q-muted">px</span>
            </span>
          </div>
        </section>

        <section className="q-sec">
          <details className="q-details">
            <summary>{t$("settings.theme.advanced")}</summary>
            <div className="q-details-body">
              {MORE_COLORS.map(([k, label]) => <ColorRow key={k} k={k} label={label} value={color(k)} onChange={(v) => setColor(k, v)} />)}
              {RADII.map(([k, label]) => (
                <label key={k} className="q-frow"><span className="lbl">{label}</span>
                  <input className="q-input sm q-num" value={t.radius?.[k] ?? ""} placeholder={DEFAULT_THEME.radius[k]} onChange={(e) => setRadius(k, e.target.value)} style={{ width: 120 }} />
                </label>
              ))}
              <label className="q-frow"><span className="lbl">{t$("settings.theme.fontName")}</span><input className="q-input sm" value={t.font?.family ?? ""} onChange={(e) => setFont({ family: e.target.value })} placeholder="LINESeedKR" /></label>
              <label className="q-frow"><span className="lbl">{t$("settings.theme.fontWeight.400")}</span><input className="q-input sm" value={t.font?.src?.["400"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 400: e.target.value } })} placeholder="https://.../font.woff2" /></label>
              <label className="q-frow"><span className="lbl">{t$("settings.theme.fontWeight.700")}</span><input className="q-input sm" value={t.font?.src?.["700"] ?? ""} onChange={(e) => setFont({ src: { ...t.font?.src, 700: e.target.value } })} placeholder="https://.../font-bold.woff2" /></label>
              <label className="q-frow"><span className="lbl">{t$("settings.theme.fallbackFont")}</span><input className="q-input sm" value={t.font?.fallback ?? ""} onChange={(e) => setFont({ fallback: e.target.value })} /></label>
              <p className="q-field-desc">{t$("settings.theme.fontUrlHint")}</p>
              <div className="q-frow">
                <span className="lbl">{t$("settings.theme.logoOnPrimary")}</span>
                <span className="q-frow-ctl">
                  {t.logo?.dark ? <img src={t.logo.dark} alt={t$("settings.theme.logoOnPrimary")} style={{ height: 28, background: color("primary"), padding: 4, borderRadius: 6 }} /> : <span className="q-none">{t$("common.none")}</span>}
                  <label className="q-btn outline" style={{ cursor: "pointer" }}>{t$("settings.general.uploadFile")}<input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload("dark", e.target.files?.[0])} /></label>
                  {t.logo?.dark && <button type="button" className="q-btn ghost" onClick={() => set("logo", { ...t.logo, dark: null })}>{t$("settings.general.removeLogo")}</button>}
                </span>
              </div>
            </div>
          </details>
        </section>

        <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}>
          <button type="button" className="q-btn" disabled={pending || !dirty} aria-busy={pending} onClick={() => start(async () => {
            setErr(null); setMsg(null);
            const r = await p.saveTheme(JSON.stringify(t));
            if (r.ok) { setSaved(t); setMsg(t$("common.saved")); }
            else setErr(t$("settings.theme.saveErrors", { fields: (r.errors ?? []).join(", ") }));
          })}>{pending ? t$("common.saving") : t$("common.save")}</button>
          <button type="button" className="q-btn outline" onClick={() => { setT((cur) => ({ ...cur, color: {}, radius: {}, font: {}, launcher: { position: "right", offsetX: 24, offsetY: 24 } })); setMsg(null); }}>{t$("settings.theme.resetDefaults")}</button>
          <span className="end" role="status">
            {err ? <span className="q-err">{err}</span> : msg ? <span className="q-chip success">{msg}</span> : dirty ? <span className="q-muted">{t$("settings.theme.unsavedChanges", { count: changes })}</span> : null}
          </span>
        </div>
      </div>

      {!p.preview && <p className="q-empty" style={{ flex: "1 1 300px" }}>{t$("settings.theme.noWidget")}</p>}

      {pop && (
        <div className="q-tpop" role="dialog" aria-label={t$(POP_KEY[pop.target])} style={{ top: pop.top, left: pop.left, width: POP_W }}
          onMouseEnter={() => { hover.current = "pop"; keepOpen(); }} onMouseLeave={() => { if (hover.current === "pop") hover.current = null; if (!pop.pinned) closeSoon(); }} onFocus={keepOpen}>
          <div className="q-tpop-head">
            <strong>{t$(POP_KEY[pop.target])}</strong>
            <button type="button" className="q-btn ghost icon" aria-label={t$("common.close")} onClick={() => setPop(null)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
          {pop.target === "brand" && <>
            <div className="q-tpop-row">
              <span className="lbl">{t$("settings.general.logo")}</span>
              <span className="ctl">
                {t.logo?.light ? <img src={t.logo.light} alt={t$("settings.general.currentLogo")} className="q-tpop-logo" /> : <span className="q-rail-logo" style={{ width: 32, height: 32, margin: 0 }} aria-hidden="true">{(t.name ?? "q").slice(0, 1)}</span>}
                <label className="q-btn outline sm-h" style={{ cursor: "pointer" }}>{t$("settings.general.uploadFile")}<input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={(e) => upload("light", e.target.files?.[0])} /></label>
                {t.logo?.light && <button type="button" className="q-btn ghost sm-h" onClick={() => set("logo", { ...t.logo, light: null })}>{t$("settings.general.removeLogo")}</button>}
              </span>
            </div>
            <label className="q-tpop-row"><span className="lbl">{t$("common.name")}</span><input className="q-input sm" value={t.name ?? ""} maxLength={40} onChange={(e) => set("name", e.target.value)} /></label>
            <label className="q-tpop-row top"><span className="lbl">{t$("settings.theme.greeting")}</span><textarea className="q-textarea" style={{ minHeight: 64 }} maxLength={200} value={t.greeting ?? ""} onChange={(e) => set("greeting", e.target.value)} /></label>
          </>}
          {(pop.target === "color" || pop.target === "launcher") && <>
            <div className="q-tpop-row">
              <span className="lbl">{t$("settings.theme.presets")}</span>
              <span className="ctl q-presets">
                {PRESETS.map((c) => (
                  <button key={c[0]} type="button" className="q-preset sm" aria-label={t$("settings.theme.presetAria", { hex: c[0] })} title={c[0]} aria-pressed={color("primary").toUpperCase() === c[0]} onClick={() => applyPreset(c)}>
                    <span style={{ background: c[0] }} /><span style={{ background: c[1] }} /><span style={{ background: c[2] }} />
                  </button>
                ))}
              </span>
            </div>
            {(pop.target === "color" ? MAIN_COLORS : MAIN_COLORS.slice(0, 1)).map(([k, label]) => (
              <div key={k} className="q-tpop-row">
                <span className="lbl" id={`pc-${k}`}>{label}</span>
                <span className="ctl">
                  <input type="color" className="q-swatch" value={/^#[0-9a-f]{6}$/i.test(color(k)) ? color(k) : "#000000"} onChange={(e) => setColor(k, e.target.value.toUpperCase())} aria-labelledby={`pc-${k}`} />
                  <input className="q-input sm q-mono" value={color(k)} onChange={(e) => setColor(k, e.target.value)} aria-labelledby={`pc-${k}`} />
                </span>
              </div>
            ))}
            {ratio != null && <div className="q-tpop-row"><span className="lbl">{t$("settings.theme.contrast")}</span>{ratio >= 4.5 ? <span className="q-chip success">{t$("settings.theme.contrastPassShort", { ratio: ratio.toFixed(1) })}</span> : <span className="q-chip danger">{t$("settings.theme.contrastFailShort", { ratio: ratio.toFixed(1) })}</span>}</div>}
          </>}
          {pop.target === "launcher" && <>
            <div className="q-tpop-row">
              <span className="lbl">{t$("settings.theme.position")}</span>
              <div className="q-tabs" role="tablist" aria-label={t$("settings.theme.positionAria")}>
                {(["left", "right"] as const).map((pos) => (
                  <button key={pos} type="button" role="tab" className="q-tab" aria-selected={lp === pos} onClick={() => set("launcher", { ...t.launcher, position: pos })}>{pos === "left" ? t$("settings.theme.bottomLeft") : t$("settings.theme.bottomRight")}</button>
                ))}
              </div>
            </div>
            <div className="q-tpop-row">
              <span className="lbl">{t$("settings.theme.offset")}</span>
              <span className="ctl">
                <input aria-label={t$("settings.theme.horizontalOffset")} className="q-input sm q-num" type="number" min={0} max={200} value={lx} onChange={(e) => set("launcher", { ...t.launcher, offsetX: clamp(Number(e.target.value)) })} style={{ width: 72, textAlign: "right" }} />
                <input aria-label={t$("settings.theme.verticalOffset")} className="q-input sm q-num" type="number" min={0} max={200} value={ly} onChange={(e) => set("launcher", { ...t.launcher, offsetY: clamp(Number(e.target.value)) })} style={{ width: 72, textAlign: "right" }} />
                <span className="q-muted">px</span>
              </span>
            </div>
          </>}
        </div>
      )}
      {drag && (
        <div className="q-guides" aria-hidden="true">
          <span className="q-guide h" style={{ bottom: ly + LAUNCHER / 2, [lp]: 0, width: lx }} />
          <span className="q-guide-lbl" style={{ bottom: ly + LAUNCHER / 2 + 6, [lp]: Math.max(4, lx / 2 - 30) }}>{t$("settings.theme.guideHorizontal", { value: lx })}</span>
          <span className="q-guide v" style={{ bottom: 0, [lp]: lx + LAUNCHER / 2, height: ly }} />
          <span className="q-guide-lbl" style={{ bottom: Math.max(4, ly / 2 - 10), [lp]: lx + LAUNCHER / 2 + 8 }}>{t$("settings.theme.guideVertical", { value: ly })}</span>
        </div>
      )}
    </div>
  );
}
