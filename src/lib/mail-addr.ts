// 서비스별 보내는 메일 주소의 단일 출처. 클라이언트 컴포넌트도 읽으므로 server-only 를 쓰지 않는다.
// 문의는 chat, 약관과 동의는 term, 그 밖의 공용 메일과 시험 발송은 send 를 쓴다.
export const MAIL_DOMAIN = { chat: "chat.quiry.me", term: "term.quiry.me", send: "send.quiry.me" } as const;
export const MAIL_ADDR = { chat: `noreply@${MAIL_DOMAIN.chat}`, term: `noreply@${MAIL_DOMAIN.term}`, send: `noreply@${MAIL_DOMAIN.send}` } as const;
