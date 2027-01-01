# quiry 발송 1단계(메일) - 구현 메모

요구 티켓 b77fb184, 시안 `design/snapshot` (#115, 노트 `n-news`). 화면 모양과 문구는 시안이 정본이고, 여기에는 시안이 정하지 않은 데이터, 권한, 이벤트, 운영 설정, 그리고 구현에서 정한 값을 적는다.
문자(2단계)는 만들지 않았다. 화면과 코드 어디에도 "뉴스레터", "구독"이라는 말을 쓰지 않는다.

## 1. 데이터

마이그레이션 `20261207010000_send.sql`(운영 DB 에는 사람이 적용한다. 코드보다 먼저).

| 대상 | 내용 |
|---|---|
| `sends` | 발송 한 건. status 는 draft, scheduled, sending, sent. subject, preheader, blocks, audience, links(본문 주소 -> quiry 링크), scheduled_at, excluded |
| `send_recipients` | 받는 사람 한 줄. id 는 20자 토큰이고 수신 거부 주소에 들어간다. 열람, 클릭, 답장, 수신 거부, 반송 시각 |
| `send_clicks` | 받는 사람별 링크 클릭 |
| `contacts.send_mail_off_at`, `send_sms_off_at` (+ `_via`) | 고객의 "발송 메일 받기", "발송 문자 받기" 값. 문의 답변 알림(`contact_identities.notify`)과 별개다 |
| `contact_identities.bounced_at` | 반송된 주소. 발송이 자동으로 뺀다 |
| `workspaces.send_sender` | 보내는 사람 정보 `{company, address, contact, from_name, reply_to}` |

- 발송 켜짐은 `workspaces.settings.services.send`(연동 설정, 기본 꺼짐)다. DB 함수 `send_is_on` 이 같은 값을 읽고, 꺼져 있으면 예약과 발송 시작이 거절된다.
- 쓰기는 모두 `cmd_send_*` 로 한다. 이벤트: `send.created`, `send.scheduled`, `send.canceled`, `send.sent`, `contact.send_pref_changed`. 가져오기가 낸 `contact.send_pref_changed` 는 payload 에 `imported: true` 가 있고 웹훅이 나가지 않는다.
- 연동에서 발송을 끄면 `cmd_send_cancel_all` 이 예약된 발송을 임시 저장으로 돌린다(받는 사람 목록은 지운다). 끄기 확인 창에 건수가 나온다. 보낸 기록과 받기 값은 지우지 않는다.

## 2. 흐름

1. 작성(`/<ws>/s/<id>`): 제목, 미리보기 문구, 블록 본문, 오른쪽 미리보기(휴대폰, 컴퓨터, HTML), 0.8초 자동 저장. 본문의 `{이름}` 은 받는 사람 이름이다. 편집기는 6절을 본다.
2. 받는 사람은 보낼 때마다 고른다: quiry 고객 조건과 표(7절), 파일 올리기(CSV, 텍스트), 직접 입력. 파일과 직접 입력의 새 주소는 보내기를 확정할 때 고객으로 남는다(`cmd_send_contacts_ensure`).
3. 메일 받기를 끈 고객과 반송된 주소는 고를 때(숫자 표시)와 보내기 직전(`dispatchSend`)에 두 번 뺀다.
4. 보내기: 지금 또는 예약. 확정하면 받는 사람 줄이 만들어지고 큐 작업 `send.dispatch` 가 예약 시각에 맞춰 지연 등록된다. 같은 작업이 두 번 와도 `cmd_send_claim` 때문에 한 사람에게 두 번 나가지 않는다.
5. 연동에서 quiry 링크(`settings.services.link`)가 켜져 있으면 본문 주소를 quiry 링크로 바꾸고(UTM 자동), 꺼져 있으면 바꾸지 않는다.
6. 수신 거부 `send.quiry.me/u/<토큰>`: 로그인 없이 열면 바로 끝난다. "다시 받을게요"로 되돌린다. 메일 머리의 List-Unsubscribe 는 `/api/send/unsub/<토큰>` 으로 POST 한다(RFC 8058).
7. 결과: 받은 사람, 열람, 클릭, 답장, 수신 거부, 반송, 시간별 열람(48시간), 링크별 클릭, 답장 목록. 받는 사람별 기록은 `/<ws>/s/<id>/archive`.

- Free 연락처가 1,000명을 넘으면(`workspaces.contact_locked_at`) 예약 발송은 시작하지 않고 진행 중인 것도 멈춘다(`cmd_send_begin`). 1,000명 이하가 되면 `workspace.contact_unlocked` 이벤트를 받아 `send-resume` 이 다시 큐에 넣는다(티켓 fd7e3f5c).

## 3. 운영 설정(사람이 한다)

- DNS: `send.quiry.me` CNAME 을 Vercel 로. Vercel 도메인에 `send.quiry.me` 추가.
- 발송은 Amazon SES(서울 리전)다. 고객사 워크스페이스마다 tenant(`ws-<id>`)가 있고 시스템 메일(로그인 링크, 초대, 문의 알림)은 tenant `quiry-system`(`SES_SYSTEM_TENANT`)으로 나간다. 문의 메일(고객 답변 알림, 위젯 확인 코드, 멤버에게 가는 새 문의와 새 메시지 알림)의 보내는 주소는 `noreply@chat.quiry.me`, 로그인, 초대, 요금, 사용량 메일은 `noreply@send.quiry.me` 다. 주소 상수는 `src/lib/mail-addr.ts` 에 있다. 환경변수는 `SES_REGION`, `SES_ROLE_ARN`, `SES_CONFIGURATION_SET`, `SES_EVENTS_TOPIC_ARN`, `SES_FROM_DOMAIN`.
- 서비스 메일 identity: `chat.quiry.me` 와 `term.quiry.me` 를 SES 에 만들고 DNS 로 인증한 뒤 `quiry-system` tenant 에 연결한다. 코드 배포보다 먼저 한다. 고객사 tenant 에는 `term.quiry.me` 만 코드가 연결한다(새 tenant 는 `enableSes`, 이미 있는 tenant 는 term 주소로 처음 보내기 전 `ensureTermTenant`).
- SES 웹훅: SNS 토픽을 `https://send.quiry.me/api/send/ses-webhook` 에 구독시킨다(구독 확인은 라우트가 한다). 반송(Permanent)과 스팸 신고, 전달 완료가 발송 기록에 반영된다. tenant 정지와 재개 이벤트는 EventBridge 에서 같은 주소로 보내고 `SES_WEBHOOK_SECRET` 을 Authorization Bearer 로 맞춘다. tenant `quiry-system` 이벤트는 로그만 남긴다.
- 보내는 주소는 고객사가 인증한 도메인(`send_domain`)의 주소다. 인증 전에는 보낼 수 없다(`send_domain_required`). 시험 발송은 `SES_FROM_DOMAIN`(없으면 `send.quiry.me`)을 쓴다. 약관 메일(그룹 발송)은 예외로 아래 8절의 term 주소 규칙을 따른다.
- 시험 발송(`sendTest`)은 그 워크스페이스의 활성 멤버 주소에만 보내고, 화면과 MCP `send_test` 가 같은 규칙이다. 멤버가 아닌 주소가 하나라도 섞이면 아무에게도 보내지 않고 `not_member`(MCP 는 `send_not_member`)를 돌려준다. 사람 수 제한은 없고, 같은 주소에는 한 통만 보내며, 크레딧을 빼지 않는다.
- 답장 주소는 워크스페이스의 답장 주소(보내는 사람 정보)만 쓴다. 답장을 받은 문의 대화로 잇는 수신 경로는 없다.

## 4. 정하지 않은 것(구현에서 임시로 정한 값)

- Free 월 발송 한도: 정하지 않아 막지 않는다. 목록 머리에 이번 달 보낸 수만 보여 준다.
- 본문 편집기 수준: 6절의 블록 편집기로 정했다(티켓 56020136, 시안 PR 117).
- 보내는 도메인과 발송 정책: quiry 기본 보내는 주소를 같이 쓴다. 따로 인증한 도메인은 정하지 않았다.
- 스티비에서 옮기기: 구독자 파일 가져오기로 옮긴다(2026-12-23 결정). 스티비에서 내려받은 구독자 CSV를 고객 가져오기에 올리면 스티비 파일로 알아보고 열을 맞춘다. 구독 상태 열이 없으면 가져오기 창이 "어떤 사람을 내려받은 파일인가요?"를 물어 파일 전체의 구독 중 또는 수신 거부를 고르고, 수신 거부는 발송 메일 받기를 끈다. 광고성 정보 수신 동의는 고른 사이트의 marketing_email 항목(없으면 만든다)에 쌓는다. 동의한 날이 비면 창에서 고른 대로 구독일을 쓰거나 그 동의를 뺀다. 가져온 시각이나 마지막 업데이트일로 채우지 않는다. 창은 사이트(약관 화면에서 열면 묻지 않음), 어떤 사람, 동의한 날 순서로 묻는다. 철회한 날은 수신거부일, 마지막 업데이트일, 가져온 시각 순이다. 전에 거부한 고객은 파일의 동의를 이력에만 남긴다. 가져온 동의에는 크레딧과 처리 결과 통지가 없다. 규칙과 응답 모양은 `docs/import.md`. 스티비 API 연동, 지난 뉴스레터 본문 옮기기, send.quiry.me/stibee 랜딩은 하지 않는다. 지난 발송의 기록(제목, 보낸 날, 받은 사람 수, 열람률, 클릭률)은 옮길 수 있다(`docs/import.md` 5절).
- 꺼진 서비스의 API 와 MCP 호출 차단: 읽기는 막지 않고, 보내기와 테스트 발송은 발송이 꺼져 있으면 거절한다.

## 6. 메일 작성 편집기(티켓 56020136, 시안 NewsCompose)

- 블록(`send-blocks.ts` 의 `Block`): `p`(본문), `h1`(큰 제목), `h2`(작은 제목), `quote`(인용), `ul`, `ol`(목록, `items` 가 글 조각 배열의 배열), `img`(url, alt), `btn`(label, url, 선택 color), `hr`, `sp`(size 16, 32, 48). 글은 조각(`Run`)의 배열이다: 굵게 `b`, 기울임 `i`, 링크 `href`, 받는 사람 이름 `v`.
- 1단계에서 저장한 `heading`, `text`, `image`, `button`, `divider` 는 `cleanBlocks` 가 읽을 때 새 블록으로 바꾼다(`text` 의 주소는 링크 조각이 된다). DB 를 옮기지 않는다.
- 편집기(`BlockEditor.tsx`): / 메뉴, 마크다운 단축키(`#`, `##`, `-`, `1.`, `>`, `---`), 글자를 고르면 굵게, 기울임, 링크, `{이름}`, 손잡이를 끌어 순서 바꾸기(손잡이에서 위아래 화살표로도), Enter 로 새 블록, 빈 목록 줄에서 Enter 로 목록 나가기, 빈 블록에서 Backspace 로 본문으로 바꾸거나 지우기. 붙여 넣기는 서식 없는 글이다.
- 보낼 HTML 은 `renderMail` 한 곳에서 나온다: 표 레이아웃, 인라인 스타일, 너비 600px, 웹 안전 글꼴, 숨은 미리보기 문구. 스크립트, 폼, 배경 이미지, flex, grid, 웹 글꼴은 쓰지 않는다. 미리보기(iframe), HTML 보기, 테스트 발송, 실제 발송이 같은 함수를 부른다.
- 미리보기 아래 "메일 표준 확인"(`mailChecks`): 구조(금지된 코드가 있으면 경고), 크기(90KB 넘으면 경고, 102KB 넘으면 Gmail 이 자른다), 이미지 대체 텍스트 누락, 올리지 않은 이미지, 버튼 링크(https), 제목. 보내기 전 확인(`preflight`)은 이미지 대체 텍스트, 올리지 않은 이미지, 버튼 글자와 https 링크가 비면 막는다. 크기는 알리기만 한다.
- 버튼 색(티켓 a0361a11, 시안 PR 137, 138): 버튼 블록의 `color`(`#RRGGBB`) > 워크스페이스 기본 버튼 색(`send_sender.btn_color`) > `#C2410C` 순으로 정한다(`btnColor`). `cleanBlocks` 는 형식이 맞는 color 만 남긴다. 작성 화면의 새 버튼은 기본 버튼 색을 color 로 넣고 시작한다. 기본 버튼 색은 발송 설정 > 보내는 사람의 메일 칸과 MCP `get_send_settings`, `update_send_settings` 로 읽고 바꾼다(틀린 값은 거절, 비우면 지운다). 스키마는 바꾸지 않았다(`send_sender` jsonb).
- 보내는 사람 MCP: `list_senders`(send.read, write, deliver), `create_sender`, `update_sender`(send.write)가 콘솔과 같은 `send_senders` 를 쓴다. `update_sender` 는 준 칸만 바꾸고, 첫 보내는 사람의 이름은 `send_sender.from_name` 에도 쓴다. 삭제 도구는 두지 않는다. 다른 워크스페이스의 사이트 id 는 콘솔과 MCP 모두 `not_found` 로 거절한다.
- 첫 보내는 사람의 값(티켓 0a3c7876): 일반, 광고 메일은 고르지 않았거나 첫 사람을 골라도 그 사람의 이름과 답장 주소, 상호, 주소, 연락처를 쓰고, 비운 칸만 `send_sender` 값을 쓴다(`withFirstSender`). 발송 확정 검사, 작성 화면 미리보기, 수신 거부 화면이 같은 값을 본다. 보내는 주소를 고르는 규칙과 약관 메일은 바뀌지 않는다.
- 블록 옵션(시안 PR 139, 140): 버튼 링크와 색, 이미지 대체 텍스트, 여백 크기는 본문에 두지 않고 팝오버에 둔다. 옵션 있는 블록의 손잡이는 호버 없이 늘 보이고(빠진 필수 값이 있으면 주황), 끌면 옮기고 누르면 팝오버가 열린다. 닫기 버튼, Esc, 바깥 누름, 손잡이 다시 누르기로 닫힌다.
- 팝오버는 공용 패널 `src/components/PopPanel.tsx`(시안 CmpPopover, PR 141)를 쓴다: 옵션 팝오버는 form 변형(여백 12 16 16, 레이블 72px, 너비는 시안 NewsCompose 의 360), 슬래시 메뉴는 menu 변형(너비 280). 반지름 카드(12), pop 그림자, z 30, 공간이 모자라면 위로 띄운다. split, tip, bar 변형과 다른 화면의 팝오버 옮기기는 아직 하지 않았다.
- 버튼 글자 색(`btnInk`)은 흰색 우선이다: 흰 글자와 버튼 색의 WCAG 대비가 3:1 이상이면 `#FFFFFF`, 아래인 밝은 버튼만 `#000000`. 편집기 버튼, 미리보기, 테스트 발송, 실제 발송이 같은 함수를 쓴다. 본문 링크 색은 `#C2410C` 그대로다.
- 이미지는 올리기만 받는다: `/api/send/image` 가 `branding` 저장소의 `<워크스페이스>/send/` 아래에 올리고 공개 주소를 돌려준다(5MB, PNG, JPG, WEBP, GIF).

## 7. 받는 사람 표와 조건 추가(티켓 56020136, 시안 NewsImport, NewsImportCond)

- `audience`(contacts): `cond`(조건) + `out`(직접 뺀 고객 id) + `add`(직접 더한 고객 id). 조건 키는 `site`, `tag`, `contact`(email, phone), `mail`(on, off, bounced), `seen`(today, 7d, 30d), `src`, `field`(필드 id -> 값). 1단계의 `tag_ids`, `has_email` 은 읽을 때 조건으로 바꾼다.
- 조건 규칙과 조회는 고객 목록과 같다: `contactsIndex` 를 그대로 부르고(`send-audience.ts` 의 `condQuery`), 항목 안에서는 하나라도, 항목끼리는 모두 맞아야 한다(연락처 항목만 고른 값이 모두 있어야 한다). 값마다 사람 수는 그 함수의 `facet` 이다. `contactsIndex` 는 `opt.limit`, `opt.contacts` 로 행 수와 읽는 고객 수를 넓힌다(발송은 전체 20000명).
- 표(`pickPage`): 10명씩, 보기 전체, 받는 사람, 빠진 사람, 검색은 조건 밖 고객도 찾는다. 수신 거부, 반송, 이메일 없음은 체크박스가 막힌다. 합계는 조건 - 이메일 없음 - 수신 거부 - 반송 - 직접 뺌 + 직접 더함이다.
- 받는 사람 확정(`resolveAudience`)은 조건에서 직접 뺀 고객을 빼고 직접 더한 고객을 넣은 뒤 받기를 끈 고객과 반송 주소를 다시 뺀다. 화면에서는 고른 사람의 권한 범위(고객 범위)로, MCP 는 토큰 범위로, 그 밖에는 모든 고객을 보는 시스템 범위(`systemCtx`)로 조회한다. `직접 뺌`과 `직접 더함`은 발송의 `audience` 에 저장되므로 예약 발송에도 그대로 쓰인다.
- 조건이 바뀌어도 직접 뺀 사람과 더한 사람은 유지한다(임시 판단). 조건대로 되돌리기로 한 번에 비운다.

## 8. 그룹 발송(티켓 dfa96837, 요구 d946f88f, 시안 NewsListGroup)

받는 사람마다 내용이 다른 안내(변경 알림, 재확인, 처리 결과 통지)를 발송 한 건으로 묶는다. 마이그레이션 `20261216060001_send_group.sql`(운영 DB 에는 사람이 적용한다. 코드보다 먼저).

- 모델: `sends.group_kind`(change, reconfirm, result)와 `group_key`가 있으면 그룹 발송이다. 워크스페이스, 종류, 기간 키가 같으면 하나뿐이다(부분 유니크 인덱스). `send_recipients.subject`, `blocks`는 받는 사람별 개별 본문이고 null 이면 발송 한 건의 값을 쓴다.
- 묶음 단위(기간 키, 한국 시각 기준):

| 종류 | 단위 | 키 예 |
|---|---|---|
| `result` 처리 결과 통지 | ISO 주(월요일 0시에 바뀐다. 연말 주는 ISO 연도를 따른다) | `2026-W51` |
| `reconfirm` 재확인 | 월 | `2026-12` |
| `change` 변경 알림 | 배포 한 건마다 그룹 하나(호출자가 배포 id 를 준다. 없으면 거절) | 배포 id |

- 쓰기: 서버 `addGroupRecipients`(`send-data.ts`) -> DB `cmd_send_group_add`. 같은 종류와 기간이면 기존 그룹에 받는 사람을 더하고 `recipient_count` 가 늘어난다. 이미 보낸 그룹에 더하면 다시 `scheduled` 로 돌아가 큐 작업 `send.dispatch` 가 새로 등록된다. 이벤트: 새로 만들 때 `send.created`, 더할 때마다 `send.group_added`(added 수 포함).
- 보내기: 기존 큐 소비자 `dispatchSend` 가 그대로 보낸다. 받는 사람별 제목과 본문이 있으면 그것으로 그리고(`mailOf`), 수신 거부와 반송 확인, 중복 방지(`cmd_send_claim`)도 같다. 그룹 발송은 시스템 안내라서 센드 연동이 꺼져 있어도 시작한다(`cmd_send_begin`). 연락처 잠금은 따른다.
- 약관 메일의 From: 쓸 수 있는 인증 도메인이 없거나 사이트가 골랐으면(`workspaces.settings.term.term_from[사이트 id]`, `saveTerm` 의 `from`) `noreply@term.quiry.me` 다. 임시 워크스페이스는 쓰지 않는다. 판단은 `noticeFromSite` 한 곳이다. 표시 이름, 답장 주소, 꼬리말은 그대로다. 보내기 전에 `ensureTermTenant` 가 돌려준 tenant 를 쓰고, 연결이 실패하면 받는 사람은 queued 로 두고 10분 뒤 다시 부른다. `domain_unverified` 일시중지 중에도 term 주소로 나가는 메일은 보낸다(SES 정지, 위반 정지, 크레딧 부족은 막는다). result, reconfirm 은 보내는 사람을 연결하지 않은 사이트도 `widget_id` 를 남기고 사이트별 그룹이 된다.
- 목록: 그룹 발송은 한 줄 묶음(받은 사람 수, 열람률, 그룹 발송 표시)이고 펼치면 앞 4명의 결과와 합계가 나온다. "받는 사람 모두 보기"는 받는 사람별 기록 화면(`/s/<id>/archive`)이다.
- 펼친 줄: 받는 사람마다 "내용 보기"로 그 사람에게 가는 메일을 연다(`recipientMail`). 부제의 변경 알림 키는 약관 이름과 판으로 바꿔 보여 주고, 예약 상태의 받는 사람은 "대기"로 나온다.
- 예약 취소: 변경 알림만 취소할 수 있고 `send.deliver` 와 `term.write` 가 모두 있어야 한다. 화면과 MCP `cancel_send` 가 같은 규칙이다. `cmd_send_cancel` 이 받는 사람과 보내지 않은 고지 기록을 지우고 발송을 `canceled` 로 닫은 뒤 그 판을 고지 없음으로 되돌린다. 그래서 약관과 동의에서 다시 고지를 걸 수 있다. 이벤트는 `send.canceled` 와 `consent.text_notice_canceled`. 재확인과 처리 결과 통지는 취소하지 못한다. 마이그레이션 `20261228150000_send_cancel_notice.sql`(코드보다 먼저 적용한다).

## 9. 처리 결과 자동 통지(티켓 ba7797f2, 요구 d946f88f)
- 작업은 `/api/cron/consent-notice`(10분마다)가 `src/lib/consent-result-job.ts` 를 불러 돌린다. 규칙(보낼 시점, 게이트)은 `src/lib/consent-result-notice.ts` 에 있고 `scripts/test-consent-result-notice.ts` 가 고정한다.
- 대상은 광고 수신 동의 항목(marketing_email, marketing_sms, night_ad)의 granted, withdrawn 이벤트다(f16bca3c). 문자 발송 전이라 셋 다 메일로 알리고, 한 고객의 여러 항목은 한 통에 모은다. 하루 1통 상한 때문에 미룬 것이 12일을 넘기면 상한을 보지 않는다. 철회만이면 철회용 본문, 섞이면 둘 다 처리했다는 본문을 쓴다.
- 보낼 시점은 term-settings 의 result_when 이다. 바로(now)는 기록된 때고, 7일 안(d7)은 기록한 뒤 7일이 지난 때다. 자동 통지를 켠 시각보다 앞선 이벤트와 30일이 넘게 지난 이벤트는 보내지 않는다. 가져온 이벤트(payload `imported: true`)와 되돌린 이벤트는 대상이 아니고, 다른 동의의 통지를 밀거나 빼지도 않는다.
- Partner 이고 자동 통지가 켜져 있고 발송이 켜져 있을 때만 보낸다(needs_send 규칙).
- 시스템 템플릿 consent_result 를 채워 그룹 발송(result, ISO 주)에 받는 사람으로 더하고, 안내 기록(consent_notices, kind result, cycle_key e<이벤트 id>)을 남긴다. 받는 사람 id 는 이벤트 id 를 서버 비밀로 HMAC 한 값이라 같은 이벤트를 다시 더해도 한 줄이고, 기록 고유 키가 두 번째 기록을 거절한다.
- 메일 주소가 없는 고객은 건너뛴다. 고객 목록 동의 필터의 "재확인 필요"에 나온다(`src/lib/consent-due.ts`). 수신 거부한 고객에게도 처리 결과는 알린다(법정 통지). 약관 항목(광고 수신 동의가 아닌 항목)의 변경 고지도 같다.
- 재확인은 지금 동의한 날부터 2년마다다(2년, 4년, 6년). 2월 29일 동의는 매번 원래 날짜에서 계산한다. 재확인과 처리 결과 메일의 수신 거부 링크는 그 메일에 실린 광고 문자, 야간 광고 동의도 철회한다(`cmd_send_unsub`).
- 마이그레이션 `20270102100000_consent_legal_notices.sql` 은 코드보다 먼저 적용한다.

## 10. 발송 정지 확인(f16bca3c)

- `/api/cron/send-watch`(10분마다)가 `send_watch` 로 DB 를 직접 읽는다. 작업 큐에서 30분 넘게 처리되지 않은 메시지, 예약 시각을 30분 넘긴 약관 메일, 고지를 걸었는데 만들어지지 않은 발송을 찾는다.
- 알림은 큐와 worker 를 거치지 않는다. 결제 지급 실패 알림과 같은 운영 워크스페이스(`OPERATOR_WORKSPACE_SLUG`, 기본 proofer)의 소유자 메일과 운영자 웹훅으로 바로 보낸다. 같은 문제는 24시간에 한 번만 알린다(`ops_alerts`).
- Vercel cron 자체가 멈추면 이 확인도 멈춘다. SES 가 멈추면 웹훅만 남는다.
