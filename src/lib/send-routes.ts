// 발송 시작하기가 잇는 화면 주소(ws 는 워크스페이스 slug). 도메인, 보내는 사람, 약관과 동의 화면이 생기면 여기 한 곳만 고친다.
// 상태(2026-12-14): sender 와 domain 화면이 있다. termItem, termAuto 는 각자 하위 티켓이 만들 라우트이고 시안 이름(SendDomains, SendSenders, TermItemDetail, TermItems#auto)을 따랐다.
const S = (ws: string) => `/console/${ws}/settings`;
export const SEND_ROUTES = {
  domains: (ws: string) => `${S(ws)}/app/send/domain?app=send`,
  senders: (ws: string) => `${S(ws)}/app/send/sender?app=send`,
  termItem: (ws: string) => `${S(ws)}/app/term/item?app=term`,
  termAuto: (ws: string) => `${S(ws)}/app/term/items?app=term#auto`,
  terms11: "/legal/terms",
} as const;
