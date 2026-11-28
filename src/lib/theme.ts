// 테마 토큰 -> CSS 변수. 위젯과 콘솔 컴포넌트는 --q-* 변수만 참조한다(하드코딩 색 금지).
export type Theme = {
  name?: string;
  greeting?: string;
  color?: Partial<Record<"primary" | "primaryHover" | "primarySoft" | "onPrimary" | "ink" | "inkSub" | "surface" | "surfaceSoft" | "line" | "danger", string>>;
  radius?: Partial<Record<"control" | "card" | "bubble" | "launcher", string>>;
  font?: { family?: string; fallback?: string; weights?: number[]; src?: Record<string, string> };
  logo?: { light?: string | null; dark?: string | null };
  launcher?: { position?: "left" | "right"; offsetX?: number; offsetY?: number };
};

export const DEFAULT_THEME: Required<Pick<Theme, "color" | "radius" | "font">> & Theme = {
  name: "quiry",
  greeting: "안녕하세요. 무엇이든 편하게 남겨 주세요.",
  color: {
    primary: "#344FE0", primaryHover: "#0020B6", primarySoft: "#EEF2FF", onPrimary: "#FFFFFF",
    ink: "#0B1020", inkSub: "#5B6172", surface: "#FFFFFF", surfaceSoft: "#F6F7FA", line: "#E9EBF2", danger: "#E5484D",
  },
  radius: { control: "6px", card: "8px", bubble: "16px", launcher: "999px" },
  font: { family: "system-ui", fallback: "-apple-system, \"Apple SD Gothic Neo\", \"Malgun Gothic\", sans-serif" },
  logo: { light: null, dark: null },
  launcher: { position: "right", offsetX: 20, offsetY: 20 },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function mergeTheme(...layers: unknown[]): Theme {
  const out: Record<string, unknown> = {};
  for (const l of [DEFAULT_THEME, ...layers]) {
    if (!isObj(l)) continue;
    for (const [k, v] of Object.entries(l)) out[k] = isObj(v) && isObj(out[k]) ? { ...(out[k] as object), ...v } : v;
  }
  return out as Theme;
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const safe = (v: string) => v.replace(/[;{}<>]/g, "");

export function themeCss(t: Theme, selector = ":root") {
  const vars: string[] = [];
  for (const [k, v] of Object.entries(t.color ?? {})) if (v) vars.push(`--q-${kebab(k)}:${safe(v)}`);
  for (const [k, v] of Object.entries(t.radius ?? {})) if (v) vars.push(`--q-radius-${k}:${safe(v)}`);
  const fam = t.font?.family ? `"${safe(t.font.family)}", ${safe(t.font.fallback ?? "")}` : safe(t.font?.fallback ?? "sans-serif");
  vars.push(`--q-font:${fam}`);
  const faces = Object.entries(t.font?.src ?? {})
    .map(([w, url]) => `@font-face{font-family:"${safe(t.font!.family!)}";src:url("${safe(url)}") format("woff2");font-weight:${Number(w)};font-display:swap}`)
    .join("");
  return `${faces}${selector}{${vars.join(";")}}`;
}
