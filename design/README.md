# quiry 시안 (design)

**정본은 캔버스입니다.** `snapshot/` 은 캔버스를 떠 온 사본이고, 손으로 고치지 않습니다.

캔버스: https://claude.ai/artifact/VGHq7g8mgWNKpc2szPSzue

dira 워커는 claude.ai 에 접근할 수 없습니다. 그래서 개발자가 구현할 때와 QA 가 판정할 때 볼 시안을 레포 안에 둡니다.

## 방향

```
  캔버스 (Claude Design)    정본. 사람과 Claude 세션이 고친다
          │ 떠 오기 (pull.py)
          ▼
  design/snapshot/          사본. dira 워커가 읽는다
          │
          │ 스냅샷 반영 요청 (dira 티켓)
          ▼
  src/, loader/             코드 반영. main 에 합치면 운영(quiry.me)으로 배포된다
```

캔버스에 페이지가 없어 모든 보드를 떠 옵니다. 캔버스는 메뉴별 줄(고객 위젯, 받은 문의, 고객, 설정, 메일과 문자, quiry 고객 앱)로 놓고, 쓰지 않는 보드는 캔버스에서 뺍니다(2026-11-29 정리 때 결정 결과와 글자 굵기 비교 보드를 뺐습니다. 결정은 WS 결정이력에 있습니다).

## 컴포넌트 원본 (2026-12-01부터)

여러 보드에 나오는 공통 요소는 캔버스 "컴포넌트 (원본)" 페이지의 `Cmp*.dc.html` 한 곳에만 그리고, 각 보드는 `<dc-import name="CmpConsoleRail" current="settings">` 처럼 불러 씁니다. 피그마 컴포넌트와 같은 구조입니다.

- 스냅샷에도 `boards/Cmp*.dc.html` 로 같이 떠 옵니다. 보드를 읽다가 `dc-import` 를 만나면 그 이름의 파일을 열어 보세요. 속성(current, unread 등)이 화면마다 다른 값입니다.
- 팝업 보드(ImportGuide, ImportPlace, WorkspacePickLimit, SiteNotificationsWebhookLimit)는 바탕 보드(LeadList, FormList, WorkspacePick, SiteNotifications 등)를 통째로 불러오고 그 위에 팝업만 그립니다.
- 코드에서도 같은 단위의 공통 컴포넌트 하나로 만듭니다(예: CmpConsoleRail 은 콘솔 레일, CmpSettingsSide 는 SettingsNav). 원본이 바뀌면 그 컴포넌트 하나만 고치면 됩니다.
- `stamp.py --check` 가 불러 쓰는 컴포넌트 파일이 빠지지 않았는지도 봅니다.

## 스냅샷을 새로 뜨는 법

캔버스를 읽을 수 있는 Claude 세션이 합니다. 캔버스를 고친 뒤에 스냅샷을 다시 뜹니다.

1. 캔버스 아티팩트의 `project/` 전체(보드, canvas.json, ds/)와 보드가 쓰는 캔버스 에셋(`/_blob/<id>`, read_asset 으로 받아 `_blob/<id>` 로 둠)을 한 디렉터리에 받습니다
2. `python3 design/snapshot/pull.py <그 디렉터리> <캔버스 버전>` 을 돌립니다. boards/ 를 비우고 다시 씁니다
3. `python3 design/snapshot/stamp.py --check` 가 통과해야 합니다
4. 커밋한 뒤 dira 에 스냅샷 반영을 요청합니다

## 바꾸고 싶을 때

스냅샷을 직접 고치지 않습니다. 다음 떠 오기에서 덮어써져 사라집니다.

어느 보드의 어느 요소를 무엇으로 왜 바꾸는지 티켓에 적어 사람에게 올립니다. 캔버스가 고쳐지면 Claude 세션이 스냅샷을 다시 떠 오고, 반영은 dira 티켓으로 요청합니다.

## 검사

```bash
python3 design/snapshot/stamp.py --check
```

보드 목록과 canvas.json 이 맞는지, 보드마다 프레임과 제목이 있는지, 보드와 메모가 가리키는 캔버스 페이지가 `pages` 에 있는지, 보드와 CSS 가 참조하는 파일이 다 있는지, 쓰이지 않는 파일이 없는지, 불러 쓰는 컴포넌트 파일이 다 있는지, SOURCE.json 이 있는지 봅니다. 아무 파일도 쓰지 않습니다.

스냅샷이 캔버스보다 오래됐는지는 이 검사가 알 수 없습니다. `snapshot/SOURCE.json` 의 버전과 떠 온 시각을 보고, 의심되면 사람에게 다시 떠 달라고 요청합니다.

## 보드와 화면

| 보드 | 화면 | 코드 | 주소 |
|---|---|---|---|
| CmpConsoleRail | 컴포넌트 원본: 콘솔 레일(current, unread, helpUnread). 아래 묶음 맨 위 'quiry 설문으로 가기'(청록 설문 아이콘, form.quiry.me 설문 목록), 그 아래 '프루퍼에 문의하기'(위젯 창 열기, 답장 오면 점). 휴대폰 폭에서 아래 탭 바(quiry 설문, 문의하기, 매뉴얼, 설정 빠짐) | 콘솔 레일 컴포넌트 | 콘솔 전체 |
| CmpSettingsSide | 컴포넌트 원본: 설정 사이드 메뉴(current). 휴대폰 폭에서 내 계정 탭만 | src/app/console/[ws]/settings/SettingsNav.tsx | /console/:ws/settings/* |
| CmpTabBar | 컴포넌트 원본: 위젯과 quiry 앱 아래 탭 바(kind, current, dot) | WidgetApp.tsx 탭, src/app/c/AppNav.tsx | 위젯, /c |
| CmpNewFab | 컴포넌트 원본: 새 문의 떠 있는 버튼(href) | WidgetApp.tsx, src/app/c/NewFab.tsx | 위젯, /c |
| CmpWidgetBar | 컴포넌트 원본: 위젯 대화 머리(title, status, hours, close) | WidgetApp.tsx | 위젯 |
| CmpPopover | 컴포넌트 원본: 팝오버(kind = menu, form, split, tip, bar). 흰 바탕, 1px 선, 반지름 12, 그림자 pop, 트리거 6px 아래 | 팝오버 공통 컴포넌트(새로) | 콘솔, 센드, 설문 전체 |
| PopoverVariants | 팝오버 변형 정리: 공통 규칙, 다섯 가지 변형의 크기와 여백, 쓰는 곳 | 위와 같음 | 위와 같음 |
| CmpWidgetHead | 컴포넌트 원본: 위젯 홈 머리(사이트 이름, 운영 상태) | WidgetApp.tsx | 위젯 |
| CmpWidgetComposer | 컴포넌트 원본: 위젯 입력창(send, pend) | src/lib/chat, WidgetApp.tsx | 위젯, /c |
| CmpWidgetNotify | 컴포넌트 원본: 첫 메시지 뒤 기다림 안내와 알림 연락처 카드(state open, closed, done, app). 이름, 이메일, 휴대폰 칸은 새 대화 설정의 선택/필수를 따르고, 고객 알림을 켠 채널은 필수 + 답이 오면 알림 칩(channels, nameRequired, emailRequired, phoneRequired) | WidgetApp.tsx 알림 카드 | 위젯, /c |
| CmpContactCard | 컴포넌트 원본: 고객 요약 카드(콘솔 어디서든 고객 이름에 올렸을 때) | 새로 만듦 | 콘솔 |
| CmpInboxSearch | 컴포넌트 원본: 받은 문의 검색창과 상세 필터 버튼(value, count, href). 조건을 걸면 버튼이 파랗고 개수 배지 | src/app/console/[ws]/inbox/page.tsx 의 검색창 | 콘솔 |
| CmpInboxSide | 컴포넌트 원본: 받은 문의 왼쪽 필터(mine, all, none, unread 개수, siteCounts. 0이면 숫자 숨김) | 콘솔 받은 문의 | /console/:ws |
| CmpInboxPanel | 컴포넌트 원본: 받은 문의 오른쪽 고객 정보(files) | 콘솔 받은 문의 | /console/:ws |
| CmpInboxComposer | 컴포넌트 원본: 받은 문의 입력창(mode, send, closed, tip, pend, cotype) | src/lib/chat, 콘솔 받은 문의 | /console/:ws |
| CmpDocsHeader | 컴포넌트 원본: 매뉴얼, 약관 머리(lang, kind) | 매뉴얼, 약관 레이아웃 | /docs, /legal |
| CmpManualToc | 컴포넌트 원본: 매뉴얼 목차(current). quiry 설문 묶음(설문 만들기, 사이트에 설문 띄우기, 응답과 받은 문의) | 매뉴얼 레이아웃 | /docs |
| CmpManualPager | 컴포넌트 원본: 매뉴얼 이전 장, 다음 장 | 매뉴얼 레이아웃 | /docs |
| CmpSiteFooter | 컴포넌트 원본: 사이트 바닥(lang, maxw, pad, line). 랜딩, 채널톡 이관, 매뉴얼, 약관 공통 | src/app/page.tsx 바닥, 매뉴얼, 약관 | /, /docs, /legal |
| CmpErrorTop | 컴포넌트 원본: 오류 화면 머리(email) | src/app/error 계열 | 오류 화면 |
| CmpErrorFoot | 컴포넌트 원본: 오류 화면 바닥 | 같은 곳 | 오류 화면 |
| ErrorSceneMotion | 오류 화면 끈 그림 5종(끊긴 끝, 엉킨 매듭, 자물쇠, 시계, 떨어진 두 끝)의 진입과 반복 움직임. SVG 와 CSS 애니메이션으로 구현(Lottie 안 씀) | src/components/error/ErrorScene.tsx, error.css | 오류 화면 10개 |
| Main | 위젯 홈 | src/app/w/[ws]/[widget]/WidgetApp.tsx | /w/:ws/:widget |
| WidgetList | 위젯 내 문의 목록 | 같은 파일 | 같은 주소 |
| WidgetChat | 위젯 문의 화면과 알림 연락처 | 같은 파일 | 같은 주소 |
| WidgetChatAi | 위젯 문의 화면의 AI 답변(응대 표시 설정대로 프루퍼(토큰 이름), 로고, AI 답변 칩) | WidgetChat 과 같은 파일 | 같은 주소 |
| WidgetChatLink | 위젯 대화의 링크 미리보기(이미지 카드, 이미지 없는 카드, 링크만) | src/components/LinkCard.tsx, widget.css .qw-lcard | /w/:ws/:widget |
| WidgetChatAttach | 위젯 대화의 첨부(받은 이미지 1장, 2장 격자, 파일, 보내지 못한 첨부). 입력창 왼쪽 클립 버튼 | 새로 만듦. widget.css .qw-att-*, .qw-clip | /w/:ws/:widget |
| WidgetChatAttachSend | 위젯에서 보내기 전 첨부(올리는 중 막대, 10MB 넘는 파일 안내 줄) | 같은 파일 | 같은 주소 |
| WidgetChatNew | 위젯 새 대화(소개 카드와 자주 묻는 질문) | 같은 파일 | 같은 주소 |
| WidgetChatFaqSent | 위젯 새 대화에서 자주 묻는 질문을 누른 뒤(질문과 답변, 아래에 다른 질문과 직접 문의하기) | 같은 파일 | 같은 주소 |
| WidgetChatFaqDirect | 직접 문의하기를 누른 뒤(입력창 포커스와 툴팁) | 같은 파일 | 같은 주소 |
| WidgetChatWait | 위젯 기다림 안내(운영 중, 고객이 이어 보낸 뒤 카드가 마지막 메시지 아래로) | WidgetApp.tsx | /w/:ws/:widget |
| WidgetChatWaitOff | 위젯 기다림 안내(운영 시간 외, 다음 운영 시작 시각) | 같은 파일 | 같은 주소 |
| WidgetChatWaitDone | 위젯 기다림 안내(이메일 남긴 뒤 한 줄 확인과 바꾸기) | 같은 파일 | 같은 주소 |
| WidgetVerify | 위젯 이메일 확인 코드 | 같은 파일 | 같은 주소 |
| WidgetMobileInstall | 휴대폰에서 위젯을 처음 열 때 위젯 홈 위 quiry 앱 설치 안내 시트(Android 는 quiry.me/c/:site 새 탭에서 설치, 여기서 계속) | 새로 만듦 | /w/:ws/:widget (휴대폰, 첫 열기) |
| WidgetMobileInstallIos | 같은 시트의 iOS(quiry.me 를 Safari 에서 연 뒤 홈 화면에 추가 3단계). WidgetMobileInstall 을 platform="ios" 로 부름 | 같은 파일 | 같은 주소 |
| Launcher | 위젯 상태 | loader/w.js | /w.js |
| ConsoleInbox | 받은 문의 | src/app/console/[ws]/inbox/page.tsx, src/components/console/ConversationView.tsx, ContactPanel.tsx | /console/:ws/inbox |
| ConsoleInboxAi | 받은 문의의 AI 답변(이름 옆 AI 답변 칩, 아래 줄에 보낸 토큰). 운영자 메시지 이름은 고객에게 보인 이름, 실제 보낸 멤버나 토큰은 이름에 올리면 툴팁 | ConversationView.tsx | /console/:ws/inbox |
| ConsoleContactHover | 받은 문의에서 고객 이름에 올렸을 때 요약 카드. 고객 이름은 어디서든 고객 상세 링크 | 고객 이름이 나오는 콘솔 화면 전부 | /console/:ws/... |
| ConsoleInboxEmpty | 받은 문의 빈 상태: 지금 보기만 비었을 때(다른 곳 문의로 가는 버튼) + 오른쪽 오늘 현황(새 문의, 답장 필요, 평균 첫 응답, 오래 기다린 문의) | 새로 만듦 | /console/:ws/inbox |
| ConsoleInboxZero | 받은 문의 빈 상태: 진행 중 0건(끈 매듭 그림, 모두 답했어요) + 오늘 끝낸 문의 | 새로 만듦 | /console/:ws/inbox |
| ConsoleInboxFirst | 받은 문의 빈 상태: 문의가 한 번도 없는 워크스페이스(설치 코드 복사, 테스트 문의) + 오른쪽 시작하기 단계 | 새로 만듦 | /console/:ws/inbox |
| ConsoleInboxQuiet | 받은 문의 빈 상태: 고른 사이트에 문의가 한 번도 없음(목록 안내 + 오른쪽 사이트 점검 단계, 위젯이 안 보이나요) | 새로 만듦 | /console/:ws/inbox?w= |
| ConsoleInboxFaq | 받은 문의: 고객이 위젯에서 자주 묻는 질문을 본 대화. 고른 질문은 고객 말풍선에 질문만(위에 흐린 '자주 묻는 질문' 표시와 옅은 선), 답은 우리 쪽 '자동응답'(흰 바탕, 실선 테두리, 사람 이름 없음). 자동응답은 상담원 답장으로 치지 않음(목록 '나:' 미리보기, 답장 필요 판단 제외) | 받은 문의 대화 | quiry.me/:ws/inbox/:id |
| ConsoleInboxFilter | 받은 문의 상세 필터 다이얼로그(검색창 옆 버튼). 검색어와 찾을 곳, 상태, 답장, 사이트, 담당자(나, 담당 없음 칩 + 멤버 찾기 칸), 기간, 그 밖. 결과 N건 보기 | 새로 만듦 | /console/:ws/inbox |
| ConsoleInboxLink | 받은 문의 대화의 링크 미리보기(이미지 카드, 이미지 없는 카드, 링크만). 고객 파란 말풍선 안 링크는 말풍선 글자색 | src/components/LinkCard.tsx, console.css .q-lcard | /console/:ws/inbox |
| ConsoleInboxAttach | 받은 문의 대화의 첨부(이미지, 파일, 보내기 전 첨부 줄, 보내기 옆 클립), 고객 패널의 이 문의의 파일 | 새로 만듦. console.css .q-att-*, .q-clip | /console/:ws/inbox |
| ConsoleImageViewer | 받은 문의에서 이미지를 눌렀을 때 크게 보기(이전, 다음, 원본 받기, 닫기) | 새로 만듦. console.css .q-lb | /console/:ws/inbox |
| ConsoleContacts | 고객 목록(검색 사이드바, 태그 필터와 태그 열) | src/app/console/[ws]/contacts/page.tsx | /console/:ws/contacts |
| ConsoleContactsTags | 고객 목록을 사이트, 태그(하나라도/모두), 추가 필드 조건으로 거른 상태. 회사 · 직책 열, '열' 버튼 | src/app/console/[ws]/contacts/page.tsx | /console/:ws/contacts?tag=… |
| ConsoleContactsTagBulk | 고객 목록에서 여러 명 골라 태그 달기와 빼기, 태그 검색과 새 태그 만들기 | src/app/console/[ws]/contacts/page.tsx | /console/:ws/contacts |
| ConsoleContactDetail | 고객 상세(태그 칸, 추가 필드) | src/app/console/[ws]/contacts/[id]/page.tsx | /console/:ws/contacts/:id |
| ConsoleContactDetailEdit | 고객 상세 고객 정보를 그 자리에서 편집(이름, 이메일, 휴대폰. 회원 ID 잠금, 메모는 따로) | src/app/console/[ws]/contacts/[id]/page.tsx, ContactEditor.tsx | /console/:ws/contacts/:id |
| ConsoleContactDetailConvs | 고객 상세 문의 탭의 검색과 필터(상태, 사이트, 담당자, 기간, 정렬) | src/app/console/[ws]/contacts/[id]/page.tsx | /console/:ws/contacts/:id?tab=convs |
| ConsoleContactDetailActivity | 고객 상세 활동 탭의 검색과 필터(종류, 누가, 사이트, 기간), 날짜별 묶음 | src/app/console/[ws]/contacts/[id]/page.tsx | /console/:ws/contacts/:id?tab=activity |
| SettingsGeneral | 설정 워크스페이스 > 기본(로고와 이름, 그리고 모든 사이트의 기본값: 응대 표시, 위젯 언어, 운영 시간, 개인정보 처리방침 주소) | src/app/console/[ws]/settings/page.tsx | /console/:ws/settings |
| WsTheme | 설정 워크스페이스 > 디자인(모든 사이트의 기본 색, 위젯, 고급. 머리 오른쪽 미리보기 스위치). 위젯에 'quiry 표시' 토글(위젯 홈, quiry 설문, 고객 메일 맨 아래 quiry 표시. 기본 켜짐, Free는 잠김과 Partner 칩, Partner만 끌 수 있음) | 새로 만듦. 사이트 디자인 탭과 같은 편집기 | /console/:ws/settings/design |
| WsConversation | 설정 워크스페이스 > 새 대화(모든 사이트의 기본 소개 카드, 연락처 받기, 자주 묻는 질문) | 새로 만듦 | /console/:ws/settings/conversation |
| WsNotifications | 설정 워크스페이스 > 알림(알림 간격, 고객에게 보내는 방법, 모든 사이트에 보내는 알림과 웹훅, 알림 메일) | 새로 만듦 | /console/:ws/settings/notifications |
| SettingsWidgets | 설정 사이트 > 설치 탭(설치 코드, 문의 페이지 주소와 quiry 앱 문의함 표시, 허용 도메인, 로그인 사이트 연결) | settings/widgets/ 를 사이트 화면으로 옮김 | /console/:ws/settings/sites/:site/install |
| SettingsTheme | 설정 사이트 > 디자인 탭(색과 고급, 위젯. 머리 오른쪽 미리보기 스위치. 섹션마다 워크스페이스와 같게/이 사이트만 따로) | settings/theme/page.tsx, ThemeEditor.tsx 를 사이트 화면으로 옮김 | /console/:ws/settings/sites/:site/design |
| SettingsThemePreviewOff | SettingsTheme 에서 미리보기 스위치를 끈 상태(위젯과 위젯 창이 사라짐. 끈 상태는 브라우저에 기억) | SettingsTheme 와 같은 편집기 | /console/:ws/settings/sites/:site/design, /console/:ws/settings/design |
| SiteBasic | 설정 사이트 > 기본 탭(파비콘과 이름, 사이트 삭제는 사이트 전용. 응대 표시, 위젯 언어, 운영 시간, 개인정보 처리방침 주소는 워크스페이스 값을 따르거나 덮어씀) | 새로 만듦 | /console/:ws/settings/sites/:site |
| SiteConversation | 설정 사이트 > 새 대화 탭(소개 카드, 연락처 받기, 자주 묻는 질문. 각각 워크스페이스 값을 따르거나 덮어씀) | 새로 만듦. 지금 위젯과 설치의 FAQ 편집을 옮김 | /console/:ws/settings/sites/:site/conversation |
| SiteNotifications | 설정 사이트 > 알림 탭(알림 간격과 알림 메일은 워크스페이스 값을 따르거나 덮어씀. 보내는 알림은 워크스페이스 것과 이 사이트 것을 함께 보여 줌) | settings/notifications/page.tsx 의 사이트 설정 부분 | /console/:ws/settings/sites/:site/notifications |
| SiteNotificationsWebhookLimit | SiteNotifications 위 Free 웹훅 한도 안내 창(Free 는 워크스페이스당 웹훅 1개, 워크스페이스 공통과 사이트별 합산. 워크스페이스 알림의 웹훅 추가에서도 같은 창) | 새로 만듦. 웹훅 추가 버튼에서 띄움 | /console/:ws/settings/sites/:site/notifications, /console/:ws/settings/notifications |
| SettingsNotifications | 설정 내 계정 > 내 알림(받을 사이트, 받는 방법) | settings/notifications/page.tsx 에서 개인 설정만 남김 | /console/:ws/settings/me/notifications |
| SettingsContactFields | 설정 고객 필드와 태그(추가 필드 이름, 종류, 순서. 태그 이름과 색, 합치기, 지우기) | (새로) src/app/console/[ws]/settings/contact-fields/ | /console/:ws/settings/contact-fields |
| ImportGuide | 고객이 없을 때: 빈 목록이 고객 가져오기를 권함. 이 파일 하나가 고객 가져오기 전체 흐름(파일, 질문, 진행, 끝, 돌아온 목록)을 그립니다. 눌러 볼 수 있음 | src/app/lead/[ws]/import, 고객 목록 | lead.quiry.me/:ws |
| ImportGuideFile | 파일 고르기 창: 템플릿을 받아 채워서 올리기 | 같음 | 같음 |
| ImportGuideAsk | 파일을 올린 뒤: 파일에서 모르는 것만 묻고 오른쪽에 가져온 뒤의 숫자 | 같음 | 같음 |
| ImportGuideReady | 질문이 끝난 뒤: 버튼 하나로 가져옴 | 같음 | 같음 |
| ImportGuideBack | 끝난 뒤 돌아온 고객 목록: '방금 가져온 고객' 필터 | 같음 | 같음 |
| ImportGuideMenu | 고객이 있을 때: 가져오기는 더 보기 안에만 | 고객 목록 | 같음 |
| ImportGuideFields | 태그와 추가 정보가 든 파일: 넣을 자리를 모르는 정보만 물음 | src/app/lead/[ws]/import | 같음 |
| ImportGuideStibee | 스티비 파일: 구독 중인지, 동의한 날만 물음. Free 한도를 넘으면 가져오기 전에 멈추고 요금제를 안내 | 같음 | 같음 |
| ImportGuideSettings | 고객 설정의 가져오기와 내보내기. 최근 가져오기와 되돌리기 | src/app/lead/[ws]/import/page.tsx | lead.quiry.me/:ws/import |
| ImportGuideTerm | 약관과 동의 목록 아래에서 동의한 고객 가져오기를 권함. 받아 둔 동의가 생기면 더 보기로 | 약관과 동의 목록 | term.quiry.me/:ws |
| ImportPlace | 받은 문의가 없을 때 지난 대화 가져오기. 이 파일 하나가 문의, 설문, 응답, 발송의 가져오기 흐름을 그립니다(at, step, used) | 받은 문의 빈 상태 | /console/:ws/inbox |
| ImportPlaceInboxLook, ImportPlaceInboxBack | 지난 대화: 파일을 올린 뒤 첫 대화 확인, 가져온 뒤 | 같음 | 같음 |
| ImportPlaceForm, ImportPlaceFormLook, ImportPlaceFormMenu | 설문 가져오기: 만든 설문이 없을 때, 이름과 사이트와 질문 확인, 설문이 있을 때(더 보기) | src/app/form/FormImport.tsx | form.quiry.me/:ws |
| ImportPlaceResponse, ImportPlaceResponseLook, ImportPlaceResponseBack | 응답 가져오기: 받은 응답이 없을 때, 답변이 들어갈 질문 확인, 가져온 뒤 | src/app/form/[ws]/f/[id]/responses/ImportFlow.tsx | form.quiry.me/:ws/f/:id/responses |
| ImportPlaceSend, ImportPlaceSendLook, ImportPlaceSendBack, ImportPlaceSendMenu | 지난 발송 가져오기: 보낸 메일이 없을 때, 지난 발송 확인, 가져온 뒤, 보낸 메일이 있을 때(더 보기) | 새로 만듦 | send.quiry.me/:ws |
| SettingsLegal | 설정 약관과 개인정보(quiry 약관 판과 동의 기록, 처리방침에 넣을 문구 복사. 우리 처리방침 주소는 사이트 기본 탭으로 옮김) | src/app/console/[ws]/settings/legal/ | /console/:ws/settings/legal |
| SettingsMemberList | 설정 멤버 | settings/members/page.tsx | /console/:ws/settings/members |
| SettingsMembers | 설정 권한 그룹(적용할 사이트, 사이트 권한과 워크스페이스 권한, 묶음별 모두 선택). 사이트 권한에 설문 4개(form.read, form.manage, form.response.read, form.delete), 전체 32개 | settings/groups/page.tsx | /console/:ws/settings/groups |
| SettingsTokens | 설정 API 토큰 | settings/tokens/page.tsx, TokenCreate.tsx | /console/:ws/settings/tokens |
| SettingsTokensEdit | 설정 API 토큰 수정 창(이름, 권한). 권한에 설문 줄 | settings/tokens/page.tsx, TokenCreate.tsx | /console/:ws/settings/tokens |
| SettingsWebhook | 설정 사이트 > 알림 > 웹훅 추가와 편집(직접 설정). 보낼 때에 '설문 변경'(form.*, 기본 꺼짐), 변수 {{started_via}} {{form.id}} {{form.name}} | settings/notifications/webhooks/ 를 사이트 아래로 | /console/:ws/settings/sites/:site/notifications/webhooks/new, /:id |
| SettingsWebhookPreset | 설정 웹훅 프리셋 선택 상태(Slack) | 같은 화면 | 같은 주소 |
| Emails | 이메일 4종(고객 답변 알림, 멤버 새 문의, 고객 확인 코드, 멤버 초대) | lib/mail.ts, notify/adapters/email.ts, lib/widget.ts, settings/members/page.tsx | 메일 |
| Sms | 문자 2종(고객 답변 알림, 고객 확인 코드) | notify/adapters/sms.ts | 문자 |
| ShareOg | 공유 미리보기 이미지(og:image) 1280x640 | public/og.png, src/lib/seo.ts OG_IMAGE | quiry.me 공개 페이지 |
| SettingsProfile | 설정 내 정보(사진, 이름, 이메일, 기본 그림과 배경색). 767 이하 맨 아래 '프루퍼에 문의하기'와 로그아웃 | settings/profile/ (새로 만듦) | /console/:ws/settings/profile |
| AccountMenu | 레일 아래 내 계정 메뉴(열린 상태) | console/[ws]/layout.tsx 의 내 계정 버튼 | 모든 콘솔 화면 |
| SkeletonInbox | 받은 문의 불러오는 중(목록, 대화, 고객 정보) | inbox/page.tsx, ConversationView.tsx, ContactPanel.tsx | /console/:ws/inbox |
| SkeletonContacts | 고객 목록 불러오는 중(표만) | contacts/page.tsx | /console/:ws/contacts |
| SkeletonContactDetail | 고객 상세 불러오는 중 | contacts/[id]/page.tsx | /console/:ws/contacts/:id |
| SkeletonSettings | 설정 화면 불러오는 중(모든 설정 화면 공통) | settings/loading.tsx (새로 만듦) | /console/:ws/settings/* |
| SkeletonWidgetHome | 위젯 홈 불러오는 중. 머리까지 그린 것은 w.js 패널이 iframe 을 그리기 전 모습 | WidgetApp.tsx, loader/w.js | /w/:ws/:widget, /w.js |
| SkeletonWidgetChat | 위젯 문의 열 때 대화 불러오는 중 | WidgetApp.tsx | /w/:ws/:widget |
| Landing | 문의 랜딩. 2026-12-13 결정으로 chat.quiry.me 로 옮김(머리 워드마크 'quiry chat'). 첫 화면(이어지는 대화 이야기, 설치, 내 AI, 요금(Free·Partner), 자주 묻는 질문, 위젯 열기). 맨 끝 바닥 위에 'quiry 패밀리' 두 서비스 로고 카드(지금 사이트는 '지금 보고 있어요' 칩, 다른 쪽은 둘러보기 링크, 도메인은 오른쪽 아래) | src/app/page.tsx → chat.quiry.me 의 / | chat.quiry.me/ |
| LandingMotion | 랜딩 인터랙션과 모션 가이드(구현 기준은 Landing 보드 스크립트) | src/app/page.tsx, 랜딩 모션 클라이언트 컴포넌트 | / |
| Login | 로그인(제목, 탭 이름, 랜딩과 문서 머리 버튼 모두 "로그인". "콘솔 로그인"은 쓰지 않음) | src/app/login/ | /login |
| LoginSent | 로그인 링크 메일을 보낸 뒤 | src/app/login/ | /login (보낸 뒤) |
| Legal | 정책 페이지(이용약관, 개인정보 처리위탁 약관, 개인정보 처리방침 탭. 원문은 WS 프로젝트/quiry/법무) | src/app/terms/, src/app/privacy/ | /terms, /terms/dpa, /privacy |
| Manual | 매뉴얼 처음(목차, 묶음별 장 목록) | src/components/manual/ManualPage.tsx, src/manual/index.*.md | /docs, /en/docs |
| ManualChapter | 매뉴얼 장(위젯 설치하기). 왼쪽 목차, 본문, 이전/다음 | 같은 컴포넌트, src/manual/install.ko.md | /docs/:장 |
| ManualChapterEn | 매뉴얼 장 영어 | 같은 컴포넌트, src/manual/install.en.md | /en/docs/:장 |
| CompactManual | 매뉴얼 장 휴대폰(390). ManualChapter 를 불러오는 보드 | 같은 컴포넌트 | 같은 주소 |
| ManualChapterMigrate | 매뉴얼 장 "채널톡에서 옮겨 오기"(시작하기 묶음, 위젯 설치하기 다음). 원고 정본은 워크스페이스 `매뉴얼/원고/from-channeltalk.*.md` | 같은 컴포넌트, src/manual/from-channeltalk.*.md(새로 만듦) | /docs/from-channeltalk |
| ManualChapterForms | 매뉴얼 장 "설문 만들기"(quiry 설문 묶음 첫 장). 설문 목록과 기본 설문, 질문 종류, 키, 숨긴 질문, 답장 연락처, 설정, 공유, 보관과 지우기 | 같은 컴포넌트, src/manual/forms.*.md | /docs/forms |
| ManualChapterForm | 매뉴얼 장 "사이트에 설문 띄우기". 설치 코드와 모듈, 설문 모듈 넣기, data-quiry-form, Quiry.form.open 옵션, AI에게 부탁하기, 잘 안 될 때. 기존 장 보강은 메모 n-mcp | 같은 컴포넌트, src/manual/form-install.*.md | /docs/form-install (form.quiry.me/docs 가 여기로) |
| ManualChapterFormResp | 매뉴얼 장 "응답과 받은 문의". 응답 표, 찾고 거르기, CSV, 받은 문의의 설문 대화, quiry 고객과 잇기. 종료한 대화는 답장 상태 대신 종료 | 같은 컴포넌트, src/manual/form-responses.*.md | /docs/form-responses |
| ChannelTalkMigrate | 채널톡 이관 페이지(히어로, quiry 소개 네 항목, 프루퍼 사례 숫자와 날짜 흐름, 네 단계, 코드 대응표, 옮기는 범위 표, 자주 묻는 질문, 파란 띠 CTA). 랜딩과 같은 종이색, 동물 프로필, 파란 끈 | 새로 만듦 | /channeltalk |
| CompactChannelTalk | 채널톡 이관 페이지 휴대폰(390). ChannelTalkMigrate 를 불러오는 보드 | 같은 페이지 | 같은 주소 |
| WorkspacePick | 콘솔 워크스페이스 선택(둘 이상일 때) | src/app/console/page.tsx | /console |
| WorkspaceNone | 들어갈 워크스페이스가 없을 때 | src/app/console/page.tsx | /console |
| WorkspaceDowngradePick | Partner 가 끝나 소유한 Free 워크스페이스가 2개 이상일 때 남길 1개 고르기 | src/app/console/page.tsx (예정) | /console |
| WorkspacePickLocked | 고른 뒤 워크스페이스 선택(잠긴 워크스페이스는 내보내기만) | src/app/console/page.tsx (예정) | /console |
| MobileInstall | 고객 앱 첫 방문. 서비스 주소로 들어온 브라우저 화면 위 설치 안내 시트(안드로이드 설치 버튼, iOS 홈 화면에 추가 3단계. 보드의 platform 값으로 바꿔 봄) | 새로 만듦 | /c/:site (브라우저) |
| MobileSignedOut | 고객 앱 로그인(로그아웃 상태로 앱을 열었을 때. 하단 탭 없음) | 새로 만듦 | /c/ (로그아웃) |
| MobileSignInVerify | 고객 앱 로그인 확인 코드 | 새로 만듦 | /c/ (로그인 중) |
| MobileHome | 고객 앱 문의함(여러 서비스 문의를 한 목록에. 서비스 셀렉트로 거르기) | 새로 만듦 | /c/ |
| MobileHomeNew | 고객 앱 문의함에서 떠 있는 "새 문의" 버튼을 눌렀을 때 "어디에 문의할까요?" 시트(최근 문의한 곳과 운영 상태, 예전에 문의한 곳) | 새로 만듦 | /c/, /c/new |
| MobileServices | 고객 앱 서비스 서랍(문의한 서비스 아이콘 그리드, 진행 중과 종료) | 새로 만듦 | /c/services |
| MobileList | 고객 앱 서비스 화면(한 서비스의 문의 목록, 새 문의, 알림) | 새로 만듦 | /c/:site |
| MobileChat | 고객 앱 문의(대화와 앱 알림, 이메일 알림 받기) | 새로 만듦. 위젯 문의 화면과 같은 구성 | /c/:site/:conversation |
| MobileChatAttach | 고객 앱 대화의 첨부(이미지, 파일, 보내기 전 첨부). 위젯 첨부와 같은 구성 | 위젯과 같은 컴포넌트 | /c/:site/:conversation |
| MobileVerify | 고객 앱 이메일 추가 확인 코드 | 새로 만듦 | /c/verify |
| MobileMe | 고객 앱 내 정보(이메일, 알림, quiry.me, 약관, 개인정보 처리방침, 로그아웃) | 새로 만듦 | /c/me |
| AppManifest | 고객 앱 manifest, head 태그, 아이콘 규격(화면 아님) | public/c/manifest.webmanifest, /c 레이아웃 head (새로 만듦) | /c/manifest.webmanifest |

### 반응형 보기 보드 (캔버스 "반응형 (휴대폰, 태블릿)" 페이지)

원본 보드를 기기 폭으로 불러와 보여 주는 보드입니다. 내용은 원본(ConsoleInbox, ConsoleContacts, ConsoleContactDetail, SettingsProfile, Landing, TermItems 외 약관과 동의 보드)이 정하고, 이 보드들은 그 폭에서 어떻게 보여야 하는지의 판정 기준입니다. 파일만 열면 원본을 불러오지 못하니 캔버스 화면이나 원본 보드를 그 폭으로 열어 봅니다.

| 폭 | 보드 |
|---|---|
| 휴대폰 390 x 844 | CompactInboxList(문의 목록), CompactInboxConv(문의), CompactInboxInfo(고객 정보), CompactInboxBrowser(브라우저에서 앱 설치 알림), CompactInstallGuide(앱 설치 안내), CompactInboxPush(앱 알림 켜기 알림), CompactContacts, CompactContactsFilter, CompactContactDetail, CompactProfile |
| 태블릿 세로 834 x 1112 | TabletInboxConv, TabletInboxInfo(고객 정보 서랍), TabletContacts, TabletContactDetail, TabletProfile |
| 태블릿 가로 1180 x 820 | TabletWideInboxConv, TabletWideInboxInfo(고객 정보 서랍), TabletWideContactDetail |
| 휴대폰 390 x 844 (랜딩) | CompactLanding(quiry.me 랜딩. 보드 안에서 스크롤) |
| 휴대폰 390 x 844 (약관과 동의) | CompactTermItems(목록), CompactTermItemDetail(항목 상세), CompactTermItemEditor(편집기 상태), CompactTermItemPublish(배포 모달). 원본 TermItems, TermItemDetail, TermItemEditor, TermItemPublish 의 767 블록(결정이력 2026-12-19 약관과 동의 콘솔 휴대폰 배치) |

### quiry 설문 보드 (캔버스 "콰이어리 설문 (form.quiry.me)" 페이지)

form.quiry.me 는 설문을 다루는 별도 서비스입니다. 계정, 워크스페이스, 고객, DB, 디자인은 quiry.me 와 함께 쓰고, 서비스 색만 청록(#0E7581)입니다(메모 n-color). 방문자가 보는 설문 화면은 사이트 위젯 테마 색을 따릅니다. 화면 용어는 설문, 질문, 키입니다. 스펙은 캔버스 메모 n-form, 코어와 모듈 구조는 n-module, MCP·권한·매뉴얼은 n-mcp, 그리고 결정이력 '콰이어리 폼 (1)~(7)'.

| 보드 | 화면 | 코드 | 주소 |
|---|---|---|---|
| CmpAvatarStack | 컴포넌트 원본: 여러 프로필 묶음(size, label). 하나씩 번갈아 튐 | 새로 만듦 | 공유 창 등 |
| FormList | 설문 목록 Free(기본 설문 맨 위 고정, 잠김, 한도 안내, 설문 모듈 넛지(못 본 사이트만, 닫기), 검색·상태·정렬·페이지, 보관함 버튼). 사이트 고르기 옆 설치 상태 칩('설문 모듈 필요' / '설치됨'). 레일 맨 위 워크스페이스 로고, 설문, 프루퍼에 문의하기 | 새로 만듦 | form.quiry.me/:ws/:site |
| FormListMany | 설문 목록 Partner(설문 많을 때, 공개 중·비공개) | 새로 만듦 | form.quiry.me/:ws/:site |
| FormListArchive | 보관함 Free(보관됨 칩, 응답 보기, 꺼내기, 보관한 설문도 Free 한도에 셈) | 새로 만듦 | form.quiry.me/:ws/:site/archive |
| FormListInboxIntro | form.quiry.me 콘솔 첫 안내: 레일의 파란 'quiry 받은 문의' 아이콘을 가리키는 말풍선 '답변은 quiry 받은 문의로 들어와요'(알겠어요 / 받은 문의 열기). 계정마다 한 번 | 새로 만듦 | form.quiry.me/:ws/:site |
| FormListSitePick | 사이트 고르기 팝오버: 목록 줄마다 사이트 파비콘(없으면 첫 글자), 이름, 도메인. 지금 사이트는 연한 청록 배경 | 새로 만듦 | 같음 |
| FormEdit | 설문 편집 질문 탭(누른 질문을 그 자리에서 펼쳐 고침, 질문 종류, 예시 문구, 안내 문구, 키, 필수, 숨기기). 'quiry 고객에 연결' 고르기: 이름, 이메일, 전화 질문만 고객 이름, 고객 이메일(답장 알림 주소), 고객 휴대폰에 연결하고 고르면 예약 키 name, email, phone 이 정해져 키는 읽기만. 연결 안 함이면 키를 직접 씀. 접힌 질문에는 '고객 이름' 같은 칩. 질문마다 켜던 '답장 연락처'는 없앰 | 새로 만듦 | form.quiry.me/:ws/f/:id |
| FormEditTitle | 설문 편집: 제목과 설명을 질문처럼 눌러 그 자리에서 고침(제목 60자, 설명 300자, 위쪽 이름 칸과 같은 값) | 새로 만듦 | form.quiry.me/:ws/f/:id |
| FormEditTypes | 질문 종류별로 펼친 모습(이름과 전화와 이메일은 quiry 고객에 연결, 이름, 이메일, 전화, 짧은 글·긴 글 최대 글자 수, 하나 고르기 보기와 기타·보여 주는 방식, 여러 개 고르기 개수 제한, 숨긴 질문, 종류 바꾸기 메뉴) | 새로 만듦 | 같은 화면 |
| FormSettings | 설문 설정(제출 뒤 문구와 팝업 닫기, 연락처 인증·한 사람당 하나·임시저장, 알림 사이트와 같게/따로, 보관하기, 지우기) | 새로 만듦 | form.quiry.me/:ws/f/:id/settings |
| FormResponses | 응답 표(답변 검색, 필터 칩, 대화 상태, quiry 고객 열, 확인된 이메일 체크, CSV 는 거른 결과대로, 페이지). 대화 상태는 답장 필요, 답장함, 종료(종료한 대화는 마지막이 고객 메시지여도 답장 필요로 세지 않음, 회색 점). 대화 칸은 뱃지 없이 점+글자+화살표 링크 하나(폭 고정, 화살표 오른쪽 끝). 답장 필요만 본문색, 답장함과 종료는 회색 글자(점 색으로 구분). 대화 없는 줄의 대화 열기는 회색 글자 링크 | 새로 만듦 | form.quiry.me/:ws/f/:id/responses |
| FormResponsesFilter | 응답 필터 더하기(대화 상태 진행 중·보류·종료, 답장 답장 필요·답장함, 질문 키, quiry 고객, 제출 날짜 / 값과 응답 수). 용어는 받은 문의와 같음 | 새로 만듦 | 같은 화면 |
| FormResponsesFilterVars | 필터 종류별 오른쪽(값 체크 목록, 글 조건, quiry 고객, 제출 날짜 레인지피커) | 새로 만듦 | 같은 화면 |
| FormResponsesHover | 응답 표 고객 이름 호버(받은 문의와 같은 CmpContactCard, 누르면 고객 상세) | 새로 만듦 | 같은 화면 |
| FormResponsesDetail | 응답 표에서 한 줄을 누르면 오른쪽 패널(460px)에 응답 전체: 고객, 회사, 제출 시각, 답장 상태 / 질문마다 이름과 키, 답변 전체(줄바꿈 그대로, 자르지 않음) / 숨긴 질문 따로 / 제출 시각, quiry 고객 링크 / 위아래 화살표와 J, K로 이전 다음, Esc 닫기 / 답변 복사, 대화 보기. 고른 줄은 청록 바탕과 왼쪽 막대. 고객 이름과 대화 보기 링크는 지금처럼 바로 이동 | 새로 만듦 | 같은 화면 |
| FormShare | 공유 창(편집할 수 있는 사람, 제출할 수 있는 사람, 사이트에 넣기: 설치 코드·설문 모듈 설치 상태, 모달/전체 레이어/페이지 이동/임베드(Partner 전용, mode "embed" + target, data-mode="embed")를 2x2 카드로 고르고 Quiry.form.open 코드, 링크 복사, QR) | 새로 만듦 | 편집 화면 위 다이얼로그 |
| FormInstall | 사이트에 설치(설치 코드 확인, 설문 모듈 붙이기 AI에게 부탁/코드와 다시 확인, 설문 띄우기 data-quiry-form / Quiry.form.open, 오른쪽 모듈 목록). 레일 메뉴가 아닌 사이트 하위 화면('‹ 설문'), 설치 상태 칩·목록 넛지·공유 창에서 들어옴 | 새로 만듦, 모듈 public/m/form.js | form.quiry.me/:ws/:site/install |
| FormShareWho | 제출할 수 있는 사람 고르기(링크가 있는 모든 사람, 연락처를 인증한 사람, 워크스페이스 멤버만, 비공개) | 새로 만듦 | 같은 다이얼로그 |
| FormShareQr | QR 팝오버(단독 주소, PNG·SVG 저장) | 새로 만듦 | 같은 다이얼로그 |
| FormPopup | 방문자: 모달(Quiry.form.open mode modal, 값 미리 채움) | 설문 모듈 quiry.me/m/form.js (새로 만듦) | 고객 사이트 |
| FormLayer | 방문자: 전체 레이어(mode layer) | 같음 | 고객 사이트 |
| FormDone | 방문자: 제출 완료(완료 문구, 자동 닫힘) | 같음 | 고객 사이트 |
| FormPage | 방문자: 단독 주소(휴대폰, 모달도 휴대폰에서는 이 모습) | 새로 만듦 | form.quiry.me/f/:id |
| FormPageVerify | 방문자: 연락처 인증 코드 | 새로 만듦 | form.quiry.me/f/:id |
| FormPageDraft | 방문자: 임시저장하며 쓰기 | 새로 만듦 | form.quiry.me/f/:id |
| FormPageOnce | 방문자: 이미 응답함(한 사람당 하나) | 새로 만듦 | form.quiry.me/f/:id |
| FormMailOpen | 고객: 답장 메일 '문의 보기'로 연 설문 대화(단독 주소·QR이거나 설치 코드가 확인되지 않은 사이트일 때). 위에 '메일 링크로 열었어요 · 7일 동안 확인 코드 없이'와 앱에 추가, 보낸 설문 카드(머리는 테마와 상관없는 고정 색), 답장, 입력창 | quiry 앱 대화 src/app/c/[site]/[conversation] | quiry.me/c/:site/:conversation?quiry_key= |
| FormPageClosed | 지금 받지 않는 설문, 단독 주소(휴대폰). 비공개, 보관함, 지운 설문 모두 같은 화면(이유는 숨김, 지운 설문은 이름도 없이). '프루퍼에 문의하기'는 그 워크스페이스 사이트에 문의 위젯이 있을 때만, 사이트로 가기 | 새로 만듦 | form.quiry.me/f/:id |
| FormClosed | 지금 받지 않는 설문, 사이트 팝업(모달, 전체 레이어). '프루퍼에 문의하기'는 같은 사이트의 위젯 창을 연다. onSubmit 부르지 않음 | loader/form.js | Quiry.form.open |
| FormLoading | 설문 불러오는 중(사이트 모달 자리, 레이어·단독 주소도 같은 무대). 청록 끈이 그어지며 매듭, 캐릭터 셋이 차례로 콩, 뒤에 옅은 도형 배경. 0.3초 안이면 안 보임, 최소 0.6초, 8초 넘으면 '조금 오래 걸리고 있어요'+다시 시도, 움직임 줄이기, 청록 고정 | loader/form.js | Quiry.form.open |
| ConsoleInboxForm | quiry.me 받은 문의: 설문으로 시작한 대화(목록 표시, 설문 카드 미리 보기 4개) | src/app/console/[ws]/inbox | /console/:ws/inbox |
| ConsoleInboxFormLong | 받은 문의: 질문이 많은 설문(미리 보기만, 전체는 응답에서) | 같음 | 같음 |
| ConsoleInboxFormIntro | quiry.me 콘솔 첫 안내: 레일의 청록 'quiry 설문으로 가기' 아이콘을 가리키는 말풍선 'quiry에서 설문도 받을 수 있어요'(알겠어요 / quiry 설문 둘러보기). 계정마다 한 번, 설문 보기 권한 없는 멤버와 휴대폰 폭에는 안 띄움 | src/app/console/[ws]/inbox | /console/:ws/inbox |
| FormLanding | form.quiry.me 랜딩(quiry.me 랜딩 톤, 청록, 끈 로고 'form', 히어로 '응답은 쌓이는데 / 연락은 늦어지고 있나요?', 시그니처 '답변이 대화로' 데모(그림 속 설문 카드는 FormPopup, 대화 카드는 ConsoleInboxForm 모양 그대로), 위에서 아래로 한 이야기: 설문에 답변이 들어오면(누가 보냈는지 확인, 답변 아래에서 답장, 표와 CSV) -> 시트와 메일로 받던 때는(큰 글자 4줄, '설문은 사이트 안에서 받으세요') -> 설치는 코딩 AI에게 -> 요금 -> 끝 띠 '다음 답변부터는 늦지 않게 답장하세요'. 문구는 noslop 검토를 거침(숫자로 가리키는 말, 은유 없이), 한 가닥 실과 리본, FAQ 에 Tally 비교, 맨 끝 바닥 위에 'quiry 패밀리' 두 서비스 로고 카드) | 새로 만듦 | form.quiry.me |
| FormLandingMotion | 랜딩 인터랙션과 모션 가이드(화면 아님) | FormLanding 과 같음 | |
| TallyMigrate | Tally 사용자를 데려오는 마케팅 페이지. 채널톡 이관 페이지(ChannelTalkMigrate)와 같은 틀: 제목 위 알약 'Tally -> quiry 설문으로 옮기기', 'Tally 설문 응답, / 콰이어리가 옮겨 드려요'(채널톡 페이지 '채널톡 문의 기록, / 콰이어리가 옮겨 드려요'와 같은 꼴, Tally 로고를 어퍼스트로피처럼), 리드 '보이던 그대로 설문과 함께 지난 응답을 고객 데이터와 함께 가져와요.' -> 옮기는 순서(세 단계로 옮겨요, 단계마다 '우리 팀' 칩, 가져온 모습) -> 옮기는 범위(쓰던 설문 / quiry 설문 / 메모 표) -> 그런데 더 좋은 것도 있어요(큰 글자 띠 4줄, '이제 한곳에서 끝나요', 한계 한 줄) -> FAQ(요금은 맨 아래) -> 끝 띠. 히어로 끈은 viewBox 높이를 히어로 실제 높이 700에 맞춰 매듭이 말풍선 윗변에 걸림. form 랜딩 브랜드 문법(실, 매듭, 스티커, 말풍선, 리본) 그대로 | 새로 만듦 | form.quiry.me/tally |
| ShareOgForm | form.quiry.me 공유 미리보기 이미지(og:image) 1280x640. 종이 바탕, 끈 로고 quiry form, 제목 '설문 답변에 / 바로 답장하세요'(청록 밑줄), 부제 '답한 고객 기록, 이메일 알림, CSV 내려받기까지', form.quiry.me, 오른쪽 청록 판에 견적 요청 설문 카드와 고객, 팀 말풍선. HTML로 그린 카드를 캡처해 PNG로 쓴다 | public/og-form.png(새로), src/lib/seo.ts | form.quiry.me 공개 페이지(랜딩, /tally). 설문 단독 주소 /f/:id 는 제외 |
| TermLanding | term.quiry.me 랜딩(form 랜딩 톤, 풀색 #4D7C0F, 끈 로고 'term', 히어로 '약관은 올렸는데 / 동의 기록은 남아 있나요?', 시그니처 '체크가 동의 기록으로' 데모), 약관 쓰기, 동의 받기, 약관 바꾸기 세 장면, 큰 글자 띠, 코딩 AI로 붙이기, 요금(Free, term Business, Partner), 자주 묻는 질문, 마지막 띠, quiry 패밀리. 로그인하지 않은 사람이 본다. 제목, 설명, 언어별 주소, robots, sitemap 은 캔버스 메모 n-term-landing | src/app/term/page.tsx (지금은 로그인 카드) | term.quiry.me/, /en |

### quiry.me 패밀리 첫 화면 보드 (캔버스 "quiry.me" 페이지, 2026-12-13)

quiry.me 는 패밀리 첫 화면이 되고, 문의는 chat.quiry.me, 고객은 lead.quiry.me 로 갑니다. 옛 quiry.me 주소는 레거시 표로 옮겨 가며 주 1회 트래픽을 보고, 끊기면 그 리다이렉트를 끕니다.

| 보드 | 화면 | 코드 | 주소 |
|---|---|---|---|
| FamilyLanding | quiry.me 랜딩. 히어로 '흩어진 고객을 / 한 사람으로 모아보세요'와 고객 상세 실제 화면, 흩어진 동물 프로필이 끈으로 앱 카드에 들어가 고객 카드로 모이고 리본으로 묶이는 장면, 큰 글자 띠, AI Native(프롬프트 한 줄 설치, MCP), 쓰던 AI로 쓰기, 요금(기본 기능 + 무료 한도), FAQ, 마지막 띠 | (새로) quiry.me 의 / | quiry.me/ |
| FamilyLandingMotion | FamilyLanding 인터랙션과 모션, 끈 물리 값(화면 아님. 구현 기준은 FamilyLanding 보드 스크립트) | 같은 곳 | |

전체 설정(워크스페이스, 연동, 웹훅, 약관, 사이트, 멤버, 권한, 토큰, 내 정보, 내 알림) 보드는 이 페이지로 옮겼습니다. 패밀리 레일(`CmpConsoleRail mode="family"`)과 `CmpSettingsSide app="family"` 를 써서 앱 설정 묶음 없이 전체 설정만 보입니다. 앱 안에서 설정을 열면 같은 메뉴 위쪽에 그 앱 설정 묶음이 붙습니다(`app="inquiry|lead|form|send|link"`).

## 시안을 읽을 때 지켜야 할 것

1. **시안과 정확히 똑같게 만듭니다.** 배치, 구성, 문구, 모서리, 선, 그림자, 색, 글자 크기까지 보드와 같아야 합니다. 예외는 없습니다. 보드끼리 값이 어긋나거나 보드대로 만들 수 없으면 구현하지 말고 보드, 요소, 이유를 티켓에 적어 사람에게 올립니다
2. **문구는 화면 문구 기준을 따릅니다.** 워크스페이스 `프로젝트/quiry/설계/UX라이팅.md`. 보드 문구와 기준이 어긋나면 기준을 따르고 티켓에 적습니다
3. **보드의 이름, 숫자, 문의 내용은 예시입니다.** 실제 데이터로 채웁니다. 데이터가 없는 지표를 만들어 넣지 않습니다
4. **하나의 보드에 여러 순간을 겹쳐 그린 경우가 있습니다.** SettingsTheme 은 위젯을 끌어 옮기는 중과 로고와 이름에 마우스를 올린 팝오버를 한 화면에 그렸습니다. 동시에 일어나는 상태가 아닙니다

## 콘솔 반응형 (멤버 모바일 웹)

멤버가 이동 중에 휴대폰 브라우저나 홈 화면에 설치한 앱(PWA)으로 상담을 처리하는 용도입니다. 휴대폰에서는 받은 문의, 고객, 내 정보만 씁니다. 설정은 빠집니다.

모바일 전용 화면이나 컴포넌트는 없습니다. ConsoleInbox, ConsoleContacts, ConsoleContactDetail, SettingsProfile 보드는 한 파일이 폭에 따라 바뀝니다. 각 보드 `<style>` 끝의 `/* 반응형 */` 아래 미디어 쿼리가 기준이고, 1440 모양은 그대로입니다.

| 폭 | 바뀌는 것 |
|---|---|
| 1200 이상 | 데스크톱 그대로 |
| 1199 이하 | 받은 문의의 고객 패널이 열 대신 오른쪽 서랍(360). 대화 머리에 고객 정보 버튼. 고객 상세의 지표 칸 4개가 2개씩 |
| 1023 이하 | 받은 문의의 필터 열이 목록 위 가로 칩 줄로. 고객 목록의 필터 열이 검색 줄과 필터 버튼, 왼쪽 서랍으로 |
| 767 이하 | 한 번에 한 화면(목록, 대화, 고객 정보). 왼쪽 레일이 아래 탭 3개(받은 문의, 고객, 내 정보)로, 설정 아이콘은 숨김. 대화와 고객 정보 화면에서는 아래 탭을 숨기고 뒤로 버튼. 담당자, 보류, 종료는 둘째 줄로. 메뉴와 다이얼로그는 화면 아래에 붙음. 고객 표는 두 줄 목록 행으로. 라벨 칸 폼은 위아래로. 내 정보에서는 설정 메뉴 중 내 계정(내 정보, 내 알림)만 밑줄 탭으로, 맨 아래 로그아웃 |

- 터치 대상 44px, 입력 글자 16px(iOS 확대 방지), 아래 여백은 `env(safe-area-inset-bottom)`.
- 보드의 tweak `view`(ConsoleInbox: list, conv, info / ConsoleContacts: list, filter)는 767 이하에서 어느 화면이 보이는지 고르는 시안용 값입니다. 코드에서는 주소가 정합니다(`/inbox` 목록, `/inbox/:id` 대화). 넓은 화면에서는 무시됩니다.
- ConsoleInbox 의 `notice`(install, push)와 `sheet`(install)는 설치 안내, 알림 켜기 안내, 아이폰 홈 화면 추가 다이얼로그입니다. 기본은 꺼져 있습니다.
- `compact` 는 캔버스에서 휴대폰 아트보드끼리 링크를 잇는 값이라 코드와 상관없습니다.
- SettingsNotifications(내 알림)의 휴대폰 앱 알림 기기 행과 휴대폰·태블릿 폭 보드는 아직 캔버스에 반영되지 않아 이 스냅샷에 없습니다.

## 역할별로 무엇을 보는가

**개발자**: 구현 전에 대상 보드를 `snapshot/boards/` 에서 확인합니다. 보드의 `.dc.html` 은 캔버스 런타임용이라 파일만 열면 일부가 다르게 보일 수 있습니다. 화면으로 볼 때는 `<script src="./support.js">` 를 뺀 사본을 브라우저로 열거나 사람에게 캔버스 화면을 요청합니다.

**QA**: 판정 기준은 스냅샷입니다. 화면이 스냅샷과 다르면 실패입니다. 시안에 없는 화면은 판정불가입니다. 글자와 배경 대비는 4.5:1 이상이어야 합니다.

**디자이너**: 변경이 필요하면 보드와 요소, 바꿀 내용, 이유를 티켓에 정리해 사람에게 올립니다. 에이전트는 캔버스를 고칠 수 없습니다.

## 구조

```
design/
  snapshot/
    SOURCE.json      떠 온 캔버스의 주소, 버전, 시각, 뺀 보드
    pull.py          캔버스를 떠 와 boards/ 를 다시 쓴다
    stamp.py         스냅샷 모양 검사
    boards/          canvas.json + 보드(*.dc.html) + 보드가 쓰는 ds/(글꼴) + _blob/(캔버스 에셋)
```
