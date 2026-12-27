// 설정 화면의 앱별 메뉴(순수 함수). 시안 CmpSettingsSide, CmpSettingsSideApps.
// 설정을 연 앱은 쿼리 ?app= 또는 /settings/app/<앱>/... 주소로 안다. 없으면 문의다.
// family 는 앱이 아니라 패밀리 첫 화면에서 연 설정(앱 설정 묶음 없음). 고르는 입력은 쿼리 ?app=family 하나뿐이다(76256565 로 주소가 정해지면 여기에 연결)
export type SettingsApp = "inquiry" | "lead" | "form" | "send" | "link" | "term" | "family";
export const SETTINGS_APPS: readonly SettingsApp[] = ["inquiry", "lead", "form", "send", "link", "term", "family"];
export const isSettingsApp = (v: unknown): v is SettingsApp => typeof v === "string" && (SETTINGS_APPS as readonly string[]).includes(v);

// 앱 설정 항목: href 는 /console/<ws>/settings 뒤에 붙는다. 본문은 앱마다 하위 티켓이 채운다(문의 4개만 지금 화면이 있다)
// perm 이 배열이면 그 가운데 하나만 있어도 보인다
export const APP_ITEMS: Record<SettingsApp, { href: string; label: string; perm: string | string[] | null }[]> = {
  inquiry: [
    { href: "", label: "settings.nav.general", perm: "workspace.settings" },
    { href: "/design", label: "settings.nav.design", perm: "workspace.settings" },
    { href: "/conversation", label: "settings.nav.conversation", perm: "workspace.settings" },
    { href: "/notifications", label: "settings.nav.notifications", perm: "workspace.settings" },
  ],
  lead: [
    { href: "/app/lead/fields", label: "settings.app.lead.fields", perm: null },
    { href: "/app/lead/import", label: "settings.app.lead.import", perm: ["contact.edit", "workspace.export"] },
  ],
  form: [{ href: "/app/form/defaults", label: "settings.app.form.defaults", perm: null }],
  send: [
    { href: "/app/send/start", label: "settings.app.send.start", perm: null },
    { href: "/app/send/sender", label: "settings.app.send.sender", perm: null },
    { href: "/app/send/domain", label: "settings.app.send.domain", perm: null },
    { href: "/app/send/unsub", label: "settings.app.send.unsub", perm: null },
  ],
  link: [],
  term: [{ href: "/app/term/notice", label: "settings.app.term.notice", perm: null }],
  family: [],
};

export const isFamilyMode = (query: string | null | undefined) => query === "family";

// 주소에서 앱 찾기: 쿼리 app 이 먼저, 그다음 /settings/app/<앱>/ 경로, 없으면 문의
export function appFromUrl(path: string, query: string | null | undefined): SettingsApp {
  if (isSettingsApp(query)) return query;
  const m = /\/settings\/app\/([a-z]+)(\/|$)/.exec(path);
  return m && isSettingsApp(m[1]) ? m[1] : "inquiry";
}

// 앱 레일의 설정 버튼이 가는 곳: 그 앱의 첫 설정 화면. 앱 설정이 없는 링크는 전체 설정의 첫 화면(워크스페이스)
export function settingsHome(app: SettingsApp, base: string): string {
  const first = APP_ITEMS[app][0];
  const root = `${base}/settings`;
  if (app === "family") return `${root}/workspace?app=family`;
  if (app === "inquiry") return root;
  return first ? `${root}${first.href}?app=${app}` : `${root}/workspace?app=${app}`;
}

// 레일 서비스 id(AppId)를 설정 앱 이름으로
export const settingsAppOf = (id: "lead" | "inbox" | "form" | "link" | "send" | "term"): SettingsApp => (id === "inbox" ? "inquiry" : id);

// 문의 설정의 사이트 범위: /settings/s/<사이트>/... 이면 그 사이트 값, 아니면 모든 사이트 값
const SECTIONS = ["design", "conversation", "notifications"];
export function siteScope(path: string): { key: string | null; section: string } {
  const m = /\/settings\/(?:s\/([^/]+)\/?)?(design|conversation|notifications)?(\/|$)/.exec(path);
  const key = m?.[1] ? decodeURIComponent(m[1]) : null;
  const section = m?.[2] && SECTIONS.includes(m[2]) ? `/${m[2]}` : "";
  return { key, section };
}

// 사이트 고르기 이동 주소: 같은 문의 설정 항목을 유지한 채 범위만 바꾼다
export const scopeHref = (base: string, key: string | null, section: string) => (key ? `${base}/s/${encodeURIComponent(key)}${section}` : `${base}${section}`);

// 설정 안의 링크가 연 앱을 이어 가게 한다. 문의는 기본값이라 ?app 을 붙이지 않는다
export function withApp(href: string, app: SettingsApp): string {
  return app === "inquiry" ? href : `${href}${href.includes("?") ? "&" : "?"}app=${app}`;
}
// 767 이하에서 내 정보와 내 알림 밖의 설정 주소를 열면 내 정보로 보낸다. pc=1 은 컴퓨터에서 열라는 안내를 띄우는 표시다(호스트를 건너도 쿼리는 남는다). 넘기지 않으면 null
export const compactSettingsTarget = (path: string, base: string): string | null =>
  /\/settings\/(profile|me\/notifications)(\/|$)/.test(path) ? null : `${base}/profile?pc=1`;
