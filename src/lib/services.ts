import { chatBaseUrl, formBaseUrl, leadBaseUrl, linkBaseUrl, sendBaseUrl, termBaseUrl } from "@/lib/base-url";

// quiry 앱 목록의 단일 출처. 레일 즐겨찾기 버튼, 앱 바꾸기 팝오버, /api/account/intros 허용 kind 가 모두 여기서 나온다.
// 순서는 고객, 문의, 폼, 링크, 센드(src/lib/app-favorites.ts 의 APP_ORDER 와 같다).
// 앱 추가: 아래 SERVICES 에 한 줄, APP_ORDER 와 app_favorites 테이블 check 에 id, i18n 에 이름과 툴팁 키를 더한다.
// intro 는 옛 첫 안내 kind 다. 첫 안내 말풍선은 없앴지만 이미 저장된 seen_intros 값과 /api/account/intros 가 깨지지 않도록 값은 그대로 둔다.

export type Service = {
  id: string;
  intro: string; // seen_intros 에 저장돼 있는 kind(바꾸지 않는다)
  icon: string; // 아이콘 이름
  fg: string; // 서비스 색
  bg: string; // 서비스 옅은 바탕(팝오버 칸)
  cls: string; // 레일 즐겨찾기 버튼 클래스
  href: (slug: string) => string; // 앱 첫 화면 주소
  can?: (can: (key: string) => boolean) => boolean; // 쓸 권한이 없으면 레일과 팝오버에서 숨긴다
  name: string; // 앱 이름 i18n 키
  tip: string; // 레일 툴팁 i18n 키
  // 필요한 서비스. 서비스 id 는 꼭 필요(core 와 고객처럼 끌 수 없는 것), { service, feature } 는 feature 기능이 그 service 를 필요로 한다는 뜻이다.
  // 기능에 필요한 서비스는 서비스 자체를 잠그지 않는다. 켜졌는지는 services-on.ts 의 featureAvailable 이 판정한다.
  // 없으면 core 와 고객만 필요하다. 옛 형태(빈 값, 문자열 배열)도 그대로 읽힌다.
  requires?: readonly (string | { service: string; feature: string })[];
};

export const SERVICES = [
  { id: "lead", intro: "lead_shortcut", icon: "contacts", fg: "#6D28D9", bg: "#F3EEFF", href: (s) => `${leadBaseUrl()}/console/${s}`,
    cls: "q-rail-item q-rail-lead", name: "app.name.lead", tip: "lead.rail.tip" },
  { id: "inbox", intro: "form_inbox", icon: "inbox", fg: "#344FE0", bg: "#EEF2FF", href: (s) => `${chatBaseUrl()}/console/${s}/inbox`,
    cls: "q-rail-item q-rail-doc qf-to-quiry", name: "app.name.inbox", tip: "console.inbox.title" },
  { id: "form", intro: "form_shortcut", icon: "form", fg: "#0E7581", bg: "#E8F6F7", href: (s) => `${formBaseUrl()}/console/${s}`,
    can: (can) => can("form.read") || can("form.manage"),
    cls: "q-rail-item q-rail-doc q-rail-form", name: "app.name.form", tip: "console.shell.toFormTip" },
  { id: "link", intro: "link_shortcut", icon: "chain", fg: "#0A7BC4", bg: "#E6F4FC", href: (s) => `${linkBaseUrl()}/console/${s}/links`,
    cls: "q-rail-item q-rail-doc q-rail-link", name: "app.name.link", tip: "link.rail.tip" },
  { id: "send", intro: "send_shortcut", icon: "send", fg: "#C2410C", bg: "#FFF1E8", href: (s) => `${sendBaseUrl()}/console/${s}`,
    can: (can) => can("send.read"),
    cls: "q-rail-item q-rail-doc q-rail-send", name: "app.name.send", tip: "send.rail.tip",
    requires: [{ service: "term", feature: "send.ad" }] },
  { id: "term", intro: "term_shortcut", icon: "file-check", fg: "#4D7C0F", bg: "#F1F7E6", href: (s) => `${termBaseUrl()}/console/${s}`,
    cls: "q-rail-item q-rail-doc q-rail-term", name: "app.name.term", tip: "term.rail.tip",
    requires: [{ service: "send", feature: "term.auto_notice" }] },
] as const satisfies readonly Service[];

export type IntroKind = (typeof SERVICES)[number]["intro"];
export const INTRO_KINDS: readonly string[] = SERVICES.map((s) => s.intro);
