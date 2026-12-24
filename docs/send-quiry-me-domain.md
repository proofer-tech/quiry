# quiry.me 를 보내는 사람 도메인으로 등록하는 순서

quiry.me 는 예외 없이 다른 고객 도메인과 같은 절차로 등록한다. 소유는 DKIM DNS 인증이 증명한다.

## 막는 도메인
시스템 메일 identity 와 겹치는 도메인만 domain_reserved 로 거절한다(정확히 일치와 하위 도메인). 코드 상수 send.quiry.me, proofer.tech 와 환경변수 MAIL_FROM, SEND_MAIL_FROM, ACCOUNT_MAIL_FROM, SES_FROM_DOMAIN 에서 읽은 도메인이다. removeDomain 도 같은 목록을 SES 호출 전에 확인해 시스템 identity 삭제를 막는다. proofer.tech 는 SES 계정에 identity 가 이미 있을 수 있어 고유키(0588c6b8)가 들어갈 때까지 하위 도메인 포함 전부 예약한다. quiry.me 와 foo.quiry.me 는 막지 않는다.

## 운영 순서
1. 프루퍼 콘솔에서 quiry.me 를 추가한다.
2. 표에 나온 DKIM CNAME 3개와 mail.quiry.me 의 MX, TXT 를 Vercel DNS 에 추가한다.
3. 확인을 눌러 verified 가 되는지 본다.
4. quiry 사이트에 보내는 사람을 연결한다.

quiry.me 에는 DMARC(p=none), Google Workspace MX, SPF 가 이미 있으니 그 레코드는 바꾸지 않는다. 화면 안내도 DMARC 가 이미 있으면 그대로 두라고 한다(settings.app.sd.recNote).
