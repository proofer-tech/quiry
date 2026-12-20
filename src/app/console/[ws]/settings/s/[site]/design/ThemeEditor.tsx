"use client";

import { useEscape } from "@/hooks/useEscape";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DEFAULT_THEME, type ColorKey, type RadiusKey, type Theme } from "@/lib/theme";
import { colorLabel, radiusLabel } from "@/lib/settings/theme-validate";
import { t as tr, type Locale } from "@/lib/i18n";
import InheritSection from "@/components/console/InheritSection";
import { mountQuiry, quiry } from "@/components/embed/quiry";
import { useCopy } from "@/hooks/useCopy";
import PartnerBadge from "@/components/PartnerBadge";

const MAIN_KEYS: ColorKey[] = ["primary", "primaryHover", "primarySoft"];
const MORE_KEYS: ColorKey[] = ["onPrimary", "ink", "inkSub", "surface", "surfaceSoft", "page", "line", "lineStrong", "lineInput", "success", "successSoft", "danger", "dangerSoft", "dangerFill", "memo", "memoSoft", "memoInk"];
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
const POP_KEY: Record<Target, string> = { brand: "settings.site.faviconAndName", color: "settings.theme.colorSection", launcher: "settings.theme.launcher" };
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

// 섹션 틀. 컴포넌트 밖에 둬야 렌더마다 다시 만들어지지 않아 입력 포커스가 유지된다
function Sec({ p, title, sec, children }: { p: { locale: Locale; canEdit: boolean; inherit?: { own: { color: boolean; launcher: boolean }; setOwn: (s: "color" | "launcher", own: boolean) => Promise<boolean>; wsHref: string } }; title: string; sec: "color" | "launcher"; children: ReactNode }) {
  const t$ = (key: string, vars?: Record<string, string | number>) => tr(p.locale, key, vars);
  return p.inherit ? (
    <InheritSection title={title} own={p.inherit.own[sec]} locked={!p.canEdit} setOwn={(on) => p.inherit!.setOwn(sec, on)} wsHref={p.inherit.wsHref}
      wsLabel={t$("settings.site.inherit.from", { where: t$("settings.site.inherit.whereDesign") })} same={t$("settings.site.inherit.same")} ownLabel={t$("settings.site.inherit.own")}
      ariaLabel={t$("settings.site.inherit.aria", { name: title })}>{children}</InheritSection>
  ) : <section className="q-sec"><h2>{title}</h2>{children}</section>;
}

// 테마 편집: 폼과 이 페이지에 실제로 뜬 위젯. 런처를 끌어 위치를 정하고, 위젯에 마우스를 올리면 그 자리의 설정 팝오버가 뜬다
export default function ThemeEditor(p: {
  locale: Locale;
  initial: Theme;
  preview: { ws: string; widget: string } | null;
  site: { name: string; icon: string | null; basicHref: string };
  canEdit: boolean;
  // 사이트 디자인 탭만 준다(섹션마다 같게/따로). 워크스페이스 디자인은 없이 쓴다
  inherit?: { own: { color: boolean; launcher: boolean }; setOwn: (section: "color" | "launcher", own: boolean) => Promise<boolean>; wsHref: string };
  saveTheme: (raw: string) => Promise<{ ok: boolean; errors?: string[] }>;
  // 워크스페이스 디자인만 준다. quiry 표시는 Business 만 끌 수 있고 토글은 바로 저장한다
  brand?: { partner: boolean; hide: boolean; save: (hide: boolean) => Promise<boolean> };
}) {
  const L = p.locale;
  const t$ = (key: string, vars?: Record<string, string | number>) => tr(L, key, vars);
  const MAIN_COLORS = MAIN_KEYS.map((k): [ColorKey, string] => [k, colorLabel(L, k)]);
  const MORE_COLORS = MORE_KEYS.map((k): [ColorKey, string] => [k, colorLabel(L, k)]);
  const RADII = RADIUS_KEYS.map((k): [RadiusKey, string] => [k, radiusLabel(L, k)]);
  // 같게인 섹션은 잠겨 있어 값을 바꿀 수 없다(폼, 팝오버, 런처 끌기 모두)
  const canColor = p.canEdit && (p.inherit?.own.color ?? true), canLauncher = p.canEdit && (p.inherit?.own.launcher ?? true);
  const [brandOff, setBrandOff] = useState(p.brand?.hide ?? false);
  const [t, setT] = useState<Theme>(p.initial);
  const [saved, setSaved] = useState<Theme>(p.initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [drag, setDrag] = useState(false);
  const { copied, copy } = useCopy();
  const [pop, setPop] = useState<Pop | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hover = useRef<"frame" | "launcher" | "pop" | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const color = (k: ColorKey) => t.color?.[k] ?? DEFAULT_THEME.color[k] ?? "";
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => { if (!(k === "launcher" ? canLauncher : canColor)) return; setT((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setColor = (k: ColorKey, v: string) => set("color", { ...t.color, [k]: v });
  const setRadius = (k: RadiusKey, v: string) => set("radius", { ...t.radius, [k]: v });
  const setFont = (patch: Partial<NonNullable<Theme["font"]>>) => set("font", { ...t.font, ...patch });
  const dirty = useMemo(() => JSON.stringify(t) !== JSON.stringify(saved), [t, saved]);
  const changes = useMemo(() => (Object.keys({ ...t, ...saved }) as (keyof Theme)[]).filter((k) => JSON.stringify(t[k]) !== JSON.stringify(saved[k])).length, [t, saved]);
  const ratio = contrast(color("primary"), color("onPrimary"));

  // 편집 중인 위젯을 이 페이지에 미리보기 모드로 띄운다
  // 미리보기 스위치: 끈 상태는 이 브라우저에 기억한다(두 디자인 화면 공통 키)
  const [pvOn, setPvOn] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("quiry.themePreview") === "off") setPvOn(false); } catch {} }, []);
  const togglePv = (on: boolean) => { setPvOn(on); try { localStorage.setItem("quiry.themePreview", on ? "on" : "off"); } catch {} if (!on) setPop(null); };
  const pvWs = pvOn ? p.preview?.ws : undefined, pvWidget = pvOn ? p.preview?.widget : undefined;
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
    if ((target === "color" && !canColor) || (target === "launcher" && !canLauncher)) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const pr = parts().panel?.getBoundingClientRect() ?? parts().launcher?.getBoundingClientRect();
    if (!pr) return;
    const onRight = pr.left + pr.width / 2 > window.innerWidth / 2;
    const left = onRight ? Math.max(8, pr.left - POP_W - 12) : Math.min(window.innerWidth - POP_W - 8, pr.right + 12);
    const top = Math.max(16, Math.min(y, window.innerHeight - 380));
    setPop((cur) => ({ target, top, left, pinned: pinned || (cur?.pinned && cur.target === target) || false }));
  }, [canColor, canLauncher]);
  const closeSoon = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { if (!hover.current) setPop((cur) => (cur?.pinned ? cur : null)); }, 280);
  }, []);
  const keepOpen = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };

  useEffect(() => {
    if (!pvWidget || !p.canEdit) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (e.origin !== location.origin || !d || d.quiry !== true || typeof d.type !== "string" || !d.type.startsWith("edit-")) return;
      if (d.type === "edit-leave") { if (hover.current === "frame") hover.current = null; return closeSoon(); }
      hover.current = "frame";
      const frame = parts().panel?.querySelector("iframe")?.getBoundingClientRect();
      if (!frame || !d.rect || !(d.target in POP_KEY)) return;
      openPop(d.target as Target, frame.top + d.rect.y, d.type === "edit-pin");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [pvWidget, p.canEdit, openPop, closeSoon]);
  useEscape(() => setPop(null), !!pvWidget && p.canEdit, "window");

  // 런처 끌기: 놓는 자리에 따라 왼쪽, 오른쪽과 여백이 정해진다
  useEffect(() => {
    if (!pvWidget || !p.canEdit) return;
    let el: HTMLElement | null = null;
    let grab = { dx: 0, dy: 0 };
    const move = (e: PointerEvent) => {
      if (!canLauncher) return;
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
  }, [pvWidget, openPop, closeSoon, canLauncher]);

  const applyPreset = useCallback((c: [string, string, string]) => {
    if (!canColor) return;
    setT((cur) => ({ ...cur, color: { ...cur.color, primary: c[0], primaryHover: c[1], primarySoft: c[2] } }));
    setMsg(null);
  }, [canColor]);

  const shown = t.launcher?.visible !== false;
  const lp = t.launcher?.position ?? "right", lx = t.launcher?.offsetX ?? 24, ly = t.launcher?.offsetY ?? 24;

  return (
    <div>
      {p.preview && (
        <div className="pvtg" style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
          <label className="q-sw">
            <span className="q-sw-l">{t$("settings.theme.preview")}</span>
            <input type="checkbox" role="switch" checked={pvOn} onChange={(e) => togglePv(e.target.checked)} />
            <span className="q-sw-t" aria-hidden="true" />
          </label>
        </div>
      )}
      <fieldset disabled={!p.canEdit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <Sec p={p} title={t$("settings.theme.colorSection")} sec="color">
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
            </div>
          </details>
        </Sec>

        <Sec p={p} title={t$("settings.theme.launcher")} sec="launcher">
          <div className="q-frow">
            <span className="lbl">{t$("settings.theme.visible")}</span>
            <label className="q-sw">
              <input type="checkbox" role="switch" checked={shown} aria-label={t$("settings.theme.launcherVisible")} onChange={(e) => set("launcher", { ...t.launcher, visible: e.target.checked })} />
              <span className="q-sw-t" aria-hidden="true" />
              <span className="q-sw-l">{t$(shown ? "console.common.switchOn" : "console.common.switchOff")}</span>
            </label>
          </div>
          {!shown && (
            <div className="q-frow top">
              <span className="lbl">{t$("settings.theme.openHow")}</span>
              <div className="q-field" style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <p className="q-field-desc">{t$("settings.theme.openHowDesc")}</p>
                <pre className="q-code">{t$("settings.theme.openCode")}</pre>
                <span className="q-actions">
                  <button type="button" className="q-btn outline xs" onClick={() => copy(t$("settings.theme.openCode"), "open")}>{copied === "open" ? t$("common.copied") : t$("settings.widgets.copyCode")}</button>
                  <a className="q-link" href={L === "en" ? "/en/docs/install" : "/docs/install"} target="_blank" rel="noreferrer">{t$("settings.theme.installGuide")}</a>
                </span>
              </div>
            </div>
          )}
          {shown && <>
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
          </>}
          {p.brand && (() => { const b = p.brand; const locked = !b.partner; return (
            <div className="q-frow" style={locked ? { opacity: 0.6 } : undefined}>
              <span className="lbl">{t$("settings.theme.brand")}{locked && <PartnerBadge className="ml8" label={t$("settings.theme.brandChip")} />}</span>
              <div className="q-field" style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <input type="checkbox" role="switch" checked={!brandOff} disabled={locked || !p.canEdit || pending}
                    onChange={(e) => start(async () => { const next = !e.target.checked; setErr(null); if (await b.save(next)) setBrandOff(next); else setErr(t$("settings.theme.brandSaveFail")); })} />
                  {t$("settings.theme.brand")}
                </label>
                <p className="q-field-desc">{t$(locked ? "settings.theme.brandDescFree" : "settings.theme.brandDescPartner")}</p>
              </div>
            </div>); })()}
        </Sec>

        <div className="q-actions q-foot">
          <button type="button" className="q-btn" disabled={pending || !dirty} aria-busy={pending} onClick={() => start(async () => {
            setErr(null); setMsg(null);
            const r = await p.saveTheme(JSON.stringify(t));
            if (r.ok) { setSaved(t); setMsg(t$("common.saved")); }
            else setErr(t$("settings.theme.saveErrors", { fields: (r.errors ?? []).join(", ") }));
          })}>{pending ? t$("common.saving") : t$("common.save")}</button>
          <span className="end" role="status">
            {err ? <span className="q-err">{err}</span> : msg ? <span className="q-chip success">{msg}</span> : dirty ? <span className="q-muted">{t$("settings.theme.unsavedChanges", { count: changes })}</span> : null}
          </span>
        </div>
      </fieldset>

      {pop && p.canEdit && (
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
              <span className="lbl">{t$("settings.site.favicon")}</span>
              <span className="ctl">
                {p.site.icon ? <img src={p.site.icon} alt="" className="q-tpop-logo" /> : <span className="q-rail-logo" style={{ width: 32, height: 32, margin: 0 }} aria-hidden="true">{(p.site.name.trim()[0] ?? "?").toUpperCase()}</span>}
                <a className="q-btn outline xs" href={p.site.basicHref}>{t$("settings.site.editInBasic")}</a>
              </span>
            </div>
            <label className="q-tpop-row"><span className="lbl">{t$("common.name")}</span><input className="q-input sm" value={p.site.name} readOnly /></label>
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
      {!shown && pvWidget && (
        <span className="q-chip brand" style={{ position: "fixed", zIndex: 4, [lp]: lx, bottom: `calc(${ly}px + min(700px, 100vh - 120px) + 8px)` }}>{t$("settings.theme.openedByCode")}</span>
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
