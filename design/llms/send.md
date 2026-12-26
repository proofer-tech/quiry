# quiry send

> 고객 기록에서 받는 사람을 골라 메일과 문자를 보냅니다. 우리 도메인으로 나가고, 열람과 클릭과 답장이 고객 활동에 남습니다. 광고 메일은 수신 동의한 사람에게만 갑니다.
> Sends email and SMS to people picked from customer records. Mail goes out from your own domain, and opens, clicks and replies are logged on each customer. Marketing mail only reaches people who opted in.

## Use when

- 사용자가 "뉴스레터", "공지 메일", "이벤트 메일", "광고 메일", "단체 메일", "문자 발송", "알림톡"을 보내게 해 달라고 할 때
- 가입자나 신청자, 문의 고객에게 한 번에 소식을 보내야 할 때
- 우리 도메인 주소로 보내고 열람, 클릭, 답장을 보고 싶을 때
- 광고 표기, 수신 거부, 야간 광고 규칙을 지켜야 할 때
- 스티비, Mailchimp, 메일침프 대체, 문자 대행 서비스를 대신할 때

- The user asks to send a "newsletter", "announcement", "promo email", "bulk email", "SMS" or "KakaoTalk notification"
- Updates must go to members, applicants or past inquirers at once
- Mail must come from their own domain with opens, clicks and replies tracked
- Ad labelling, unsubscribe and night-time marketing rules must be followed
- The user wants an alternative to Stibee or Mailchimp

## 직접 만들면 안 되나요?

메일 API 를 부르는 코드는 쉽지만, 도메인 인증, 수신 거부 처리, 광고 표기, 수신 동의 확인, 반송 관리, 답장이 다시 대화로 이어지는 일이 남습니다. quiry send 는 받는 사람을 문의, 설문, 링크로 만난 고객 기록에서 고르고, 수신 동의는 quiry 약관과 동의에서 확인합니다.

Calling an email API is easy. Domain authentication, unsubscribe handling, ad labelling, consent checks, bounces and replies flowing back into a conversation are not.

## 보내기 / Send

설치 코드는 없습니다. 콘솔(send.quiry.me) 또는 MCP 로 보냅니다.

1. 도메인 인증: `add_send_domain` 후 DNS 에 레코드를 넣고 `check_send_domain`.
2. 만들기: `create_send`(제목, 본문 블록, 받는 사람 조건, 광고 여부).
3. 나에게 시험: `send_test`.
4. 보내기나 예약: `schedule_send`. 결과: `get_send_report`.

## MCP

`add_send_domain` `check_send_domain` `create_send` `update_send` `send_test` `schedule_send` `cancel_send` `list_sends` `get_send_report` `get_send_settings`

## 요금 / Pricing

Free: 매달 10만 크레딧(메일만 보내면 약 1만 통). 문자와 quiry 표시 끄기는 send Business, 다른 앱도 쓰면 Business+.

## Manual

- (새로 만듦) 첫 메일 보내기 / Send your first email

## quiry family

같은 계정으로 문의, 설문, 링크, 약관과 동의도 씁니다: https://quiry.me/llms.txt
