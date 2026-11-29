// 사이트(widgets 행)별 값을 기존 읽기 함수가 받는 settings 모양으로 바꾼다. 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다.
// 응대 표시, 위젯 언어, 운영 시간, 알림은 사이트 값만 쓴다(워크스페이스 값은 컬럼이 아직 없는 옛 행의 대비책일 뿐이다).
export type SiteRow = {
  name?: string | null; display_name?: string | null; favicon_url?: string | null;
  agent_source?: string | null; agent_display?: string | null; agent_avatar?: string | null; widget_locale?: string | null;
  business_hours?: unknown; privacy_url?: string | null; intro_title?: string | null; intro_body?: string | null;
  notify_operator?: unknown; notify_contact?: unknown; mail_from_name?: string | null; mail_reply_to?: string | null;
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
export function agentSubject(ws: Ws & { settings?: Obj | null }, site: SiteRow | null | undefined) {
  const settings = siteSettings(ws.settings, site);
  if (!site || site.agent_source === "workspace") {
    const logo = (ws.theme as { logo?: { light?: unknown } } | null)?.logo?.light ?? null;
    return { name: ws.name, theme: { name: ws.name, logo: { light: logo } }, settings };
  }
  const name = site.display_name?.trim() || site.name?.trim() || ws.name;
  return { name: ws.name, theme: { name, logo: { light: site.favicon_url ?? null } }, settings };
}

// 메일 보내는 사람. 이름에 헤더를 깨는 글자는 뺀다
export const mailFrom = (site: SiteRow | null | undefined, addr: string) => {
  const n = (site?.mail_from_name ?? "").replace(/[<>"\\\r\n,;:@]/g, " ").replace(/\s+/g, " ").trim();
  return n ? `${n} <${addr}>` : undefined;
};
