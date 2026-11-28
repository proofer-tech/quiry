import type { ColorKey, RadiusKey, Theme } from "../theme";

// 테마 저장 전 검증: 아는 키만, 값 형식 확인(CSS 주입 방지)
const COLOR_KEYS: ColorKey[] = ["primary", "primaryHover", "primarySoft", "onPrimary", "ink", "inkSub", "surface", "surfaceSoft", "page", "line", "lineStrong", "lineInput", "success", "successSoft", "danger", "dangerSoft", "dangerFill", "memo", "memoSoft"];
// 저장 오류에 영문 키가 나오지 않도록 키별 한국어 이름을 둔다. 편집기 라벨도 여기서 가져간다
export const COLOR_LABEL: Record<ColorKey, string> = {
  primary: "주 색", primaryHover: "눌렀을 때", primarySoft: "옅은 면", onPrimary: "주 색 위 글자", ink: "본문 글자", inkSub: "보조 글자", surface: "바탕", surfaceSoft: "옅은 바탕", page: "콘솔 바탕",
  line: "선", lineStrong: "강조 선", lineInput: "입력 테두리", success: "확인 글자", successSoft: "확인 면", danger: "오류 글자", dangerSoft: "오류 면", dangerFill: "위험 버튼", memo: "내부 메모 글자", memoSoft: "내부 메모 면",
};
export const RADIUS_LABEL: Record<RadiusKey, string> = { control: "버튼, 입력", card: "카드", panel: "위젯 패널", field: "여러 줄 입력", item: "메뉴 항목", chip: "칩, 배지", bubble: "메시지", launcher: "런처" };
const FONT_WEIGHT_LABEL: Record<string, string> = { "300": "가는", "400": "보통 400", "500": "중간", "700": "굵게 700", "800": "아주 굵은" };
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
    if (isColor(v)) out.color[k] = v; else errors.push(`${COLOR_LABEL[k]} 값`);
  }
  out.radius = {};
  for (const k of RADIUS_KEYS) {
    const v = t.radius?.[k];
    if (v == null || v === "") continue;
    if (isRadius(v)) out.radius[k] = v; else errors.push(`${RADIUS_LABEL[k]} 모서리`);
  }
  const fam = text(t.font?.family, 60)?.replace(/["';{}]/g, "");
  const src: Record<string, string> = {};
  for (const [w, u] of Object.entries(t.font?.src ?? {})) {
    if (!u) continue;
    if (["300", "400", "500", "700", "800"].includes(w) && isUrl(u)) src[w] = u as string; else errors.push(`${FONT_WEIGHT_LABEL[w] ?? w} 서체 주소`);
  }
  out.font = { family: fam || undefined, fallback: text(t.font?.fallback, 200)?.replace(/[;{}]/g, "") || undefined, src: Object.keys(src).length ? src : undefined };
  out.logo = {
    light: t.logo?.light ? (isUrl(t.logo.light) ? t.logo.light : (errors.push("로고"), null)) : null,
    dark: t.logo?.dark ? (isUrl(t.logo.dark) ? t.logo.dark : (errors.push("주 색 위 로고"), null)) : null,
  };
  const pos = t.launcher?.position === "left" ? "left" : "right";
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(200, Math.round(Number(v)))) : d);
  out.launcher = { position: pos, offsetX: num(t.launcher?.offsetX, 24), offsetY: num(t.launcher?.offsetY, 24) };
  return { theme: out, errors };
}
