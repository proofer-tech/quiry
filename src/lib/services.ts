import { leadBaseUrl, linkBaseUrl, sendBaseUrl } from "@/lib/base-url";

// quiry 서비스 목록의 단일 출처. 두 콘솔 레일 바로가기, 첫 안내(RailIntro) kind, /api/account/intros 허용 kind 가 모두 여기서 나온다.
// 서비스 추가 절차:
//  1) 아래 SERVICES 에 한 줄을 더한다. 레일 순서는 배열 순서다. href 에 없는 콘솔은 자기 자신이라 바로가기를 그리지 않는다.
//  2) i18n 에 안내 제목, 본문, 버튼 문구와 레일 툴팁, 접근성 라벨 키를 더한다(introTitle, introBody, go, tip, aria 에 적은 키).
//  3) 시안 보드 두 장(콘솔별 첫 안내)을 추가한다. 시안은 design/README.md 규칙을 따른다.
// 이미 저장된 kind 값(seen_intros)은 바꾸지 않는다. 이름을 바꾸면 안내가 다시 뜬다.

export type ConsoleId = "console" | "form" | "link";
type Slug = (slug: string) => string;

export type Service = {
  id: string;
  intro: string; // 첫 안내 kind(seen_intros 에 저장되는 값)
  icon: string; // 레일 아이콘
  color: string; // 서비스 색 변수
  href: Partial<Record<ConsoleId, Slug>>; // 콘솔별 주소. 없는 콘솔은 자기 자신
  can?: (can: (key: string) => boolean) => boolean; // 보는 권한 검사. 거짓이면 안내 없이 바로가기만 그린다
  cls: string; // 레일 항목 클래스
  tip: string; // 레일 툴팁 i18n 키
  aria: string; // 레일 접근성 라벨 i18n 키
  introTitle: Partial<Record<ConsoleId, string>>; // 콘솔별 안내 제목 i18n 키
  introBody: Partial<Record<ConsoleId, string>>; // 콘솔별 안내 본문 i18n 키
  go: string; // 안내 버튼 i18n 키
  since: string; // 출시일
};

export const SERVICES = [
  // 고객(lead.quiry.me): 기본 서비스라 연동에서 끌 수 없다. 받은 문의 레일은 자기 항목을 직접 그려서 form, link 콘솔에만 바로가기가 온다. 첫 안내는 없다
  { id: "lead", intro: "lead_shortcut", icon: "contacts", color: "var(--q-lead, #6D28D9)", href: { form: (s) => `${leadBaseUrl()}/${s}`, link: (s) => `${leadBaseUrl()}/${s}` },
    cls: "q-rail-item q-rail-lead", tip: "lead.rail.tip", aria: "lead.rail.go",
    introTitle: {}, introBody: {}, go: "lead.rail.go", since: "2026-12-13" },
  { id: "inbox", intro: "form_inbox", icon: "inbox", color: "var(--q-primary)", href: { form: (s) => `https://quiry.me/console/${s}/inbox` },
    cls: "q-rail-item qf-to-quiry", tip: "console.inbox.title", aria: "form.rail.toInbox",
    introTitle: { form: "intro.inbox.title" }, introBody: { form: "intro.inbox.body" }, go: "intro.inbox.go", since: "2026-12-04" },
  { id: "form", intro: "form_shortcut", icon: "form", color: "var(--q-form)", href: { console: (s) => `https://form.quiry.me/${s}` },
    can: (can) => can("form.read") || can("form.manage"),
    cls: "q-rail-item q-rail-doc q-rail-form", tip: "console.shell.toFormTip", aria: "console.shell.toForm",
    introTitle: { console: "intro.form.title" }, introBody: { console: "intro.form.body" }, go: "intro.form.go", since: "2026-12-04" },
  { id: "link", intro: "link_shortcut", icon: "chain", color: "var(--q-link)", href: { console: (s) => `${linkBaseUrl()}/${s}/links`, form: (s) => `${linkBaseUrl()}/${s}/links` },
    cls: "q-rail-item q-rail-doc q-rail-link", tip: "link.rail.tip", aria: "link.rail.go",
    introTitle: { console: "intro.link.inbox.title", form: "intro.link.form.title" }, introBody: { console: "intro.link.inbox.body", form: "intro.link.form.body" }, go: "intro.link.go", since: "2026-12-06" },
  // 센드(send.quiry.me): 연동에서 센드를 켠 워크스페이스에만 바로가기가 보인다. 첫 안내는 없다(안내 문구가 시안에 없다)
  { id: "send", intro: "send_shortcut", icon: "send", color: "var(--q-send)", href: { console: (s) => `${sendBaseUrl()}/${s}`, form: (s) => `${sendBaseUrl()}/${s}`, link: (s) => `${sendBaseUrl()}/${s}` },
    can: (can) => can("send.read"),
    cls: "q-rail-item q-rail-doc q-rail-send", tip: "send.rail.tip", aria: "send.rail.go",
    introTitle: {}, introBody: {}, go: "send.rail.go", since: "2026-12-07" },
] as const satisfies readonly Service[];

export type IntroKind = (typeof SERVICES)[number]["intro"];
export const INTRO_KINDS: readonly string[] = SERVICES.map((s) => s.intro);
