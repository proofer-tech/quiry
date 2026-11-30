import { t, type Locale } from "../i18n";
import type { ColorKey, RadiusKey, Theme } from "../theme";

// 테마 저장 전 검증: 아는 키만, 값 형식 확인(CSS 주입 방지)
const COLOR_KEYS: ColorKey[] = ["primary", "primaryHover", "primarySoft", "onPrimary", "ink", "inkSub", "surface", "surfaceSoft", "page", "line", "lineStrong", "lineInput", "success", "successSoft", "danger", "dangerSoft", "dangerFill", "memo", "memoSoft", "memoInk"];
// 저장 오류에 영문 키가 나오지 않도록 키별 이름을 둔다. 편집기 라벨도 여기서 가져간다
export const colorLabel = (locale: Locale, k: ColorKey) => t(locale, `settings.theme.color.${k}`);
export const radiusLabel = (locale: Locale, k: RadiusKey) => t(locale, `settings.theme.radius.${k}`);
const FONT_WEIGHTS = ["300", "400", "500", "700", "800"];
const RADIUS_KEYS: RadiusKey[] = ["control", "card", "panel", "field", "item", "chip", "bubble", "launcher"];
const isColor = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v);
const isRadius = (v: unknown) => typeof v === "string" && /^\d{1,4}(\.\d+)?(px|rem|%)$/.test(v);
const isUrl = (v: unknown) => typeof v === "string" && /^https:\/\/[^\s"'<>()]+$/.test(v) && v.length <= 500;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>]/g, "").trim().slice(0, max) : undefined);

export function sanitizeTheme(input: unknown, locale: Locale): { theme: Theme; errors: string[] } {
  const th = (input ?? {}) as Theme & Record<string, unknown>;
  const errors: string[] = [];
  const out: Theme = {};
  out.name = text(th.name, 40) || undefined;
  out.greeting = text(th.greeting, 200) || undefined;
  out.color = {};
  for (const k of COLOR_KEYS) {
    const v = th.color?.[k];
    if (v == null || v === "") continue;
    if (isColor(v)) out.color[k] = v; else errors.push(t(locale, "settings.validation.colorValue", { label: colorLabel(locale, k) }));
  }
  out.radius = {};
  for (const k of RADIUS_KEYS) {
    const v = th.radius?.[k];
    if (v == null || v === "") continue;
    if (isRadius(v)) out.radius[k] = v; else errors.push(t(locale, "settings.validation.radiusValue", { label: radiusLabel(locale, k) }));
  }
  const fam = text(th.font?.family, 60)?.replace(/["';{}]/g, "");
  const src: Record<string, string> = {};
  for (const [w, u] of Object.entries(th.font?.src ?? {})) {
    if (!u) continue;
    if (FONT_WEIGHTS.includes(w) && isUrl(u)) src[w] = u as string; else errors.push(t(locale, "settings.validation.fontUrl", { weight: FONT_WEIGHTS.includes(w) ? t(locale, `settings.theme.fontWeight.${w}`) : w }));
  }
  out.font = { family: fam || undefined, fallback: text(th.font?.fallback, 200)?.replace(/[;{}]/g, "") || undefined, src: Object.keys(src).length ? src : undefined };
  out.logo = {
    light: th.logo?.light ? (isUrl(th.logo.light) ? th.logo.light : (errors.push(t(locale, "settings.general.logo")), null)) : null,
    dark: th.logo?.dark ? (isUrl(th.logo.dark) ? th.logo.dark : (errors.push(t(locale, "settings.theme.logoOnPrimary")), null)) : null,
  };
  const pos = th.launcher?.position === "left" ? "left" : "right";
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(200, Math.round(Number(v)))) : d);
  out.launcher = { position: pos, offsetX: num(th.launcher?.offsetX, 24), offsetY: num(th.launcher?.offsetY, 24), visible: th.launcher?.visible !== false };
  return { theme: out, errors };
}
