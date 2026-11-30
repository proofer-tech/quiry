import { ko } from "./i18n";

// 테마 토큰 -> CSS 변수. 위젯과 콘솔 컴포넌트는 --q-* 변수만 참조한다(하드코딩 색 금지).
export type Theme = {
  name?: string;
  greeting?: string;
  color?: Partial<Record<ColorKey, string>>;
  radius?: Partial<Record<RadiusKey, string>>;
  font?: { family?: string; fallback?: string; weights?: number[]; src?: Record<string, string> };
  logo?: { light?: string | null; dark?: string | null };
  launcher?: { position?: "left" | "right"; offsetX?: number; offsetY?: number; visible?: boolean }; // visible=false: 런처 없이 Quiry.open() 으로만 연다
};

// 값의 근거: 팀 프루퍼 WS 프로젝트/quiry/설계/디자인.md, quiry Design System (로고 톤, 2026-11-28 결정)
export type ColorKey =
  | "primary" | "primaryHover" | "primarySoft" | "onPrimary"
  | "ink" | "inkSub" | "surface" | "surfaceSoft" | "page" | "line" | "lineStrong" | "lineInput"
  | "success" | "successSoft" | "danger" | "dangerSoft" | "dangerFill" | "memo" | "memoSoft" | "memoInk";
export type RadiusKey = "control" | "card" | "panel" | "field" | "item" | "chip" | "bubble" | "launcher";

export const DEFAULT_THEME: Required<Pick<Theme, "color" | "radius" | "font">> & Theme = {
  name: "quiry",
  greeting: ko["widget.chat.defaultGreeting"], // 위젯은 이 값이거나 비면 기본 인사말을 로케일대로 보인다
  color: {
    primary: "#344FE0", primaryHover: "#0020B6", primarySoft: "#EEF2FF", onPrimary: "#FFFFFF",
    ink: "#0B1020", inkSub: "#5B6172", surface: "#FFFFFF", surfaceSoft: "#F6F7FA", page: "#F8F8F8",
    line: "#E9EBF2", lineStrong: "#CDD6FF", lineInput: "#8A90A2",
    success: "#2C7A47", successSoft: "#E7F6EC",
    danger: "#B42318", dangerSoft: "#FDECEB", dangerFill: "#D92D20",
    memo: "#9A6400", memoSoft: "#FFF3E0", memoInk: "#3D2A00",
  },
  // 로고 톤(2026-11-28): 각진 컨트롤과 카드, 둥근 것은 점, 아바타, 숫자 배지, 런처만
  radius: { control: "8px", card: "12px", panel: "16px", field: "8px", item: "8px", chip: "6px", bubble: "12px", launcher: "999px" },
  font: {
    family: "LINESeedKR",
    fallback: "-apple-system, \"Apple SD Gothic Neo\", \"Malgun Gothic\", sans-serif",
    src: { "400": "/fonts/LINESeedKR-Rg.woff2", "700": "/fonts/LINESeedKR-Bd.woff2" },
  },
  logo: { light: null, dark: null },
  launcher: { position: "right", offsetX: 24, offsetY: 24, visible: true },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
export function mergeTheme(...layers: unknown[]): Theme {
  const out: Record<string, unknown> = {};
  for (const l of [DEFAULT_THEME, ...layers]) {
    if (!isObj(l)) continue;
    for (const [k, v] of Object.entries(l)) {
      if (v === undefined) continue; // 저장된 테마의 빈 값이 기본값을 지우지 않게
      out[k] = isObj(v) && isObj(out[k]) ? { ...(out[k] as object), ...defined(v) } : v;
    }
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
