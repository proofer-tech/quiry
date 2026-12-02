// 사이트(widgets 행)별 값을 기존 읽기 함수가 받는 settings 모양으로 바꾼다. 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다.
// 응대 표시, 위젯 언어, 운영 시간, 알림은 사이트 값만 쓴다(워크스페이스 값은 컬럼이 아직 없는 옛 행의 대비책일 뿐이다).
export type SiteRow = {
  name?: string | null; display_name?: string | null; favicon_url?: string | null;
  agent_source?: string | null; agent_display?: string | null; agent_avatar?: string | null; widget_locale?: string | null;
  business_hours?: unknown; privacy_url?: string | null; intro_title?: string | null; intro_body?: string | null; contact_required?: unknown;
  notify_operator?: unknown; notify_contact?: unknown; mail_from_name?: string | null; mail_reply_to?: string | null;
  faq?: unknown; theme_override?: unknown; overrides?: string[] | null; overrides_seen?: string[] | null;
};
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

// site 가 없으면(사이트 없는 옛 문의) 워크스페이스 값 그대로
export function siteSettings(wsSettings: Obj | null | undefined, site: SiteRow | null | undefined): Obj {
  const ws = wsSettings ?? {};
  if (!site) return ws;
  return {
    ...ws,
    agent_display: site.agent_display ?? ws.agent_display, agent_avatar: site.agent_avatar ?? ws.agent_avatar,
    widget_locale: site.widget_locale ?? ws.widget_locale,
    businessHours: site.business_hours !== undefined ? site.business_hours : ws.businessHours,
    operatorNotify: site.notify_operator !== undefined ? obj(site.notify_operator) : ws.operatorNotify,
    contactNotify: site.notify_contact !== undefined ? obj(site.notify_contact) : ws.contactNotify,
  };
}

type Ws = { name: string; theme?: unknown };
// 고객에게 보일 "누구" 한 벌. 사이트면 사이트 이름과 파비콘, 워크스페이스면 워크스페이스 이름과 로고.
// customerView 가 받는 Ws 모양(name, theme.name, theme.logo.light, settings)으로 돌려준다.
const wsLogo = (ws: Ws) => (ws.theme as { logo?: { light?: string | null } } | null)?.logo?.light ?? null;
export function agentSubject(ws: Ws & { settings?: Obj | null }, site: SiteRow | null | undefined) {
  const settings = siteSettings(ws.settings, site);
  if (!site || site.agent_source === "workspace") {
    const logo = (ws.theme as { logo?: { light?: unknown } } | null)?.logo?.light ?? null;
    return { name: ws.name, theme: { name: ws.name, logo: { light: logo } }, settings };
  }
  const name = site.display_name?.trim() || site.name?.trim() || ws.name;
  return { name: ws.name, theme: { name, logo: { light: site.favicon_url || wsLogo(ws) } }, settings }; // 파비콘이 비면 워크스페이스 로고
}

// 메일 보내는 사람. 이름에 헤더를 깨는 글자는 뺀다
export const mailFrom = (site: SiteRow | null | undefined, addr: string) => {
  const n = (site?.mail_from_name ?? "").replace(/[<>"\\\r\n,;:@]/g, " ").replace(/\s+/g, " ").trim();
  return n ? `${n} <${addr}>` : undefined;
};

// ---- 워크스페이스 기본값과 사이트 덮어쓰기 ----
// 섹션 키 -> 묶는 컬럼. color, launcher 는 테마(workspaces.theme, widgets.theme_override)의 키다.
export const SECTION_COLS = {
  responder: ["agent_source", "agent_display", "agent_avatar"], locale: ["widget_locale"], hours: ["business_hours"], privacy: ["privacy_url"],
  intro: ["intro_title", "intro_body"], contact: ["contact_required"], faq: ["faq"], timing: ["notify_contact", "notify_operator"], mail: ["mail_from_name", "mail_reply_to"],
} as const;
export const THEME_SECTION_KEYS = { color: ["color", "radius", "font"], launcher: ["launcher"] } as const;
export type Section = keyof typeof SECTION_COLS | keyof typeof THEME_SECTION_KEYS;
export const isSection = (v: unknown): v is Section => typeof v === "string" && (v in SECTION_COLS || v in THEME_SECTION_KEYS);
// 워크스페이스에서 읽는 컬럼(기본값). theme 은 이름과 로고도 담는다
export const WS_DEFAULT_COLS = "defaults_seeded_at,theme,privacy_url,agent_source,agent_display,agent_avatar,widget_locale,business_hours,intro_title,intro_body,contact_required,faq,notify_operator,notify_contact,mail_from_name,mail_reply_to";
export type WsDefaults = SiteRow & { theme?: unknown; defaults_seeded_at?: string | null };

// 사이트가 실제로 쓰는 값. 섹션이 overrides 에 있으면 사이트 값, 없으면 워크스페이스 값을 담아 돌려준다.
// theme_override 는 따로 두는 색과 런처 키만 남기므로 mergeTheme(ws.theme, 이 값)이 최종 테마다.
// 사이트 값을 읽는 서버 코드(위젯, 고객 알림, 알림 메일, 멤버 알림 묶음)는 모두 이 함수를 거친다.
export function effectiveSite<S extends SiteRow>(ws: WsDefaults | null | undefined, site: S): S {
  if (!ws || ws.defaults_seeded_at === undefined) return site; // 마이그레이션 전(컬럼 없음)은 사이트 값 그대로
  const own = new Set(site.overrides ?? []);
  const out: Record<string, unknown> = { ...site };
  for (const [sec, cols] of Object.entries(SECTION_COLS)) {
    if (own.has(sec)) continue;
    for (const c of cols) out[c] = (ws as Record<string, unknown>)[c];
  }
  const keep: Obj = { ...obj(site.theme_override) };
  for (const [sec, keys] of Object.entries(THEME_SECTION_KEYS)) if (!own.has(sec)) for (const k of keys) delete keep[k];
  out.theme_override = keep;
  return out as S;
}

// 사이트에 그 섹션의 값이 없다고 보는 기준(섹션마다). 비어 있을 때만 따로로 켜면서 워크스페이스 값을 복사하고, 값이 있으면 그 값을 쓴다.
// 문자열은 null 이나 공백뿐, 배열은 길이 0, 객체는 null. 묶음 섹션(responder, intro, timing, mail)은 묶은 컬럼이 모두 비어야 비어 있다.
// 색은 theme_override 에 color, radius, font 가 하나도 없을 때, 런처는 launcher 가 없을 때 비어 있다.
const DEFAULT_CONTACT = JSON.stringify({ name: true, email: false, phone: false });
// contact_required 는 기본값 그대로면 비어 있다고 본다(항상 값이 있는 칸이라)
const blank = (v: unknown) => v == null || (v && typeof v === "object" && !Array.isArray(v) && JSON.stringify({ name: true, email: false, phone: false, ...(v as object) }) === DEFAULT_CONTACT) || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
export function sectionBlank(site: SiteRow, sec: Section): boolean {
  if (sec in SECTION_COLS) return SECTION_COLS[sec as keyof typeof SECTION_COLS].every((c) => blank((site as Record<string, unknown>)[c]));
  const to = obj(site.theme_override);
  return THEME_SECTION_KEYS[sec as keyof typeof THEME_SECTION_KEYS].every((k) => to[k] === undefined);
}

// 같게 -> 따로: overrides 에 섹션을 넣는다. 사이트에 이미 값이 있으면 그 값으로 시작하고(kept_site),
// 비어 있을 때만 워크스페이스 값을 복사한다(copied_workspace). 이미 따로면 null
export function startOverridePatch(ws: WsDefaults, site: SiteRow, sec: Section): { patch: Record<string, unknown>; source: "kept_site" | "copied_workspace" } | null {
  const cur = site.overrides ?? [], seen = site.overrides_seen ?? [];
  if (cur.includes(sec)) return null;
  const patch: Record<string, unknown> = { overrides: [...cur, sec] };
  if (!seen.includes(sec)) patch.overrides_seen = [...seen, sec];
  if (!sectionBlank(site, sec)) return { patch, source: "kept_site" };
  if (sec in SECTION_COLS) for (const c of SECTION_COLS[sec as keyof typeof SECTION_COLS]) patch[c] = (ws as Record<string, unknown>)[c] ?? null;
  else {
    const wt = obj(ws.theme), to = { ...obj(site.theme_override) };
    for (const k of THEME_SECTION_KEYS[sec as keyof typeof THEME_SECTION_KEYS]) { if (wt[k] !== undefined) to[k] = wt[k]; else delete to[k]; }
    patch.theme_override = to;
  }
  return { patch, source: "copied_workspace" };
}
// 따로 -> 같게: overrides 에서만 뺀다. 사이트 값은 지우지 않는다
export const endOverridePatch = (site: SiteRow, sec: Section) => ({ overrides: (site.overrides ?? []).filter((x) => x !== sec) });
