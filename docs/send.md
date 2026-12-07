# quiry 센드 1단계(메일) - 구현 메모

요구 티켓 b77fb184, 시안 `design/snapshot` (#115, 노트 `n-news`). 화면 모양과 문구는 시안이 정본이고, 여기에는 시안이 정하지 않은 데이터, 권한, 이벤트, 운영 설정, 그리고 구현에서 정한 값을 적는다.
문자(2단계)는 만들지 않았다. 화면과 코드 어디에도 "뉴스레터", "구독"이라는 말을 쓰지 않는다.

## 1. 데이터

마이그레이션 `20261207010000_send.sql`(운영 DB 에는 사람이 적용한다. 코드보다 먼저).

| 대상 | 내용 |
|---|---|
| `sends` | 발송 한 건. status 는 draft, scheduled, sending, sent. subject, preheader, blocks, audience, links(본문 주소 -> quiry 링크), scheduled_at, excluded |
| `send_recipients` | 받는 사람 한 줄. id 는 20자 토큰이고 수신 거부 주소와 답장 주소에 들어간다. 열람, 클릭, 답장, 수신 거부, 반송 시각 |
| `send_clicks` | 받는 사람별 링크 클릭(Resend 클릭 웹훅) |
| `contacts.send_mail_off_at`, `send_sms_off_at` (+ `_via`) | 고객의 "센드 메일 받기", "센드 문자 받기" 값. 문의 답변 알림(`contact_identities.notify`)과 별개다 |
| `contact_identities.bounced_at` | 반송된 주소. 센드가 자동으로 뺀다 |
| `workspaces.send_sender` | 보내는 사람 정보 `{company, address, contact, from_name, reply_to}` |

- 센드 켜짐은 `workspaces.settings.services.send`(연동 설정, 기본 꺼짐)다. DB 함수 `send_is_on` 이 같은 값을 읽고, 꺼져 있으면 예약과 발송 시작이 거절된다.
- 쓰기는 모두 `cmd_send_*` 로 한다. 이벤트: `send.created`, `send.scheduled`, `send.canceled`, `send.sent`, `contact.send_pref_changed`.
- 연동에서 센드를 끄면 `cmd_send_cancel_all` 이 예약된 발송을 임시 저장으로 돌린다(받는 사람 목록은 지운다). 끄기 확인 창에 건수가 나온다. 보낸 기록과 받기 값은 지우지 않는다.

## 2. 흐름

1. 작성(`/<ws>/s/<id>`): 제목, 미리보기 문구, 블록(제목, 본문, 이미지, 버튼, 구분선), 오른쪽 미리보기, 0.8초 자동 저장. 본문의 `{이름}` 은 받는 사람 이름이다.
2. 받는 사람은 보낼 때마다 고른다: quiry 고객 조건(태그, 이메일 있음), 파일 올리기(CSV, 텍스트), 직접 입력. 파일과 직접 입력의 새 주소는 보내기를 확정할 때 고객으로 남는다(`cmd_send_contacts_ensure`).
3. 메일 받기를 끈 고객과 반송된 주소는 고를 때(숫자 표시)와 보내기 직전(`dispatchSend`)에 두 번 뺀다.
4. 보내기: 지금 또는 예약. 확정하면 받는 사람 줄이 만들어지고 큐 작업 `send.dispatch` 가 예약 시각에 맞춰 지연 등록된다. 같은 작업이 두 번 와도 `cmd_send_claim` 때문에 한 사람에게 두 번 나가지 않는다.
5. 연동에서 quiry 링크(`settings.services.link`)가 켜져 있으면 본문 주소를 quiry 링크로 바꾸고(UTM 자동), 꺼져 있으면 바꾸지 않는다.
6. 수신 거부 `send.quiry.me/u/<토큰>`: 로그인 없이 열면 바로 끝난다. "다시 받을게요"로 되돌린다. 메일 머리의 List-Unsubscribe 는 `/api/send/unsub/<토큰>` 으로 POST 한다(RFC 8058).
7. 결과: 받은 사람, 열람, 클릭, 답장, 수신 거부, 반송, 시간별 열람(48시간), 링크별 클릭, 답장 목록. 받는 사람별 기록은 `/<ws>/s/<id>/archive`.

## 3. 운영 설정(사람이 한다)

- DNS: `send.quiry.me` CNAME 을 Vercel 로. Vercel 도메인에 `send.quiry.me` 추가.
- Resend 웹훅: `https://send.quiry.me/api/send/webhook` (이벤트 email.opened, email.clicked, email.bounced, email.complained, email.received)를 만들고 서명 비밀값을 환경변수 `RESEND_WEBHOOK_SECRET` 에 넣는다. 없으면 열람, 클릭, 반송이 기록되지 않는다.
- 답장이 받은 문의 대화가 되게 하려면 Resend 수신 도메인을 정하고 `SEND_REPLY_DOMAIN` 에 넣는다. 답장 주소가 `r+<토큰>@<도메인>` 이 되어 어느 발송, 어느 사람의 답장인지 안다. 없으면 보내는 사람 정보의 답장 주소로 간다.
- 보내는 주소는 `SEND_MAIL_FROM`(없으면 `MAIL_FROM`)의 주소에 워크스페이스 이름을 붙인다. quiry.me 를 Resend 발송 도메인으로 쓸 때 반송 레코드 이름은 `send` 가 아니라 `bounce` 같은 이름으로 한다(`send.quiry.me` 는 화면 주소다).

## 4. 정하지 않은 것(구현에서 임시로 정한 값)

- Free 월 발송 한도: 정하지 않아 막지 않는다. 목록 머리에 이번 달 보낸 수만 보여 준다.
- 본문 편집기 수준: 블록 다섯 종류(제목, 본문, 이미지, 버튼, 구분선)만 있다.
- 보내는 도메인과 Resend 발송 정책: quiry 기본 보내는 주소를 같이 쓴다. 따로 인증한 도메인은 정하지 않았다.
- 스티비에서 옮기기: 만들지 않았다. 파일 올리기로 주소를 넣으면 고객으로 남는다. 기존 수신 거부 기록은 받는 사람 파일이 아니라 고객 정보의 "센드 메일 받기" 값으로 옮겨야 한다(CSV 가져오기 열로 정한다면 후속 티켓).
- 꺼진 서비스의 API 와 MCP 호출 차단: 읽기는 막지 않고, 보내기와 테스트 발송은 센드가 꺼져 있으면 거절한다.
