import type { ColorKey, RadiusKey, Theme } from "../theme";

// 테마 저장 전 검증: 아는 키만, 값 형식 확인(CSS 주입 방지)
const COLOR_KEYS: ColorKey[] = ["primary", "primaryHover", "primarySoft", "onPrimary", "ink", "inkSub", "surface", "surfaceSoft", "page", "line", "lineStrong", "lineInput", "success", "successSoft", "danger", "dangerSoft", "dangerFill", "memo", "memoSoft"];
const RADIUS_KEYS: RadiusKey[] = ["control", "card", "panel", "field", "item", "chip", "bubble", "launcher"];
const isColor = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v);
const isRadius = (v: unknown) => typeof v === "string" && /^\d{1,4}(\.\d+)?(px|rem|%)$/.test(v);
const isUrl = (v: unknown) => typeof v === "string" && /^https:\/\/[^\s"'<>()]+$/.test(v) && v.length <= 500;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>]/g, "").trim().slice(0, max) : undefined);

export function sanitizeTheme(input: unknown): { theme: Theme; errors: string[] } {
  const t = (input ?? {}) as Theme & Record<string, unknown>;
  const errors: string[] = [];
  const out: Theme = {};
  out.name = text(t.name, 40) || undefined;
  out.greeting = text(t.greeting, 200) || undefined;
  out.color = {};
  for (const k of COLOR_KEYS) {
    const v = t.color?.[k];
    if (v == null || v === "") continue;
    if (isColor(v)) out.color[k] = v; else errors.push(`색 ${k}`);
  }
  out.radius = {};
  for (const k of RADIUS_KEYS) {
    const v = t.radius?.[k];
    if (v == null || v === "") continue;
    if (isRadius(v)) out.radius[k] = v; else errors.push(`라운드 ${k}`);
  }
  const fam = text(t.font?.family, 60)?.replace(/["';{}]/g, "");
  const src: Record<string, string> = {};
  for (const [w, u] of Object.entries(t.font?.src ?? {})) {
    if (!u) continue;
    if (["300", "400", "500", "700", "800"].includes(w) && isUrl(u)) src[w] = u as string; else errors.push(`서체 주소 ${w}`);
  }
  out.font = { family: fam || undefined, fallback: text(t.font?.fallback, 200)?.replace(/[;{}]/g, "") || undefined, src: Object.keys(src).length ? src : undefined };
  out.logo = {
    light: t.logo?.light ? (isUrl(t.logo.light) ? t.logo.light : (errors.push("밝은 로고"), null)) : null,
    dark: t.logo?.dark ? (isUrl(t.logo.dark) ? t.logo.dark : (errors.push("어두운 로고"), null)) : null,
  };
  const pos = t.launcher?.position === "left" ? "left" : "right";
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(200, Math.round(Number(v)))) : d);
  out.launcher = { position: pos, offsetX: num(t.launcher?.offsetX, 24), offsetY: num(t.launcher?.offsetY, 24) };
  return { theme: out, errors };
}
