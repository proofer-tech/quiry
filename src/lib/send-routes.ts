// 발송 시작하기가 잇는 화면 주소(ws 는 워크스페이스 slug). 도메인, 보내는 사람, 약관과 동의 화면이 생기면 여기 한 곳만 고친다.
// 상태(2026-12-14): sender 와 domain 화면이 있다. termItem, termAuto 는 term 호스트의 항목 목록(src/app/term/[ws]/page.tsx)과 그 안의 #auto 구역이다. 항목 상세(/i/<id>)는 id 가 있어야 열려서 목록으로 보낸다.
import { termBaseUrl } from "@/lib/base-url";
const S = (ws: string) => `/console/${ws}/settings`;
export const SEND_ROUTES = {
  domains: (ws: string) => `${S(ws)}/app/send/domain?app=send`,
  senders: (ws: string) => `${S(ws)}/app/send/sender?app=send`,
  termItem: (ws: string) => `${termBaseUrl()}/console/${ws}`,
  termAuto: (ws: string) => `${termBaseUrl()}/console/${ws}#auto`,
  terms11: "/legal/terms",
} as const;
