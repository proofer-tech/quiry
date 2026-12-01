/** 화면 문구 사전: 한국어/영어 두 벌과 조회 함수 (dira apps/teams/lib/i18n.ts 와 같은 방식).
 *
 *  의존성 0. 사전은 Record<string, string> 두 벌이고, 영어에 없는 키는 한국어로 대신 보인다(t 의 폴백).
 *  키 규약: `<영역>.<화면>.<요소>`. 영역은 common, widget, console, settings, mail, sms, notify, webhook, api, mcp.
 *  화면을 안 가리는 낱말(저장, 닫기 등)만 common.* 에 둔다.
 *  변수는 {name} 자리표시자로 넣고 t(locale, key, { name }) 로 채운다. 영어 단수는 `<key>#one` 키에 두고 tn() 이 고른다.
 *  사용자가 입력한 내용(워크스페이스 이름, 인사말, 메시지 본문, 멤버 이름)은 사전에 넣지 않는다.
 *
 *  2026-11-29 첫 사전: 코드 전수 조사로 뽑은 891개. ko 위 주석은 원래 문구가 있던 자리다(그때 기준, 구현하며 지운다).
 *  새 화면 문구는 반드시 여기에 ko 와 en 을 같이 넣는다. */

export type Locale = "ko" | "en";
export const LOCALES: Locale[] = ["ko", "en"];
export const DEFAULT_LOCALE: Locale = "ko";

/** 날짜와 시간 포맷용 Intl 로케일. 문구 사전이 아니라 Intl.DateTimeFormat 에 넘긴다 */
export const INTL_LOCALE: Record<Locale, string> = { ko: "ko-KR", en: "en-US" };

export function isLocale(v: unknown): v is Locale {
  return v === "ko" || v === "en";
}

/** Accept-Language 나 navigator.language 에서 고른다. 한국어가 아니면 영어 */
export function pickLocale(lang: string | null | undefined): Locale {
  return (lang ?? "").toLowerCase().startsWith("ko") ? "ko" : "en";
}

export const ko: Record<string, string> = {
  "app.me.title": "내 정보",
  "app.me.email": "이메일",
  "app.me.verified": "확인됨",
  "app.me.addEmail": "이메일 추가",
  "app.me.notify": "알림",
  "app.me.pushApp": "앱 알림",
  "app.me.pushEmail": "이메일 알림",
  "app.me.pushDenied": "브라우저 설정에서 알림을 허용해 주세요",
  "app.me.pushUnsupported": "이 브라우저는 앱 알림을 지원하지 않아요",
  "app.me.pushFail": "알림을 바꾸지 못했어요. 다시 시도해 주세요",
  "app.me.terms": "이용약관",
  "app.me.privacy": "개인정보 처리방침",
  "app.me.logout": "로그아웃",
  "app.verify.bar": "이메일 확인",
  "app.verify.back": "뒤로",
  "app.verify.emailTitle": "추가할 이메일을 입력해 주세요",
  "app.verify.emailLead": "확인 코드를 보내 드려요.",
  "app.verify.emailLabel": "이메일",
  "app.verify.send": "코드 받기",
  "app.verify.title": "6자리 코드를 입력해 주세요",
  "app.verify.sent": "으로 코드를 보냈어요.",
  "app.verify.digit": "{n}번째 숫자",
  "app.verify.code": "확인 코드",
  "app.verify.attempts": "5번까지 입력할 수 있어요",
  "app.verify.resend": "코드 다시 받기",
  "app.verify.confirm": "코드 확인",
  "app.verify.spam": "메일이 안 보이면 스팸함을 확인해 주세요.",
  "app.verify.retype": "이메일 다시 입력",
  "app.verify.err.invalid_email": "이메일 주소를 확인해 주세요",
  "app.verify.err.code_mismatch": "코드가 맞지 않아요",
  "app.verify.err.code_expired": "코드가 만료됐어요. 다시 받아 주세요",
  "app.verify.err.too_many_attempts": "입력 횟수를 넘었어요. 코드를 다시 받아 주세요",
  "app.verify.err.email_taken": "이미 다른 계정에 확인된 이메일이에요",
  "app.verify.err.other": "잠시 후 다시 시도해 주세요",
  "app.nav.label": "앱 메뉴",
  "app.nav.inbox": "문의함",
  "app.nav.services": "서비스",
  "app.nav.me": "내 정보",
  "app.nav.unreadSr": ", 새 답변 있음",
  "app.home.title": "문의함",
  "app.home.summary": "서비스 {sites}곳 · 새 답변 {unread}",
  "app.home.serviceFilter": "서비스",
  "app.home.allServices": "전체 서비스",
  "app.home.active": "진행 중",
  "app.home.closed": "종료",
  "app.home.newReply": "새 답변",
  "app.home.yesterday": "어제",
  "app.home.empty": "아직 남긴 문의가 없어요.",
  "app.home.emptyUnread": "새 답변이 없어요.",
  "app.new.title": "어디에 문의할까요?",
  "app.new.close": "닫기",
  "app.new.recent": "최근 문의한 곳",
  "app.new.old": "예전에 문의한 곳",
  "app.new.open": "운영 중",
  "app.new.closed": "운영 시간이 아니에요",
  "app.new.note": "처음 문의하는 곳은 그 서비스 사이트의 위젯에서 시작해 주세요. 한 번 문의하면 여기에도 생겨요.",
  "app.services.title": "서비스",
  "app.services.count": "서비스 {count}곳",
  "app.services.search": "서비스 찾기",
  "app.services.open": "진행 중",
  "app.services.past": "종료",
  "app.services.empty": "아직 문의한 서비스가 없어요.",
  "app.services.aria": "{name}, 새 답변 {count}개",
  "app.services.ariaOpenNow": "운영 중",
  "app.services.ariaClosedNow": "운영 시간 아님",
  "settings.tokens.oauthClientNew": "OAuth 클라이언트 만들기",
  "settings.tokens.oauthClients": "OAuth 클라이언트",
  "settings.tokens.oauthClientId": "클라이언트 ID",
  "settings.tokens.oauthClientSecret": "클라이언트 시크릿",
  "settings.tokens.oauthCopyId": "ID 복사",
  "settings.tokens.oauthCopySecret": "시크릿 복사",
  "settings.tokens.oauthWithSecret": "클라이언트 시크릿도 발급해요",
  "settings.tokens.oauthPublic": "시크릿 없음",
  "oauth.authorize.title": "{app} 연결",
  "oauth.authorize.desc": "{app}이 {workspace} 워크스페이스에 접근하려고 해요. 허용할 권한을 확인해 주세요.",
  "oauth.authorize.allow": "허용",
  "oauth.authorize.deny": "취소",
  "oauth.authorize.noPerm": "이 워크스페이스에서 허용할 수 있는 권한이 없어요.",
  "oauth.authorize.otherWs": "다른 워크스페이스 고르기",
  "oauth.authorize.unnamed": "이름 없는 앱",
  "oauth.authorize.pickTitle": "{app} 연결",
  "oauth.authorize.pick": "연결할 워크스페이스를 골라 주세요.",
  "oauth.authorize.none": "연결할 수 있는 워크스페이스가 없어요.",
  "oauth.authorize.invalidTitle": "연결할 수 없어요",
  "oauth.authorize.invalid": "연결 요청이 올바르지 않아요. 앱에서 다시 시도해 주세요.",
  "settings.tokens.oauth": "연결된 앱",
  "settings.tokens.oauthEmpty": "연결된 앱이 없어요.",
  // ---- common ----
  "console.workspaces.title": "워크스페이스 선택",
  "console.workspaces.desc": "들어갈 워크스페이스를 골라 주세요.",
  "console.workspaces.list": "워크스페이스",
  "console.workspaces.widgets": "위젯 {count}개",
  "console.workspaces.recent": "최근",
  "console.workspaces.unread": "안 읽은 문의 {count}개",
  "console.workspaces.denied": "이 워크스페이스에 접근할 권한이 없어요. 관리자에게 초대를 요청해 주세요.",
  "console.workspaces.noneTitle": "들어갈 워크스페이스가 없어요",
  "console.workspaces.noneDesc": "이 계정으로 받은 초대가 없어요. 초대 메일을 받은 주소로 로그인했는지 확인해 주세요.",
  "console.workspaces.first": "처음이신가요?",
  "console.workspaces.firstLink": "우리 서비스에 quiry 붙이기",
  "console.start.title": "quiry 시작하기",
  "console.start.name": "워크스페이스 이름",
  "console.start.slug": "주소",
  "console.start.url": "위젯을 붙일 사이트",
  "console.start.urlHint": "나중에 더 추가할 수 있어요",
  "console.start.submit": "시작하기",
  "console.start.plan": "워크스페이스 1개, 고객 연락처 1,000명까지",
  "console.start.invited": "초대를 받으셨나요?",
  "console.start.invitedLink": "초대받은 주소로 로그인",
  "console.start.err.name": "워크스페이스 이름을 입력해 주세요.",
  "console.start.err.slug": "주소는 영문 소문자, 숫자, 하이픈으로 3자에서 30자까지 쓸 수 있어요.",
  "console.start.err.slugTaken": "이미 쓰고 있는 주소예요. 다른 주소를 입력해 주세요.",
  "console.start.err.slugReserved": "쓸 수 없는 주소예요. 다른 주소를 입력해 주세요.",
  "console.start.err.url": "사이트 주소를 확인해 주세요. 예: https://example.com",
  "console.start.err.freeLimit": "Free는 워크스페이스 1개까지예요. 이미 만든 워크스페이스를 써 주세요.",
  "console.start.err.rateLimited": "짧은 시간에 너무 많이 만들었어요. 잠시 뒤에 다시 시도해 주세요.",
  "console.start.err.server": "만들지 못했어요. 잠시 뒤에 다시 시도해 주세요.",
  "console.start.setupTitle": "위젯을 붙여 주세요",
  "console.start.setupDesc": "코딩 AI에게 아래 문장을 그대로 보내면 돼요.",
  "console.start.waiting": "{host} 에서 위젯이 뜨기를 기다리고 있어요",
  "console.start.seen": "위젯이 붙었어요",
  "console.start.later": "나중에 붙일게요",
  "console.start.toInbox": "문의함으로 가기",
  "console.workspaces.add": "새 워크스페이스",
  "console.workspaces.addFree": "내 워크스페이스를 Free로 시작해요",
  "console.workspaces.addFull": "Free는 1개까지예요",
  "console.workspaces.addUpgrade": "Partner 알아보기",
  // src/app/console/[ws]/settings/widgets/page.tsx:157
  "common.add": "추가",
  // src/app/console/[ws]/inbox/loading.tsx:4, src/app/console/[ws]/inbox/page.tsx:18, src/app/console/[ws]/contacts/page.tsx:20, src/app/console/[ws]/contacts/page.tsx:21, src/lib/crm-data.ts:91 | Inbox filter, contacts quick view, and the 'any time' radio in Last seen / First visit facets
  "common.all": "전체",
  // src/app/console/[ws]/settings/widgets/page.tsx:157, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:309
  "common.cancel": "취소",
  // loader/w.js:70, public/w.js:1, src/app/console/[ws]/contacts/[id]/page.tsx:103, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:310, src/app/console/[ws]/settings/tokens/TokenCreate.tsx:29 | Launcher button aria-label while the panel is open.
  "common.close": "닫기",
  // src/app/console/[ws]/settings/widgets/CopyButton.tsx:11
  "common.copied": "복사했어요",
  // src/app/console/[ws]/settings/widgets/page.tsx:135, src/app/console/[ws]/settings/tokens/TokenCreate.tsx:28
  "common.copy": "복사",
  // src/app/console/[ws]/settings/notifications/page.tsx:99, src/app/console/[ws]/settings/notifications/page.tsx:135, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:75 | WF:75 is a screen-reader-only column header for the row delete buttons
  "common.delete": "삭제",
  // src/app/console/[ws]/contacts/[id]/page.tsx:103, src/app/console/[ws]/settings/notifications/page.tsx:98
  "common.edit": "편집",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:764, src/app/w/[ws]/[widget]/WidgetApp.tsx:777, src/components/console/Skeleton.tsx:186 | Screen-reader status in list and home skeletons.
  "common.loading": "불러오는 중",
  // src/app/console/[ws]/settings/page.tsx:78, src/app/console/[ws]/settings/page.tsx:103, src/app/console/[ws]/settings/widgets/page.tsx:115, src/app/console/[ws]/settings/widgets/page.tsx:155, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:208, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:323, src/app/console/[ws]/settings/notifications/page.tsx:88, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:197, src/app/console/[ws]/settings/tokens/page.tsx:69, src/app/console/[ws]/settings/tokens/TokenCreate.tsx:34, src/app/console/[ws]/settings/profile/ProfileForm.tsx:87, src/app/console/[ws]/settings/profile/ProfileForm.tsx:107 | Field label and table header; G:78 and PF:107 use it as the placeholder name in previews when the member has no name
  "common.name": "이름",
  // src/components/console/ContactPanel.tsx:26, src/components/console/ContactPanel.tsx:52, src/components/console/ContactPanel.tsx:59, src/components/console/ContactPanel.tsx:60, src/components/console/ContactPanel.tsx:62, src/components/console/ContactPanel.tsx:69, src/components/console/ContactPanel.tsx:80, src/components/console/ContactEditor.tsx:19, src/app/console/[ws]/contacts/page.tsx:197, src/app/console/[ws]/contacts/page.tsx:198, src/app/console/[ws]/contacts/page.tsx:199, src/app/console/[ws]/contacts/[id]/page.tsx:47, src/app/console/[ws]/contacts/[id]/page.tsx:105, src/app/console/[ws]/contacts/[id]/page.tsx:108, src/app/console/[ws]/contacts/[id]/page.tsx:109, src/app/console/[ws]/contacts/[id]/page.tsx:110, src/app/console/[ws]/contacts/[id]/page.tsx:111, src/app/console/[ws]/contacts/[id]/page.tsx:120, src/app/console/[ws]/contacts/[id]/page.tsx:127, src/app/console/[ws]/contacts/[id]/page.tsx:159, src/app/console/[ws]/contacts/[id]/page.tsx:160, src/app/console/[ws]/settings/members/page.tsx:52, src/app/console/[ws]/settings/members/page.tsx:137, src/app/console/[ws]/settings/groups/page.tsx:123, src/app/console/[ws]/settings/tokens/page.tsx:75, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:280, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:62 | Empty value placeholder in key/value rows, tables and KPI tiles
  "common.none": "없음",
  // src/app/console/[ws]/settings/widgets/page.tsx:80 | Fallback error toast for unknown error codes
  "common.retryFailed": "저장하지 못했어요. 다시 시도해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:732, src/components/console/ContactEditor.tsx:36, src/app/console/[ws]/settings/page.tsx:151, src/app/console/[ws]/settings/widgets/page.tsx:126, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:295, src/app/console/[ws]/settings/notifications/page.tsx:79, src/app/console/[ws]/settings/notifications/page.tsx:125, src/app/console/[ws]/settings/notifications/page.tsx:135, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:308, src/app/console/[ws]/settings/members/page.tsx:144, src/app/console/[ws]/settings/groups/page.tsx:146, src/app/console/[ws]/settings/profile/ProfileForm.tsx:111 | Contact edit submit button.
  "common.save": "저장",
  // src/app/console/[ws]/settings/page.tsx:97, src/app/console/[ws]/settings/widgets/page.tsx:79, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:293, src/app/console/[ws]/settings/notifications/actions.ts:60, src/app/console/[ws]/settings/notifications/actions.ts:121, src/app/console/[ws]/settings/groups/page.tsx:100, src/app/console/[ws]/settings/profile/ProfileForm.tsx:48
  "common.saved": "저장했어요.",
  // src/components/console/ContactEditor.tsx:36, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:295
  "common.saving": "저장 중",
  // src/app/console/[ws]/inbox/page.tsx:104, src/components/console/Skeleton.tsx:100, src/app/console/[ws]/contacts/page.tsx:141 | sr-only label of inbox search; submit button in contacts filter sidebar
  "common.search": "검색",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:585, src/components/console/ConversationView.tsx:185, src/components/console/Skeleton.tsx:62 | aria-label of the send (arrow) button.
  "common.send": "보내기",
  "common.sendEmpty": "내용을 입력해 주세요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:570, src/components/console/ConversationView.tsx:185, src/app/login/LoginForm.tsx:33 | Meta line under a message being sent.
  "common.sending": "보내는 중",
  // ---- widget ----
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:474 | Default aria-label of the header back button (Bar component); used by verify and contact screens.
  "widget.chat.back": "뒤로",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:558 | aria-label of the back button in the conversation header.
  "widget.chat.backToList": "내 문의로 돌아가기",
  // src/lib/theme.ts:21
  "widget.chat.defaultGreeting": "안녕하세요. 무엇이든 편하게 남겨 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:544 | Divider for system messages; {time} is timeOf() output wrapped in <span class=num>.
  "widget.chat.historyMarker": "이전 문의 기록 · {time}",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:562 | Bold intro title on a new conversation; {name} = theme name (workspace brand). The theme greeting (user content) follows it.
  "widget.chat.introTitle": "{name}에 문의하기",
  "widget.chat.faqTitle": "자주 묻는 질문",
  "widget.chat.faqTag": "자주 묻는 질문",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:755 | Screen-reader status in the conversation skeleton.
  "widget.chat.loadingConversation": "대화를 불러오는 중",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:580 | Screen-reader label of the composer textarea.
  "widget.chat.messageLabel": "메시지",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:581 | Composer placeholder.
  "widget.chat.placeholder": "메시지 입력",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:581 | Composer placeholder in theme preview mode.
  "widget.chat.previewPlaceholder": "미리보기에서는 보낼 수 없어요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:571 | Button inside the failed-send alert.
  "widget.chat.offline": "연결이 끊겼어요. 다시 연결하는 중이에요.",
  "widget.chat.resend": "다시 보내기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:30 | PREVIEW-ONLY sample data: customer message body.
  "widget.chat.sampleCustomerMessage": "안녕하세요. 다음 달 조직 진단을 받고 싶은데 12월 둘째 주에 시작할 수 있을까요?",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:24, src/app/w/[ws]/[widget]/WidgetApp.tsx:25, src/app/w/[ws]/[widget]/WidgetApp.tsx:28 | PREVIEW-ONLY sample operator name (a person's name). Localize or leave as is.
  "widget.chat.sampleOperatorName": "이지원",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:24, src/app/w/[ws]/[widget]/WidgetApp.tsx:31 | PREVIEW-ONLY sample data: operator message body and last-message preview.
  "widget.chat.sampleOperatorReply": "자료 확인했습니다. 내일 오전까지 일정안을 정리해서 이 대화로 다시 보내 드릴게요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:571 | Inline alert under a failed message, followed by the resend button. Label, no period.
  "widget.chat.sendFailed": "보내지 못했어요",
  "widget.chat.typingSr": "{name} 님이 입력하고 있어요",
  "widget.chat.newMessages": "새 메시지 {n}개",
  "widget.attach.clip": "파일 첨부",
  "widget.attach.pending": "보낼 첨부",
  "widget.attach.uploading": "올리는 중",
  "widget.attach.remove": "빼기",
  "widget.attach.tooLarge": "{name} 는 10MB가 넘어 넣지 못했어요",
  "widget.attach.tooMany": "한 번에 {n}개까지 보낼 수 있어요",
  "widget.attach.sendFailed": "보내지 못했어요",
  "widget.chat.today": "오늘",
  // src/components/AttachmentView.tsx | Alt text of a received image without a file name.
  "widget.chat.photo": "상담원이 보낸 사진",
  // src/components/AttachmentView.tsx | Alt text of the customer's own image without a file name.
  "widget.chat.photoMine": "고객이 보낸 사진",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:622 | Server error code_expired.
  "widget.error.codeExpired": "코드가 만료됐어요. 다시 받아 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:621 | Server error code_mismatch.
  "widget.error.codeMismatch": "코드가 맞지 않아요. 다시 입력해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:627 | Fallback for any unmapped error code (server_error, phone_verification_unavailable, unauthorized, etc.).
  "widget.error.generic": "문제가 생겼어요. 다시 시도해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:598, src/app/w/[ws]/[widget]/WidgetApp.tsx:624 | Server error invalid_identity (notify card and ERR map for verify/contact edit).
  "widget.error.invalidEmail": "이메일 형식을 확인해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:259 | Boot failure screen.
  "widget.error.loadFailed": "화면을 불러오지 못했어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:625 | Thrown by api() in preview mode.
  "widget.error.previewUnavailable": "미리보기에서는 쓸 수 없어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:260 | Button on the boot failure screen.
  "widget.error.reload": "다시 불러오기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:623 | Server error too_many_attempts.
  "widget.error.tooManyAttempts": "입력 횟수를 넘었어요. 코드를 다시 받아 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:620 | Server error too_many_codes (429, 5 codes per hour).
  "widget.error.tooManyCodes": "코드를 더 받을 수 없어요. 잠시 후 다시 받아 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:321
  "widget.home.allConversations": "내 문의 전체 {count}건",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:339 | Ghost button on the home contact card; opens the contact edit screen.
  "widget.home.changeContact": "변경",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:311, src/app/w/[ws]/[widget]/WidgetApp.tsx:479 | aria-label of the X button in the home header and in every sub-screen header (Bar component).
  "widget.home.closeWidget": "위젯 닫기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.dayFri": "금",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.dayMon": "월",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.daySat": "토",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.daySun": "일",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.dayThu": "목",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.dayTue": "화",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:47
  "widget.home.dayWed": "수",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:50 | Business-hours label when open all 7 days, e.g. 'Every day 09:00-18:00'.
  "widget.home.hoursEveryDay": "매일",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:50 | Business-hours label for Mon-Fri, e.g. 'Weekdays 09:00-18:00'.
  "widget.home.hoursWeekdays": "평일",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:360 | Bottom nav tab.
  "widget.home.navHome": "홈",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:359 | aria-label of the bottom tab nav.
  "widget.home.navLabel": "위젯 메뉴",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:362, src/app/w/[ws]/[widget]/WidgetApp.tsx:442 | Bottom nav tab label (362) and list screen title (442).
  "widget.home.navMyConversations": "내 문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:362 | Screen-reader-only suffix after the 'My conversations' tab label; keep the leading comma and space.
  "widget.home.navUnreadSr": ", 새 답변 {count}개",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:326 | Primary button on home.
  "widget.home.newConversation": "새 문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:335 | Badge next to an unverified contact on the home card.
  "widget.home.notVerified": "확인 전",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:317 | Home card heading; shows the latest open conversation.
  "widget.home.openConversationsTitle": "진행 중인 문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:345, src/app/w/[ws]/[widget]/WidgetApp.tsx:466 | Link on home (no conversations) and at the bottom of the list screen; opens the verify (recover) flow.
  "widget.home.poweredBy": "우리 서비스에도 추가하기",
  "widget.home.recoverLink": "다른 기기에서 남긴 문의 불러오기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:414 | Sender name in the home conversation row when the last message is from the customer.
  "widget.home.sentByMe": "내가 보낸 문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:250 | Outside business hours. Glossary: 운영 시간 아님 = Away. Followed by ' · {hours}'.
  "widget.home.statusAway": "운영 시간 외",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:250 | Business-hours status in the home header and the chat header subtitle. Followed by ' · {hours}'.
  "widget.home.statusOnline": "운영 중",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:417 | aria-label of the unread dot on the home conversation row.
  "widget.home.unreadReplyAria": "읽지 않은 답변",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:335 | Badge next to the masked contact on the home card.
  "widget.home.verified": "확인됨",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:338 | Ghost button on the home contact card when the email is not verified; opens the verify screen.
  "widget.home.verify": "확인하기",
  // loader/w.js:28, loader/w.js:74, loader/w.js:64, public/w.js:1
  "widget.launcher.label": "문의하기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:430 | Status label: last message is from the customer.
  "widget.list.awaitingReply": "답변 대기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:427 | Status label on a closed conversation row.
  "widget.list.closed": "종료",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:462 | Empty state on the Closed tab.
  "widget.list.emptyClosed": "종료된 문의가 없어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:462 | Empty state on the Open tab.
  "widget.list.emptyOpen": "진행 중인 문의가 없어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:443 | Small button with a plus icon in the list header.
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:429 | Status label on an unread row when there is no operator name.
  "widget.list.newReply": "새 답변",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:429 | Status label on an unread row; {name} = operator display name (or theme name).
  "widget.list.newReplyFrom": "{name} 님의 새 답변",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:430 | Status label: last message is from an operator.
  "widget.list.replied": "답변 받음",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:25 | PREVIEW-ONLY sample data: last message preview of the closed sample conversation.
  "widget.list.sampleClosedPreview": "보내 주신 견적서 2안으로 진행하겠습니다.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:25 | PREVIEW-ONLY sample data: title of the closed sample conversation.
  "widget.list.sampleClosedTitle": "견적서 2안으로 진행 요청",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:24 | PREVIEW-ONLY sample data (theme editor preview, ?preview=1): first message used as the open sample conversation title.
  "widget.list.sampleTitle": "다음 달 조직 진단 일정 문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:448 | Tab label with count.
  "widget.list.tabClosed": "종료 {count}",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:447 | Tab label with count.
  "widget.list.tabOpen": "진행 중 {count}",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:446 | aria-label of the Open/Closed tablist.
  "widget.list.tabsLabel": "문의 상태",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:424 | Fallback row title when the conversation has no first customer message.
  "widget.list.untitled": "문의",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:60 | Relative date in conversation rows (home and list). Today shows a time, older dates use toLocaleDateString('ko-KR', {month:'numeric', day:'numeric'}).
  "widget.list.yesterday": "어제",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:605 | In-chat notify card description.
  "widget.install.title": "콰이어리",
  "widget.install.lead": "문의는 남기고 잊으세요. 답이 오면 quiry가 먼저 알려 드려요.",
  "widget.install.button": "콰이어리 앱 설치",
  "widget.install.continue": "브라우저에서 계속",
  "widget.install.stay": "여기서 계속",
  "widget.install.open": "quiry.me 열기",
  "widget.install.step1": "Safari 아래쪽 공유 버튼을 눌러 주세요",
  "widget.install.step2": "홈 화면에 추가를 골라 주세요",
  "widget.install.step3": "오른쪽 위 추가를 눌러 주세요",
  "widget.app.back": "서비스로 돌아가기",
  "widget.app.convsTitle": "문의",
  "widget.notify.appEnable": "앱 알림 켜기",
  "widget.notify.appOn": "앱 알림을 켰어요",
  "widget.notify.orEmail": "또는 이메일로",
  "widget.notify.body": "창을 닫아도 이메일로 알려 드려요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:330, src/app/w/[ws]/[widget]/WidgetApp.tsx:719 | Home card heading (330) and contact edit screen header title (719).
  "widget.notify.contactInfoTitle": "알림 받을 연락처",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:723 | {contact} = masked email/phone in <b class=num>. Korean particle 으로 is hardcoded after the placeholder.
  "widget.notify.currentContact": "지금은 {contact}으로 알림을 받고 있어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:608, src/app/w/[ws]/[widget]/WidgetApp.tsx:668, src/app/w/[ws]/[widget]/WidgetApp.tsx:726 | Screen-reader label of email inputs (notify card, verify email step, contact edit).
  "widget.notify.emailLabel": "이메일",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:722 | Contact edit screen heading (no period in source).
  "widget.notify.newEmailTitle": "새 이메일을 입력해 주세요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:598 | Error in the in-chat notify card.
  "widget.notify.saveFailed": "저장하지 못했어요. 다시 시도해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:614 | Notify card dismiss link.
  "widget.notify.skip": "다음에 할게요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:611 | Notify card submit button.
  "widget.notify.submit": "알림 받기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:604 | In-chat notify card heading, shown after the customer's first message when no contact info exists.
  "widget.notify.title": "답변이 오면 알려 드릴까요?",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:696 | Under the OTP boxes. The 5 is hardcoded and matches the server attempt limit (widget.ts:102).
  "widget.verify.attemptsHint": "5번까지 입력할 수 있어요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:679 | Code step heading (no period in source).
  "widget.verify.codeHeading": "6자리 코드를 입력해 주세요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:683, src/lib/widget.ts:90 | Screen-reader legend of the OTP boxes (683) and title of the verification email (widget.ts:90).
  "widget.verify.codeLabel": "확인 코드",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:680 | Code step description after 'Resend code'; {email} wrapped in <b>.
  "widget.verify.codeResent": "{email}으로 코드를 다시 보냈어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:680 | Code step description; {email} wrapped in <b>. Source builds this and codeResent from one template with an optional '다시 '.
  "widget.verify.codeSent": "{email}으로 코드를 보냈어요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:701 | Code step submit button.
  "widget.verify.confirmCode": "코드 확인",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:687 | aria-label of each OTP box; {n} = 1..6.
  "widget.verify.digitAria": "{n}번째 숫자",
  // src/lib/widget.ts:91 | aria-label of the digit table in the HTML email.
  "widget.verify.emailCodeAria": "확인 코드 {code}",
  // src/lib/widget.ts:88 | First line of the plain-text verification email.
  "widget.verify.emailCodeLine": "확인 코드: {code}",
  // src/lib/widget.ts:88, src/lib/widget.ts:92 | Plain-text body line 3 (88) and HTML footNote (92).
  "widget.verify.emailFootNote": "요청하지 않았다면 이 메일은 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:664 | Email step heading (no period in source).
  "widget.verify.emailHeading": "문의할 때 남긴 이메일을 입력해 주세요",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:665 | Email step description.
  "widget.verify.emailHelp": "이 이메일로 확인 코드를 보내 드려요.",
  // src/lib/widget.ts:88, src/lib/widget.ts:91 | Plain-text body line 2 (88) and HTML body paragraph (91).
  "widget.verify.emailInstruction": "문의 창에 입력해 주세요. 10분 동안 쓸 수 있어요.",
  // src/lib/widget.ts:90 | Email preheader (inbox preview text).
  "widget.verify.emailPreheader": "10분 안에 입력해 주세요.",
  // src/lib/widget.ts:92
  "widget.verify.emailSentBy": "{brand}로 보냄",
  // src/lib/widget.ts:87 | Verification email subject. {brand} = workspace name, {code} = 6 digits. Email, not shown inside the widget.
  "widget.verify.emailSubject": "{brand} 확인 코드 {code}",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:674 | Email step submit button.
  "widget.verify.getCode": "확인 코드 받기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:660 | Header title on the email step of the verify/recover flow.
  "widget.verify.recoverTitle": "지난 문의 불러오기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:702 | Link at the end of the spam hint.
  "widget.verify.reenterEmail": "이메일 다시 입력",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:697 | Link under the OTP boxes.
  "widget.verify.resendCode": "코드 다시 받기",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:702 | Footer text on the code step, followed by the re-enter email link.
  "widget.verify.spamHint": "메일이 안 보이면 스팸함을 확인해 주세요.",
  // src/app/w/[ws]/[widget]/WidgetApp.tsx:660 | Header title on the code step.
  "widget.verify.verifyEmailTitle": "이메일 확인",
  // ---- console ----
  // src/app/console/[ws]/inbox/page.tsx:113, src/components/console/ConversationView.tsx:115, src/components/console/ContactPanel.tsx:62, src/app/console/[ws]/contacts/page.tsx:121 | src/app/console/[ws]/inbox/page.tsx:113 is the fallback shown when the assigned member can't be found
  "console.common.assignee": "담당자",
  // src/app/console/[ws]/contacts/page.tsx:23, src/app/console/[ws]/contacts/page.tsx:201, src/app/console/[ws]/contacts/[id]/page.tsx:99 | Product name of the source helpdesk (Channel Talk / Channel.io); customers imported from it
  "console.common.channelTalk": "채널톡",
  // src/components/console/ContactPanel.tsx:47, src/app/console/[ws]/contacts/page.tsx:128
  "console.common.contactInfo": "연락처",
  // src/components/console/ContactPanel.tsx:79 | Contact panel section heading on the customer detail page
  "console.common.conversationCount": "문의 {count}건",
  // src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120, src/app/console/[ws]/contacts/[id]/page.tsx:16, src/components/console/Skeleton.tsx:160, src/app/console/[ws]/contacts/[id]/page.tsx:158, src/app/console/[ws]/contacts/[id]/page.tsx:166 | Table column, customer-detail tab, KPI label, section heading. Same Korean as console.conversation.label (singular aria-label) but different English
  "console.common.conversations": "문의",
  // src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120, src/components/console/ConversationView.tsx:81 | Customers table column header; also the name shown in a conversation that has no contact. Plural nav/heading use console.contacts.title
  "console.common.customer": "고객",
  "console.att.prev": "이전 이미지",
  "console.att.next": "다음 이미지",
  "console.att.download": "원본 받기",
  "console.att.close": "닫기",
  "console.att.open": "{name} 크게 보기",
  // src/components/console/ContactPanel.tsx:29, src/app/console/[ws]/contacts/[id]/page.tsx:95, src/app/console/[ws]/contacts/[id]/page.tsx:103, src/components/console/Skeleton.tsx:76, src/components/console/Skeleton.tsx:149 | aria-label of the customer panel/aside and heading on detail page
  "console.common.customerDetails": "고객 정보",
  // src/app/console/[ws]/contacts/[id]/page.tsx:133, src/components/console/Skeleton.tsx:159 | aria-label of the right-hand pane on customer detail
  "console.common.customerHistory": "고객 기록",
  // src/app/console/[ws]/contacts/loading.tsx:7, src/app/console/[ws]/contacts/page.tsx:46, src/app/console/[ws]/contacts/page.tsx:145 | aria-label of the results section. The back button with the same Korean uses console.contactDetail.back
  "console.common.customerList": "고객 목록",
  // src/components/console/ContactEditor.tsx:18, src/components/console/ContactEditor.tsx:29, src/components/console/ContactEditor.tsx:30, src/app/console/[ws]/contacts/[id]/page.tsx:119 | Heading, sr-only label and placeholder
  "console.common.customerNote": "고객 메모",
  // src/components/console/fmt.ts:34 | deviceLabel() OS fallback; result is '{os} · {browser}' where OS/browser names (iOS, Chrome...) stay as is
  "console.common.device.generic": "기기",
  // src/components/console/fmt.ts:33 | deviceLabel() with no user agent
  "console.common.device.unknown": "알 수 없는 기기",
  // src/components/console/ContactPanel.tsx:49, src/app/console/[ws]/contacts/[id]/page.tsx:106, src/app/login/LoginForm.tsx:31 | Field label (LoginForm: sr-only label of the email input)
  "console.common.email": "이메일",
  // src/components/console/api.ts:7
  "console.common.error.badRequest": "입력한 내용을 확인해 주세요.",
  // src/components/console/api.ts:16 | Any API error code starting with 'forbidden:'. Unknown codes fall through raw (English code string)
  "console.common.error.forbidden": "권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.",
  // src/components/console/api.ts:6
  "console.common.error.notFound": "문의나 고객을 찾을 수 없어요.",
  // src/components/console/api.ts:8
  "console.common.error.serverError": "처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
  // src/components/console/api.ts:5 | consoleApi error shown in conversation compose, contact editor, merge button
  "console.common.error.unauthorized": "로그인이 만료됐어요. 다시 로그인해 주세요.",
  // src/app/console/[ws]/contacts/page.tsx:135, src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120
  "console.common.firstVisit": "처음 방문",
  // src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120, src/app/console/[ws]/contacts/[id]/page.tsx:160
  "console.common.lastConversation": "최근 문의",
  // src/components/console/ContactPanel.tsx:52, src/app/console/[ws]/contacts/page.tsx:125, src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120, src/app/console/[ws]/contacts/[id]/page.tsx:109
  "console.common.lastSeen": "최근 접속",
  // src/components/console/ConversationView.tsx:44, src/app/console/[ws]/contacts/page.tsx:59, src/app/console/[ws]/contacts/[id]/page.tsx:35, src/lib/crm-data.ts:220, src/lib/crm-data.ts:227 | Fallback name when a member record is missing
  "console.common.memberFallback": "탈퇴한 멤버",
  // src/components/console/ContactPanel.tsx:50, src/app/console/[ws]/contacts/[id]/page.tsx:107
  "console.common.mobile": "휴대폰",
  // src/components/console/ContactEditor.tsx:27, src/components/console/ContactEditor.tsx:28, src/app/console/[ws]/contacts/[id]/page.tsx:105 | ContactEditor: sr-only label and placeholder
  "console.common.name": "이름",
  // src/components/console/ContactPanel.tsx:83, src/lib/crm-data.ts:194 | Fallback title/preview of a conversation with no text
  "console.common.noContent": "내용 없음",
  // src/app/console/[ws]/inbox/page.tsx:110, src/app/console/[ws]/contacts/[id]/page.tsx:51
  "console.common.noConversations": "문의가 없어요",
  // src/components/console/AdapterSwitch.tsx:18 | AdapterSwitch error, rendered on settings > notifications
  "console.common.saveFailed": "저장하지 못했어요. 다시 시도해 주세요.",
  // src/app/console/[ws]/contacts/page.tsx:113, src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120, src/app/console/[ws]/contacts/[id]/page.tsx:110 | Facet title, table column, detail row (all can list several sites)
  "console.common.sites": "사이트",
  // src/app/console/[ws]/contacts/page.tsx:132, src/app/console/[ws]/contacts/page.tsx:184, src/components/console/Skeleton.tsx:120 | Where the customer came from: widget or Channel Talk import
  "console.common.source": "유입",
  // src/app/console/[ws]/inbox/page.tsx:19, src/components/console/ContactPanel.tsx:14, src/app/console/[ws]/contacts/page.tsx:19, src/app/console/[ws]/contacts/[id]/page.tsx:15, src/components/console/ConversationView.tsx:113, src/components/console/Skeleton.tsx:99 | Status label/chip. The header button with the same Korean is an action: see console.conversation.close
  "console.common.status.closed": "종료",
  // src/app/console/[ws]/inbox/page.tsx:19, src/components/console/ContactPanel.tsx:14, src/app/console/[ws]/contacts/page.tsx:19, src/app/console/[ws]/contacts/[id]/page.tsx:15, src/components/console/Skeleton.tsx:99 | Conversation status label (tabs, status maps, facet option)
  "console.common.status.open": "진행 중",
  // src/app/console/[ws]/inbox/page.tsx:19, src/components/console/ContactPanel.tsx:14, src/app/console/[ws]/contacts/page.tsx:19, src/app/console/[ws]/contacts/[id]/page.tsx:15, src/components/console/Skeleton.tsx:99 | Status label. The header button with the same Korean is an action: see console.conversation.snooze
  "console.common.status.snoozed": "보류",
  // src/components/console/AdapterSwitch.tsx:22 | AdapterSwitch, rendered on settings > notifications
  "console.common.switchOff": "꺼짐",
  // src/components/console/AdapterSwitch.tsx:22 | AdapterSwitch, rendered on settings > notifications
  "console.common.switchOn": "켜짐",
  // src/app/console/[ws]/inbox/loading.tsx:4, src/app/console/[ws]/inbox/page.tsx:18, src/app/console/[ws]/inbox/page.tsx:113, src/components/console/ConversationView.tsx:118, src/app/console/[ws]/contacts/[id]/page.tsx:61
  "console.common.unassigned": "담당자 없음",
  // src/lib/console-data.ts:40
  "console.common.unnamedCustomer": "이름 없는 고객",
  // src/components/console/ContactPanel.tsx:51, src/app/console/[ws]/contacts/[id]/page.tsx:108 | external_id: the customer's user ID on the client's own site. Not 'member' (멤버 = workspace member)
  "console.common.userId": "회원 ID",
  // src/components/console/ContactPanel.tsx:25, src/app/console/[ws]/contacts/[id]/page.tsx:46, src/app/console/[ws]/contacts/page.tsx:22 | aria-label of the check mark next to a verified identity; contact-info facet option
  "console.common.verified": "확인됨",
  // src/app/console/[ws]/contacts/[id]/page.tsx | Tooltip on the green check next to a verified email; {date} is the verified date (M. D)
  "console.contactDetail.verifiedTip": "확인 코드로 확인한 이메일 · {date}",
  "console.contactDetail.verifiedTipNoDate": "확인 코드로 확인한 이메일",
  // src/components/console/ContactPanel.tsx:74, src/app/console/[ws]/contacts/[id]/page.tsx:87, src/app/console/[ws]/contacts/[id]/page.tsx:128 | Live chip: customer has the widget open right now
  "console.common.viewing": "보는 중",
  // src/app/console/[ws]/contacts/page.tsx:19, src/lib/crm-data.ts:91 | Status facet option and quick view: open conversation whose last message is from the customer
  "console.common.waitingForReply": "답변 대기",
  // src/components/console/ContactPanel.tsx:59, src/app/console/[ws]/contacts/page.tsx:23, src/app/console/[ws]/contacts/page.tsx:201, src/app/console/[ws]/contacts/[id]/page.tsx:99 | Contact panel row label, source facet option, source table cell, source chip
  "console.common.widget": "위젯",
  "console.common.site": "사이트",
  "console.compose.attach": "파일 첨부",
  "console.compose.attachRemove": "{name} 빼기",
  "console.compose.attachUploading": "올리는 중",
  "console.compose.attachTooBig": "파일은 {size}MB까지 보낼 수 있어요.",
  "console.compose.attachTooMany": "한 번에 {count}개까지 보낼 수 있어요.",
  "console.compose.attachBadType": "보낼 수 없는 형식이에요.",
  "console.compose.attachFailed": "올리지 못했어요. 다시 시도해 주세요.",
  // src/components/console/ConversationView.tsx:184, src/components/console/Skeleton.tsx:61 | {enter}/{shift} are <kbd>Enter</kbd>/<kbd>Shift</kbd> elements; currently separate JSX text nodes
  "console.compose.hint": "{enter} 보내기 · {shift}+{enter} 줄바꿈",
  "console.compose.coTyping": "{name} 님이 이 대화에 답장을 쓰고 있어요",
  "console.chat.typingSr": "{name} 님이 입력하고 있어요",
  "console.chat.typingPreview": "입력 중...",
  "console.chat.newMessages": "새 메시지 {n}개",
  "console.chat.sendFailed": "보내지 못했어요",
  "console.chat.resend": "다시 보내기",
  // src/components/console/ConversationView.tsx:184, src/components/console/Skeleton.tsx:61 | Appended after ' · ' when both reply and note are allowed; {tab} is <kbd>Tab</kbd>
  "console.compose.hintSwitch": "{tab} 답장/메모 바꾸기",
  // src/components/console/ConversationView.tsx:142, src/components/console/ConversationView.tsx:169, src/components/console/ConversationView.tsx:171, src/components/console/Skeleton.tsx:57 | Compose tab, sr-only textarea label, aria-label of a note in the thread
  "console.compose.internalNote": "내부 메모",
  // src/components/console/ConversationView.tsx:188
  "console.compose.noPermission": "답장 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.",
  // src/components/console/ConversationView.tsx:173
  "console.compose.notePlaceholder": "팀에게만 보이는 메모",
  // src/components/console/ConversationView.tsx:171, src/components/console/Skeleton.tsx:59 | sr-only textarea label; skeleton placeholder and aria-label
  "console.compose.reply": "답장",
  // src/components/console/ConversationView.tsx:173
  "console.compose.replyPlaceholder": "{name} 님에게 답장",
  // src/components/console/ConversationView.tsx:168, src/components/console/Skeleton.tsx:56
  "console.compose.replyTab": "고객에게 답장",
  "console.compose.closedNoteReply": "종료된 문의예요. 답장을 보내면 다시 열려요.",
  "console.compose.closedNoteNote": "종료된 문의예요. 메모는 종료된 채로 남겨요.",
  // src/components/console/ConversationView.tsx:185
  "console.compose.saveNote": "메모 저장",
  // src/components/console/ConversationView.tsx:167, src/components/console/Skeleton.tsx:55 | aria-label of the reply/note tablist
  "console.compose.targetLabel": "작성 대상",
  // src/lib/crm-data.ts:227 | When the payload has no assignee id
  "console.contactDetail.activity.assigned": "담당자 지정",
  // src/lib/crm-data.ts:227
  "console.contactDetail.activity.assignedTo": "담당자 지정: {name}",
  // src/lib/crm-data.ts:223
  "console.contactDetail.activity.closed": "문의 종료",
  // src/lib/crm-data.ts:226 | Built in code as `${who}이(가) ${STATUS_EV}`; split into one string per event
  "console.contactDetail.activity.closedBy": "{name}이(가) 문의 종료",
  // src/lib/crm-data.ts:230
  "console.contactDetail.activity.edited": "고객 정보 수정",
  // src/lib/crm-data.ts:230
  "console.contactDetail.activity.editedBy": "{name}이(가) 고객 정보 수정",
  // src/lib/crm-data.ts:228 | Composed in code from the kind word (이메일/휴대폰) + 확인/남김; split per kind
  "console.contactDetail.activity.emailLeft": "이메일 남김",
  // src/lib/crm-data.ts:222
  "console.contactDetail.activity.emailNotice": "답변 이메일 알림 보냄",
  // src/lib/crm-data.ts:228 | Composed in code from the kind word (이메일/휴대폰) + 확인/남김; split per kind
  "console.contactDetail.activity.emailVerified": "이메일 확인",
  // src/lib/crm-data.ts:220
  "console.contactDetail.activity.firstReply": "{name} 첫 답장",
  // src/lib/crm-data.ts:229
  "console.contactDetail.activity.merged": "다른 고객과 합침",
  // src/lib/crm-data.ts:228 | Composed in code from the kind word (이메일/휴대폰) + 확인/남김; split per kind
  "console.contactDetail.activity.mobileLeft": "휴대폰 남김",
  // src/lib/crm-data.ts:228 | Composed in code from the kind word (이메일/휴대폰) + 확인/남김; split per kind
  "console.contactDetail.activity.mobileVerified": "휴대폰 확인",
  // src/lib/crm-data.ts:223
  "console.contactDetail.activity.reopened": "문의 다시 열림",
  // src/lib/crm-data.ts:226
  "console.contactDetail.activity.reopenedBy": "{name}이(가) 문의 재개",
  // src/lib/crm-data.ts:222
  "console.contactDetail.activity.smsNotice": "답변 문자 알림 보냄",
  // src/lib/crm-data.ts:223
  "console.contactDetail.activity.snoozed": "문의 보류",
  // src/lib/crm-data.ts:226
  "console.contactDetail.activity.snoozedBy": "{name}이(가) 문의 보류",
  // src/lib/crm-data.ts:216
  "console.contactDetail.activity.started": "문의 시작",
  // src/lib/crm-data.ts:216 | {site} = widget name
  "console.contactDetail.activity.startedOn": "{site}에서 문의 시작",
  // src/app/console/[ws]/contacts/[id]/page.tsx:89
  "console.contactDetail.addNote": "메모 쓰기",
  // src/app/console/[ws]/contacts/[id]/page.tsx:170
  "console.contactDetail.allActivity": "활동 전체",
  // src/app/console/[ws]/contacts/[id]/page.tsx:84, src/components/console/Skeleton.tsx:145 | aria-label of the back icon button
  "console.contactDetail.back": "고객 목록",
  // src/app/console/[ws]/contacts/[id]/page.tsx:126 | {count} is empty when there are no devices
  "console.contactDetail.devicesCount": "기기 {count}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:149 | {value} is the identity value (user content). Code builds it as `같은 {kind} {value}`; split per kind
  "console.contactDetail.dupSameEmail": "같은 이메일 {value}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:149 | Composed in code from 같은 + kind + value; split per kind
  "console.contactDetail.dupSameMobile": "같은 휴대폰 {value}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:145
  "console.contactDetail.dupTitle": "같은 고객 후보 {count}명",
  // src/app/console/[ws]/contacts/[id]/page.tsx:111
  "console.contactDetail.firstPage": "첫 방문 페이지",
  // src/app/console/[ws]/contacts/[id]/page.tsx:159
  "console.contactDetail.kpi.avgFirstReply": "평균 첫 응답",
  // src/app/console/[ws]/contacts/[id]/page.tsx:158 | KPI value under 'Conversations'
  "console.contactDetail.kpi.count": "{count}건",
  // src/app/console/[ws]/contacts/[id]/page.tsx:161
  "console.contactDetail.kpi.lastNotice": "마지막 {date}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:159
  "console.contactDetail.kpi.noReplies": "답한 문의 없음",
  // src/app/console/[ws]/contacts/[id]/page.tsx:161
  "console.contactDetail.kpi.noticeCount": "{count}회",
  // src/app/console/[ws]/contacts/[id]/page.tsx:161 | Count actually includes SMS notifications too (crm-data sent list); consider 'Notifications'
  "console.contactDetail.kpi.notices": "알림",
  // src/app/console/[ws]/contacts/[id]/page.tsx:158
  "console.contactDetail.kpi.openClosed": "진행 중 {open} · 종료 {closed}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:159
  "console.contactDetail.kpi.replied": "답한 문의 {count}건",
  // src/components/console/MergeButton.tsx:21
  "console.contactDetail.merge": "이 고객으로 합치기",
  // src/components/console/MergeButton.tsx:21
  "console.contactDetail.mergeConfirm": "한 번 더 눌러 합치기",
  // src/app/console/[ws]/contacts/[id]/page.tsx:153
  "console.contactDetail.mergeWarning": "합치면 되돌릴 수 없어요.",
  // src/components/console/MergeButton.tsx:21
  "console.contactDetail.merging": "합치는 중",
  // src/app/console/[ws]/contacts/[id]/page.tsx:62
  "console.contactDetail.messageCount": "메시지 {count}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:69
  "console.contactDetail.noActivity": "활동이 없어요",
  // src/app/console/[ws]/contacts/[id]/page.tsx:34
  "console.contactDetail.notFound": "고객을 찾을 수 없어요.",
  // src/app/console/[ws]/contacts/[id]/page.tsx:90
  "console.contactDetail.openActive": "진행 중 문의 열기",
  // src/app/console/[ws]/contacts/[id]/page.tsx:113
  "console.contactDetail.piiHidden": "연락처 일부를 가렸어요.",
  // src/app/console/[ws]/contacts/[id]/page.tsx:58 | Conversation card preview when the last message is from an operator (inbox uses 'You: ')
  "console.contactDetail.previewMember": "멤버: {preview}",
  // src/app/console/[ws]/contacts/[id]/page.tsx:98
  "console.contactDetail.profileSummary": "처음 방문 {date} · 문의 {count}건",
  // src/app/console/[ws]/contacts/[id]/page.tsx:170
  "console.contactDetail.recentActivity": "최근 활동",
  // src/app/console/[ws]/contacts/[id]/page.tsx:99 | Chip shown when the customer has an external_id (logged-in user of the client site)
  "console.contactDetail.registeredUser": "회원",
  // src/app/console/[ws]/contacts/[id]/page.tsx:16, src/components/console/Skeleton.tsx:160
  "console.contactDetail.tab.activity": "활동",
  // src/app/console/[ws]/contacts/[id]/page.tsx:16, src/components/console/Skeleton.tsx:160
  "console.contactDetail.tab.overview": "개요",
  // src/app/console/[ws]/contacts/[id]/page.tsx:166
  "console.contactDetail.viewAllConversations": "전체 {count}건",
  // src/app/console/[ws]/contacts/[id]/page.tsx:134, src/components/console/Skeleton.tsx:160 | aria-label of the tab nav
  "console.contactDetail.views": "보기",
  // src/components/console/ContactPanel.tsx:68 | Section heading (device OS fallback is console.common.device.generic)
  "console.contactPanel.devices": "기기",
  // src/components/console/ContactEditor.tsx:25
  "console.contactPanel.nameAndNote": "이름과 고객 메모",
  // src/components/console/ContactPanel.tsx:54
  "console.contactPanel.noPiiPermission": "개인정보 열람 권한이 없어요.",
  // src/components/console/ContactPanel.tsx:79
  "console.contactPanel.otherConversations": "다른 문의 {count}건",
  "console.contactPanel.files": "이 문의의 파일 {count}개",
  // src/components/console/ContactEditor.tsx:34
  "console.contactPanel.saved": "저장했어요",
  // src/components/console/ContactPanel.tsx:60 | Page URL where the conversation started
  "console.contactPanel.startPage": "시작 페이지",
  // src/components/console/ContactPanel.tsx:61 | Row label; value is the start date/time
  "console.contactPanel.started": "시작",
  // src/components/console/ContactPanel.tsx:35
  "console.contactPanel.summary": "문의 {count}건 · 처음 {date}",
  // src/components/console/ContactPanel.tsx:57
  "console.contactPanel.thisConversation": "이 문의",
  // src/app/console/[ws]/contacts/page.tsx:173 | aria-label
  "console.contacts.appliedFilters": "적용한 필터",
  // src/app/console/[ws]/contacts/page.tsx:80
  "console.contacts.chip.assignee": "담당자: {name}",
  // src/app/console/[ws]/contacts/page.tsx:84
  "console.contacts.chip.firstVisit": "처음 방문 {period}",
  // src/app/console/[ws]/contacts/page.tsx:81 | {period} from console.contacts.period.*
  "console.contacts.chip.lastSeen": "최근 접속 {period}",
  // src/app/console/[ws]/contacts/page.tsx:77 | Applied-filter chip; {query} is user input
  "console.contacts.chip.search": "검색: {query}",
  // src/app/console/[ws]/contacts/page.tsx:78
  "console.contacts.chip.site": "사이트: {name}",
  // src/app/console/[ws]/contacts/page.tsx:83
  "console.contacts.chip.source": "유입: {source}",
  // src/app/console/[ws]/contacts/page.tsx:176
  "console.contacts.clearAll": "모두 지우기",
  // src/app/console/[ws]/contacts/page.tsx:197
  "console.contacts.allClosed": "모두 종료",
  "console.contacts.convCount": "{count}건",
  // src/app/console/[ws]/contacts/page.tsx:22 | Facet option and chip
  "console.contacts.contactFacet.hasEmail": "이메일 있음",
  // src/app/console/[ws]/contacts/page.tsx:22
  "console.contacts.contactFacet.hasMobile": "휴대폰 있음",
  // src/app/console/[ws]/contacts/page.tsx:167 | aria-label; {name} is the saved search name (user content)
  "console.contacts.deleteSavedSearch": "{name} 삭제",
  // src/app/console/[ws]/contacts/page.tsx:181
  "console.contacts.empty": "아직 고객이 없어요",
  // src/app/console/[ws]/contacts/page.tsx:116
  "console.contacts.facet.status": "문의 상태",
  // src/app/console/[ws]/contacts/page.tsx:174
  "console.contacts.filters": "필터",
  // src/app/console/[ws]/contacts/page.tsx:148
  "console.contacts.matchedCount": "{matched}명 / 전체 {total}명",
  // src/app/console/[ws]/contacts/page.tsx:181
  "console.contacts.noMatch": "조건에 맞는 고객이 없어요",
  // src/app/console/[ws]/contacts/page.tsx:32, src/app/console/[ws]/contacts/[id]/page.tsx:28
  "console.contacts.noPermission": "고객을 볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.",
  // src/app/console/[ws]/contacts/page.tsx:197
  "console.contacts.openCount": "진행 중 {count}",
  // src/app/console/[ws]/contacts/page.tsx:20, src/app/console/[ws]/contacts/page.tsx:21
  "console.contacts.period.30d": "30일 이내",
  // src/app/console/[ws]/contacts/page.tsx:20, src/app/console/[ws]/contacts/page.tsx:21 | Facet option; also inserted into the Last seen / First visit chips
  "console.contacts.period.7d": "7일 이내",
  // src/app/console/[ws]/contacts/page.tsx:21
  "console.contacts.period.90d": "90일 이내",
  // src/app/console/[ws]/contacts/page.tsx:20 | Last seen facet option; also inserted into chip console.contacts.chip.lastSeen
  "console.contacts.period.today": "오늘",
  // src/app/console/[ws]/contacts/page.tsx:156 | aria-label
  "console.contacts.quickViews": "빠른 보기",
  // src/app/console/[ws]/contacts/page.tsx:175 | aria-label of the x icon in a filter chip
  "console.contacts.removeFilter": "빼기",
  // src/app/console/[ws]/contacts/page.tsx:140
  "console.contacts.reset": "초기화",
  "app.signin.appName": "콰이어리(quiry)",
  "app.signin.headA": "여기저기 남긴 문의,",
  "app.signin.headB": "답은 한곳에서",
  "app.signin.email": "이메일",
  "app.signin.emailPh": "name@company.com",
  "app.signin.send": "확인 코드 받기",
  "app.signin.terms": "이용약관",
  "app.signin.privacy": "개인정보 처리방침",
  "app.signin.back": "뒤로",
  "app.signin.verifyA": "메일로 받은",
  "app.signin.verifyB": "6자리 코드를 입력해 주세요",
  "app.signin.sentTo": "{email}으로 코드를 보냈어요.",
  "app.signin.codeLabel": "확인 코드",
  "app.signin.digit": "{n}번째 숫자",
  "app.signin.valid": "10분 안에 입력해 주세요",
  "app.signin.resend": "코드 다시 받기",
  "app.signin.resent": "코드를 다시 보냈어요.",
  "app.signin.login": "로그인",
  "app.signin.spam": "메일이 안 보이면 스팸함을 확인해 주세요.",
  "app.signin.retype": "이메일 다시 입력",
  "app.signin.deco1Who": "프루퍼",
  "app.signin.deco1": "일정안 보내 드렸어요.",
  "app.signin.deco2Who": "pofol",
  "app.signin.deco2": "수정 버전 올렸어요.",
  "app.signin.deco3Who": "에이치알어벤져스",
  "app.signin.deco3": "화요일 3시로 확정했어요.",
  "app.signin.err.invalid_email": "이메일 주소를 확인해 주세요.",
  "app.signin.err.too_many_codes": "코드를 너무 자주 요청했어요. 잠시 뒤에 다시 시도해 주세요.",
  "app.signin.err.code_expired": "코드가 만료됐어요. 코드를 다시 받아 주세요.",
  "app.signin.err.code_mismatch": "코드가 맞지 않아요. 다시 확인해 주세요.",
  "app.signin.err.too_many_attempts": "시도 횟수를 넘었어요. 코드를 다시 받아 주세요.",
  "app.signin.err.generic": "잠시 뒤에 다시 시도해 주세요.",
  "console.contacts.filterBtn": "필터 {n}",
  "console.contacts.viewResults": "{count}명 보기",
  "console.contacts.seenShort": "접속",
  "console.contacts.moreSites": "{n}개 더 보기",
  "console.contacts.filtersLabel": "검색과 필터",
  // src/app/console/[ws]/contacts/page.tsx:141
  "console.contacts.saveSearch": "검색 저장",
  // src/app/console/[ws]/contacts/page.tsx:141
  "console.contacts.savedSearchAllName": "전체 고객",
  // src/app/console/[ws]/contacts/actions.ts:15 | Server action fallback name when the given name is empty. Stored in DB
  "console.contacts.savedSearchDefaultName": "저장한 검색",
  // src/app/console/[ws]/contacts/page.tsx:162, src/app/console/[ws]/contacts/page.tsx:163 | aria-label and visible label of the saved-search row. Same Korean as savedSearchDefaultName (singular)
  "console.contacts.savedSearches": "저장한 검색",
  // src/app/console/[ws]/contacts/page.tsx:108 | sr-only
  "console.contacts.searchLabel": "고객 검색",
  // src/app/console/[ws]/contacts/page.tsx:109
  "console.contacts.searchPlaceholder": "이름, 문의 내용",
  // src/app/console/[ws]/contacts/page.tsx:109 | When the user can read personal info
  "console.contacts.searchPlaceholderPii": "이름, 이메일, 휴대폰, 문의 내용",
  // src/app/console/[ws]/contacts/page.tsx:95 | Facet section summary
  "console.contacts.selectedCount": "{count}개 선택",
  // src/app/console/[ws]/contacts/page.tsx:197
  "console.contacts.snoozedCount": "보류 {count}",
  // src/app/console/[ws]/contacts/page.tsx:151, src/app/console/[ws]/contacts/page.tsx:153 | sr-only select label and noscript button
  "console.contacts.sort": "정렬",
  // src/app/console/[ws]/contacts/page.tsx:24
  "console.contacts.sort.conv": "최근 문의순",
  // src/app/console/[ws]/contacts/page.tsx:24
  "console.contacts.sort.first": "처음 방문순",
  // src/app/console/[ws]/contacts/page.tsx:24
  "console.contacts.sort.name": "이름순",
  // src/app/console/[ws]/contacts/page.tsx:24 | Sort select option
  "console.contacts.sort.seen": "최근 접속순",
  // src/app/console/[ws]/contacts/page.tsx:19 | Conversation status facet option and chip
  "console.contacts.status.none": "문의 없음",
  // src/app/console/[ws]/layout.tsx:33, src/app/console/[ws]/contacts/loading.tsx:7, src/app/console/[ws]/contacts/page.tsx:46, src/app/console/[ws]/contacts/page.tsx:147, src/app/console/[ws]/contacts/[id]/page.tsx:85, src/components/console/Skeleton.tsx:146 | Rail item, page heading, breadcrumb. Same Korean used as singular in console.common.customer
  "console.contacts.title": "고객",
  // src/app/console/[ws]/contacts/page.tsx:148
  "console.contacts.totalCount": "{count}명",
  // src/app/console/[ws]/contacts/page.tsx:208
  "console.contacts.truncated": "{count}명까지 보여요. 조건을 더 좁혀 주세요.",
  // src/app/console/[ws]/contacts/page.tsx:78 | Site chip fallback when the site id no longer exists
  "console.contacts.unknown": "알 수 없음",
  // src/lib/crm-data.ts:91
  "console.contacts.view.dup": "같은 고객 후보",
  // src/lib/crm-data.ts:91 | Actually first seen within the last 7 days
  "console.contacts.view.new": "이번 주 새 고객",
  // src/lib/crm-data.ts:91 | Quick view (VIEWS); 'all' and 'waiting' reuse common.all / console.common.waitingForReply
  "console.contacts.view.open": "진행 중 문의",
  // src/lib/crm-data.ts:91
  "console.contacts.view.verified": "연락처 확인됨",
  // src/app/console/[ws]/contacts/page.tsx:198 | {duration} from console.time.*
  "console.contacts.waitingFor": "답변 대기 {duration}",
  // src/components/console/ConversationView.tsx:119 | Assignee select option; the selected one is what the header shows
  "console.conversation.assigneeOption": "담당 {name}",
  // src/components/console/ConversationView.tsx:119 | Same option for the current user
  "console.conversation.assigneeOptionMe": "담당 {name} (나)",
  "console.conversation.assigneeChange": "담당자 {name}, 바꾸기",
  // src/components/console/ConversationView.tsx:130 | Action button (status label is console.common.status.closed)
  "console.conversation.close": "종료",
  // src/components/console/ConversationView.tsx:111
  "console.conversation.back": "목록으로",
  "console.conversation.emailVerified": "이메일 확인됨",
  // src/components/console/ConversationView.tsx:108, src/components/console/Skeleton.tsx:43 | aria-label of the conversation column
  "console.conversation.label": "문의",
  // src/components/console/ConversationView.tsx:140 | Label of a system message holding imported (Channel Talk) history; the body next to it is user content
  "console.conversation.migrationRecord": "이관 기록",
  // src/components/console/ConversationView.tsx:111
  "console.conversation.mobileVerified": "휴대폰 확인됨",
  // src/components/console/ConversationView.tsx:136 | Shown when has_full_history is false (e.g. imported conversation without full history)
  "console.conversation.noEarlierMessages": "이전 메시지 없음",
  // src/components/console/ConversationView.tsx:143 | Followed by the time
  "console.conversation.noteHeader": "내부 메모 · {name}",
  // src/components/console/ConversationView.tsx:23, src/components/console/ConversationView.tsx:139 | Lowercase: inserted mid-sentence into noticeSent. Also the fallback for unknown kinds
  "console.conversation.noticeKind.email": "이메일",
  // src/components/console/ConversationView.tsx:23
  "console.conversation.noticeKind.sms": "문자",
  // src/components/console/ConversationView.tsx:23
  "console.conversation.noticeKind.webPush": "브라우저",
  // src/components/console/ConversationView.tsx:23
  "console.conversation.noticeKind.webhook": "웹훅",
  // src/components/console/ConversationView.tsx:139 | Thread marker, followed by ' · {time}'. {kind} from console.conversation.noticeKind.*
  "console.conversation.noticeSent": "고객에게 {kind} 알림 보냄",
  // src/components/console/ConversationView.tsx:129
  "console.conversation.reopen": "다시 열기",
  // src/components/console/ConversationView.tsx:122 | Action button opening the snooze menu
  "console.conversation.snooze": "보류",
  // src/components/console/ConversationView.tsx:22 | Snooze menu option
  "console.conversation.snooze1h": "1시간",
  // src/components/console/ConversationView.tsx:22
  "console.conversation.snooze3d": "3일",
  // src/components/console/ConversationView.tsx:22
  "console.conversation.snooze3h": "3시간",
  // src/components/console/ConversationView.tsx:22 | Computed in Asia/Seoul time
  "console.conversation.snoozeTomorrow": "내일 오전 9시",
  // src/components/console/ConversationView.tsx:112 | {date} = fmtFull
  "console.conversation.snoozedUntil": "보류 · {date}까지",
  // src/components/console/ConversationView.tsx:132 | {names} = other members' names joined with ', '; pick plural by the number of viewers (others.length) - code needs a {count}
  "console.conversation.viewers": "{names} 님이 보는 중",
  // src/app/console/[ws]/inbox/page.tsx:84
  "console.inbox.allWidgets": "전체 사이트",
  // src/app/console/[ws]/inbox/loading.tsx:4, src/app/console/[ws]/inbox/page.tsx:18
  "console.inbox.filter.mine": "내 담당",
  // src/app/console/[ws]/inbox/loading.tsx:4, src/app/console/[ws]/inbox/page.tsx:18
  "console.inbox.filter.unread": "안 읽음",
  // src/app/console/[ws]/inbox/page.tsx:72, src/components/console/Skeleton.tsx:93 | aria-label
  "console.inbox.filtersLabel": "문의 필터",
  // src/app/console/[ws]/inbox/page.tsx:94, src/components/console/Skeleton.tsx:97 | aria-label
  "console.inbox.install.title": "앱으로 설치하고 알림 받기",
  "console.inbox.install.body": "홈 화면에 추가하면 새 문의와 고객의 새 메시지를 휴대폰 알림으로 받을 수 있어요.",
  "console.inbox.install.how": "설치 방법 보기",
  "console.inbox.install.dismiss": "안내 닫기",
  "console.inbox.install.pushTitle": "새 문의를 알림으로 받을까요?",
  "console.inbox.install.pushBody": "이 기기에서 알림을 켜면 새 문의와 고객의 새 메시지를 바로 알려 드려요.",
  "console.inbox.install.pushOn": "알림 켜기",
  "console.inbox.install.later": "나중에",
  "console.inbox.install.dialogTitle": "홈 화면에 추가하기",
  "console.inbox.install.dialogLead": "설치한 앱에서만 휴대폰 알림을 받을 수 있어요. 아이폰은 iOS 16.4 이상에서 돼요.",
  "console.inbox.install.step1": "Safari 아래쪽의 공유 버튼을 눌러 주세요",
  "console.inbox.install.step1Hint": "네모에서 화살표가 위로 나온 버튼이에요",
  "console.inbox.install.step2": "‘홈 화면에 추가’를 눌러 주세요",
  "console.inbox.install.step2Hint": "안 보이면 목록을 아래로 내려 주세요",
  "console.inbox.install.step3": "홈 화면의 quiry 앱을 열고 알림을 켜 주세요",
  "console.inbox.install.step3Hint": "앱에서 한 번 더 로그인해야 할 수 있어요",
  "console.inbox.install.done": "확인했어요",
  "console.inbox.listLabel": "문의 목록",
  // src/app/console/[ws]/inbox/page.tsx:127 | Shown for conversations imported from Channel Talk; otherwise just {assignee}
  "console.inbox.metaMigrated": "{assignee} · 채널톡에서 이관",
  // src/app/console/[ws]/inbox/page.tsx:40
  "console.inbox.noPermission": "문의를 볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.",
  "console.inbox.wrongAccount": "이 링크는 다른 계정으로 받은 알림이에요. 알림을 받은 계정으로 로그인하면 문의를 볼 수 있어요.",
  "console.inbox.wrongAccountAction": "로그아웃하고 다시 로그인",
  // src/app/console/[ws]/inbox/page.tsx:110
  "console.inbox.noResults": "검색 결과가 없어요",
  // src/app/console/[ws]/inbox/page.tsx:144
  "console.inbox.notFound": "문의를 찾을 수 없거나 볼 권한이 없어요",
  // src/app/console/[ws]/inbox/page.tsx:124 | List preview when the last message was sent by an operator; {preview} is user content
  "console.inbox.previewMe": "나: {preview}",
  // src/app/console/[ws]/inbox/page.tsx:105, src/components/console/Skeleton.tsx:100
  "console.inbox.searchPlaceholder": "이름, 이메일, 내용 검색",
  // src/app/console/[ws]/inbox/page.tsx:144
  "console.inbox.selectConversation": "문의를 선택해 주세요",
  // src/app/console/[ws]/inbox/page.tsx:96, src/components/console/Skeleton.tsx:99 | aria-label of the status tabs
  "console.inbox.statusLabel": "상태",
  // src/app/console/[ws]/layout.tsx:32, src/app/console/[ws]/inbox/page.tsx:73, src/components/console/Skeleton.tsx:94 | Rail item label/tooltip and inbox heading
  "console.inbox.title": "받은 문의",
  // src/app/console/[ws]/inbox/page.tsx:125 | aria-label of the unread dot
  "console.inbox.unreadCount": "안 읽음 {count}",
  // src/app/console/[ws]/inbox/page.tsx:82 | Sidebar group label (list of widgets)
  "console.inbox.widgetsLabel": "사이트",
  // src/app/login/page.tsx:23
  "console.login.withdrawn": "탈퇴한 계정이에요.",
  "console.login.failed": "로그인하지 못했어요. 로그인 링크를 다시 받아 주세요.",
  // src/app/login/LoginForm.tsx:36
  "console.login.google": "구글 계정으로 로그인",
  // src/app/login/LoginForm.tsx:24
  "console.login.googleFailed": "구글로 로그인하지 못했어요. 메일로 로그인 링크를 받아 주세요.",
  // src/app/login/LoginForm.tsx:27
  "console.login.linkSent": "로그인 링크를 보냈어요. {email} 메일함에서 링크를 눌러 주세요.",
  // src/app/login/LoginForm.tsx:35 | Divider between email and Google login
  "console.login.or": "또는",
  // src/app/login/LoginForm.tsx:17
  "console.login.rateLimited": "잠시 후 다시 시도해 주세요.",
  // src/app/login/LoginForm.tsx:17
  "console.login.sendFailed": "메일을 보내지 못했어요. 다시 시도해 주세요.",
  // src/app/login/LoginForm.tsx:33
  "console.login.sendLink": "메일로 로그인 링크 받기",
  // src/app/login/page.tsx:21 | Same Korean also in src/app/page.tsx:5 (root landing link, outside this area)
  "console.login.title": "콘솔 로그인",
  // src/app/console/[ws]/layout.tsx:36 | aria-label of the avatar button
  "console.shell.accountButton": "내 계정, {name}",
  // src/app/console/[ws]/layout.tsx:39 | aria-label of the account menu
  "console.shell.accountMenu": "내 계정",
  // src/app/console/[ws]/layout.tsx:29 | aria-label of the rail logo link
  "console.shell.logoLabel": "{workspace}, 받은 문의",
  // src/app/console/page.tsx:31, src/app/console/[ws]/layout.tsx:46
  "console.shell.logout": "로그아웃",
  // src/components/console/NavLink.tsx:11 | Rail item tooltip/aria-label when there are unread conversations
  "console.shell.navUnread": "{label}, 안 읽음 {count}",
  // src/app/console/[ws]/layout.tsx:45
  "console.shell.profile": "내 정보",
  // src/app/console/[ws]/layout.tsx:27 | aria-label of the icon rail
  "console.shell.railLabel": "콘솔 메뉴",
  // src/app/console/[ws]/layout.tsx:35
  "console.shell.settings": "설정",
  // src/app/console/page.tsx:29
  "console.shell.workspaceDenied": "이 워크스페이스에 접근할 권한이 없어요. 관리자에게 초대를 요청해 주세요.",
  // src/app/console/[ws]/layout.tsx:42 | Shown only for the owner; otherwise just {workspace}
  "console.shell.workspaceOwner": "{workspace} · 소유자",
  // src/app/console/page.tsx:28 | Heading of the workspace picker / access denied page
  "console.shell.workspaces": "워크스페이스",
  // src/components/console/Skeleton.tsx:46
  "console.skeleton.loadingConversation": "대화를 불러오는 중",
  // src/components/console/Skeleton.tsx:17 | sr-only status
  "console.skeleton.loadingConversationList": "문의 목록을 불러오는 중",
  // src/components/console/Skeleton.tsx:77, src/components/console/Skeleton.tsx:150
  "console.skeleton.loadingCustomerDetails": "고객 정보를 불러오는 중",
  // src/components/console/Skeleton.tsx:162
  "console.skeleton.loadingCustomerHistory": "고객 기록을 불러오는 중",
  // src/components/console/Skeleton.tsx:118
  "console.skeleton.loadingCustomerList": "고객 목록을 불러오는 중",
  // src/lib/crm-data.ts:261
  "console.time.days": "{count}일",
  // src/lib/crm-data.ts:261
  "console.time.daysHours": "{days}일 {hours}시간",
  // src/lib/crm-data.ts:259
  "console.time.hours": "{count}시간",
  // src/lib/crm-data.ts:259
  "console.time.hoursMinutes": "{hours}시간 {minutes}분",
  // src/components/console/fmt.ts:3, src/components/console/fmt.ts:8, src/components/console/fmt.ts:9, src/components/console/fmt.ts:10, src/components/console/fmt.ts:15, src/components/console/fmt.ts:19, src/components/console/fmt.ts:23, src/lib/crm-data.ts:156
  "console.time.intlLocale": "ko-KR",
  // src/lib/crm-data.ts:257 | fmtDuration: 'Waiting {duration}' and avg first response KPI
  "console.time.minutes": "{count}분",
  // ---- settings ----
  // src/app/console/[ws]/settings/page.tsx:123
  "settings.general.agentAvatarHint": "멤버 사진은 각자 내 정보에서 정한 사진이에요",
  // src/app/console/[ws]/settings/page.tsx:119
  "settings.general.agentAvatarLogo": "워크스페이스 로고",
  // src/app/console/[ws]/settings/page.tsx:119
  "settings.general.agentAvatarMember": "멤버 사진",
  // src/app/console/[ws]/settings/page.tsx:117, src/app/console/[ws]/settings/page.tsx:118 | Section heading and radiogroup aria-label
  "settings.general.agentAvatarTitle": "고객에게 보이는 사진",
  // src/app/console/[ws]/settings/page.tsx:80
  "settings.general.agentNameCompany": "회사명만",
  // src/app/console/[ws]/settings/page.tsx:80
  "settings.general.agentNameCompanyAndName": "회사명과 이름",
  // src/app/console/[ws]/settings/page.tsx:114
  "settings.general.agentNameHint": "위젯, 알림 메일과 문자에서 답한 사람의 이름을 이렇게 보여 줘요",
  // src/app/console/[ws]/settings/page.tsx:80
  "settings.general.agentNameName": "이름만",
  // src/app/console/[ws]/settings/page.tsx:108, src/app/console/[ws]/settings/page.tsx:109 | Section heading and radiogroup aria-label
  "settings.general.agentNameTitle": "고객에게 보이는 이름",
  // src/app/console/[ws]/settings/page.tsx:127, src/app/console/[ws]/settings/page.tsx:128 | Label and group aria-label
  "settings.general.businessDays": "운영 요일",
  // src/app/console/[ws]/settings/page.tsx:126
  "settings.general.businessHours": "운영 시간",
  // src/app/console/[ws]/settings/LogoRow.tsx:24, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:198, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:318 | img alt
  "settings.general.currentLogo": "현재 로고",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.fri": "금",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.mon": "월",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.sat": "토",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.sun": "일",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.thu": "목",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.tue": "화",
  // src/app/console/[ws]/settings/page.tsx:13 | Day-of-week toggle (DAYS array, index 0 = Sunday)
  "settings.general.day.wed": "수",
  // src/app/console/[ws]/settings/page.tsx:139 | Screen-reader-only label of the end time input
  "settings.general.end": "끝",
  // src/app/console/[ws]/settings/page.tsx:98
  "settings.general.errorNameOrHours": "이름을 입력하고 시작 시간을 끝 시간보다 앞으로 맞춰 주세요.",
  // src/app/console/[ws]/settings/page.tsx:98
  "settings.general.errorTimezone": "시간대를 목록에서 골라 주세요.",
  // src/app/console/[ws]/settings/page.tsx:138 | Sits between the start and end inputs: [start] 부터 [end] 까지. English reads [start] to [end]
  "settings.general.from": "부터",
  // src/app/console/[ws]/settings/page.tsx:134
  "settings.general.hours": "시간",
  // src/app/console/[ws]/settings/LogoRow.tsx:21, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:195, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:316, src/lib/settings/theme-validate.ts:44 | TV:44 is a field name inside the theme validation error list ('Check these values: Logo')
  "settings.general.logo": "로고",
  // src/app/console/[ws]/settings/LogoRow.tsx:32, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:205
  "settings.general.logoHint": "png, svg, jpg, webp · 800KB 이하",
  // src/app/console/[ws]/settings/page.tsx:86 | Sample chat bubble in the name/photo preview
  "settings.general.previewGreeting": "안녕하세요",
  // src/app/console/[ws]/settings/LogoRow.tsx:31, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:204, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:282, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:320
  "settings.general.removeLogo": "빼기",
  // src/app/console/[ws]/settings/page.tsx:136 | Screen-reader-only label of the start time input
  "settings.general.start": "시작",
  // src/app/console/[ws]/settings/page.tsx:144
  "settings.general.timezone": "시간대",
  // src/app/console/[ws]/settings/page.tsx:18 | Time zone option label
  "settings.general.tz.hoChiMinh": "(GMT+07:00) 호찌민",
  // src/app/console/[ws]/settings/page.tsx:18 | Time zone option label
  "settings.general.tz.london": "(GMT+00:00) 런던",
  // src/app/console/[ws]/settings/page.tsx:19 | Time zone option label
  "settings.general.tz.losAngeles": "(GMT-08:00) 로스앤젤레스",
  // src/app/console/[ws]/settings/page.tsx:18 | Time zone option label
  "settings.general.tz.newYork": "(GMT-05:00) 뉴욕",
  // src/app/console/[ws]/settings/page.tsx:17 | Time zone option label
  "settings.general.tz.seoul": "(GMT+09:00) 서울",
  // src/app/console/[ws]/settings/page.tsx:17 | Time zone option label
  "settings.general.tz.singapore": "(GMT+08:00) 싱가포르",
  // src/app/console/[ws]/settings/page.tsx:17 | Time zone option label
  "settings.general.tz.tokyo": "(GMT+09:00) 도쿄",
  // src/app/console/[ws]/settings/page.tsx:141 | After the end input; English needs no word here, so en is empty on purpose (or hide the element when the locale is en)
  "settings.general.until": "까지",
  // src/app/console/[ws]/settings/LogoRow.tsx:27, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:201, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:281, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:319
  "settings.general.uploadFile": "파일 올리기",
  // src/app/console/[ws]/settings/page.tsx:101, src/lib/settings/index.ts:33, src/app/console/[ws]/settings/groups/page.tsx:86, src/app/console/[ws]/settings/members/page.tsx:58, src/app/console/[ws]/settings/members/page.tsx:61 | Section heading, permission area label, group permission section, fact label in the invite email
  "settings.general.workspace": "워크스페이스",
  // src/app/console/[ws]/settings/groups/page.tsx:124
  "settings.groups.addMembers": "멤버 추가",
  // src/lib/settings/index.ts:33 | Permission area label on the token screen (AREA_LABEL.widget)
  "settings.groups.areaWidget": "위젯",
  // src/app/console/[ws]/settings/groups/page.tsx:146
  "settings.groups.create": "만들기",
  // src/app/console/[ws]/settings/groups/page.tsx:147
  "settings.groups.deleteGroup": "그룹 삭제",
  // src/app/console/[ws]/settings/groups/page.tsx:150
  "settings.groups.deleteHint": "그룹을 삭제하면 이 그룹의 멤버도 권한을 잃어요.",
  // src/app/console/[ws]/settings/groups/page.tsx:101
  "settings.groups.deleted": "삭제했어요.",
  // src/app/console/[ws]/settings/groups/page.tsx:118
  "settings.groups.description": "설명",
  // src/app/console/[ws]/settings/groups/page.tsx:102
  "settings.groups.errorDuplicate": "같은 이름의 그룹이 있어요. 다른 이름을 입력해 주세요.",
  // src/app/console/[ws]/settings/groups/page.tsx:102, src/app/console/[ws]/settings/profile/actions.ts:32
  "settings.groups.errorName": "이름을 입력해 주세요.",
  // src/app/console/[ws]/settings/groups/page.tsx:117
  "settings.groups.groupName": "그룹 이름",
  // src/app/console/[ws]/settings/groups/page.tsx:105 | nav aria-label
  "settings.groups.listLabel": "권한 그룹 목록",
  // src/app/console/[ws]/settings/groups/page.tsx:108 | Group list subtitle, after settings.groups.permCount and ' · '
  "settings.groups.memberCount": "멤버 {count}명",
  // src/app/console/[ws]/settings/groups/page.tsx:98, src/app/console/[ws]/settings/groups/page.tsx:111
  "settings.groups.new": "새 그룹",
  // src/app/console/[ws]/settings/groups/page.tsx:44 | Fallback in the group's member list
  "settings.groups.noName": "이름 없음",
  // src/app/console/[ws]/settings/groups/page.tsx:108 | Group list subtitle, joined with settings.groups.memberCount by ' · '
  "settings.groups.permCount": "권한 {count}개",
  // src/app/console/[ws]/settings/groups/page.tsx:85, src/lib/settings/index.ts:33 | Permission section heading and permission area label
  "settings.groups.sectionConversation": "문의",
  // src/app/console/[ws]/settings/groups/page.tsx:86
  "settings.groups.sectionMembers": "멤버와 권한",
  // src/app/console/[ws]/settings/groups/page.tsx:85
  "settings.groups.sectionSite": "사이트 설정",
  "settings.groups.sitePerms": "사이트 권한",
  "settings.groups.workspacePerms": "워크스페이스 권한",
  "settings.groups.applySites": "적용할 사이트",
  "settings.groups.scopeAll": "모든 사이트",
  "settings.groups.scopeSome": "고른 사이트만",
  "settings.groups.allSites": "모든 사이트",
  "settings.groups.siteCount": "사이트 {count}개",
  "settings.groups.selectAll": "모두 선택",
  "settings.groups.selectAllOf": "{name} 모두 선택",
  "settings.groups.errorSites": "사이트를 하나 이상 골라 주세요.",
  "settings.permissions.site_settings_read.label": "사이트 설정 보기",
  "settings.permissions.site_settings_read.hint": "사이트 설정과 설치 코드를 볼 수 있어요",
  "settings.permissions.site_manage.label": "사이트 관리",
  "settings.permissions.site_manage.hint": "사이트를 만들고 허용 주소와 설정을 바꿀 수 있어요",
  "settings.permissions.site_design.label": "디자인 수정",
  "settings.permissions.site_design.hint": "사이트 위젯의 색, 런처, 미리보기를 바꿀 수 있어요",
  // src/app/console/[ws]/settings/groups/page.tsx:148
  "settings.groups.selectedCount": "{total}개 중 {count}개 선택",
  // src/app/console/[ws]/settings/members/page.tsx:118
  "settings.members.applied": "반영했어요.",
  // src/app/console/[ws]/settings/members/page.tsx:191
  "settings.members.cancelInvite": "초대 취소",
  // src/app/console/[ws]/settings/members/page.tsx:139 | Opens the permission group popover
  "settings.members.change": "바꾸기",
  // src/app/console/[ws]/settings/members/page.tsx:124
  "settings.members.colStatus": "상태",
  // src/app/console/[ws]/settings/members/page.tsx:189
  "settings.members.deletedGroup": "삭제된 그룹",
  // src/app/console/[ws]/settings/members/page.tsx:119
  "settings.members.errorEmail": "이메일 주소를 확인해 주세요.",
  // src/app/console/[ws]/settings/members/page.tsx:119
  "settings.members.errorOwner": "워크스페이스 소유자는 정지하거나 내보낼 수 없어요.",
  // src/app/console/[ws]/settings/members/page.tsx:140 | dialog aria-label; {name} is the member name or email
  "settings.members.groupsDialogAria": "{name} 권한 그룹",
  // src/app/console/[ws]/settings/members/page.tsx:176
  "settings.members.inviteExpiry": "초대는 14일 뒤 만료돼요.",
  // src/app/console/[ws]/settings/members/page.tsx:169
  "settings.members.inviteSection": "초대",
  // src/app/console/[ws]/settings/members/page.tsx:190 | Pending invite expiry; {date} formatted with ko-KR in code
  "settings.members.inviteUntil": "{date} 까지",
  // src/app/console/[ws]/settings/members/page.tsx:117
  "settings.members.invited": "초대 메일을 보냈어요.",
  // src/app/console/[ws]/settings/members/page.tsx:189
  "settings.members.noGroups": "그룹 없음",
  // src/app/console/[ws]/settings/members/page.tsx:135
  "settings.members.owner": "소유자",
  // src/app/console/[ws]/settings/members/page.tsx:182
  "settings.members.pendingInvites": "대기 중인 초대",
  // src/app/console/[ws]/settings/members/page.tsx:156
  "settings.members.remove": "내보내기",
  // src/app/console/[ws]/settings/members/page.tsx:176
  "settings.members.sendInvite": "초대 메일 보내기",
  // src/app/console/[ws]/settings/members/page.tsx:151
  "settings.members.statusActive": "활성",
  // src/app/console/[ws]/settings/members/page.tsx:151 | Status chip. Same Korean as the Suspend button (settings.members.suspend) but English differs, so kept as two keys
  "settings.members.statusSuspended": "정지",
  // src/app/console/[ws]/settings/members/page.tsx:155 | Action button. Same Korean as the status chip (settings.members.statusSuspended)
  "settings.members.suspend": "정지",
  // src/app/console/[ws]/settings/members/page.tsx:155
  "settings.members.unsuspend": "정지 해제",
  // src/app/console/[ws]/settings/SettingsNav.tsx:11
  "settings.nav.ariaLabel": "설정 메뉴",
  // src/app/console/[ws]/settings/layout.tsx:12, src/app/console/[ws]/settings/page.tsx:94
  "settings.nav.general": "기본",
  // src/app/console/[ws]/settings/layout.tsx:22
  "settings.nav.groupAccount": "내 계정",
  // src/app/console/[ws]/settings/layout.tsx:17
  "settings.nav.groupPeople": "사람",
  // src/app/console/[ws]/settings/layout.tsx:19, src/app/console/[ws]/settings/groups/page.tsx:96, src/app/console/[ws]/settings/members/page.tsx:124, src/app/console/[ws]/settings/members/page.tsx:142, src/app/console/[ws]/settings/members/page.tsx:172, src/app/console/[ws]/settings/members/page.tsx:173, src/app/console/[ws]/settings/members/page.tsx:58, src/app/console/[ws]/settings/members/page.tsx:61 | Also members table header, assign popover caption, invite field label/aria-label, and the fact label in the invite email (text and HTML)
  "settings.nav.groups": "권한 그룹",
  // src/app/console/[ws]/settings/layout.tsx:18, src/app/console/[ws]/settings/members/page.tsx:114, src/app/console/[ws]/settings/members/page.tsx:124, src/lib/settings/index.ts:33, src/app/console/[ws]/settings/notifications/page.tsx:16, src/app/console/[ws]/settings/groups/page.tsx:122 | Nav item, page title, table column header, permission area label, recipient type in Outgoing notifications, label of the member list on a group
  "settings.nav.members": "멤버",
  // src/app/console/[ws]/settings/layout.tsx:15, src/app/console/[ws]/settings/notifications/page.tsx:50, src/lib/settings/index.ts:33, src/app/console/[ws]/settings/groups/page.tsx:86, src/app/console/[ws]/settings/notifications/actions.ts:145, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:180, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:290, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:296
  "settings.nav.notifications": "알림",
  // src/app/console/[ws]/settings/layout.tsx:23, src/app/console/[ws]/settings/profile/page.tsx:13
  "settings.nav.profile": "내 정보",
  // src/app/console/[ws]/settings/layout.tsx:14, src/app/console/[ws]/settings/theme/page.tsx:50, src/lib/settings/index.ts:33 | Also the 'theme' permission area label (AREA_LABEL)
  "settings.nav.theme": "테마",
  // src/app/console/[ws]/settings/SettingsNav.tsx:12, src/app/console/[ws]/settings/widgets/page.tsx:113 | WG:113 is the widget 'Settings' section heading
  "settings.nav.title": "설정",
  // src/app/console/[ws]/settings/layout.tsx:20, src/app/console/[ws]/settings/tokens/page.tsx:56
  "settings.nav.tokens": "API 토큰",
  // src/app/console/[ws]/settings/layout.tsx:13, src/app/console/[ws]/settings/widgets/page.tsx:86
  "settings.nav.widgets": "위젯과 설치",
  // src/app/console/[ws]/settings/notifications/page.tsx:65 | How long after the last activity a customer still counts as viewing
  "settings.notifications.activeWindowSec": "보는 중 판단 시간",
  // src/app/console/[ws]/settings/notifications/page.tsx:106, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:181 | Button and page title of the new webhook page
  "settings.notifications.addWebhook": "웹훅 추가",
  // src/app/console/[ws]/settings/notifications/page.tsx:16, src/lib/settings/index.ts:33, src/app/console/[ws]/settings/groups/page.tsx:85 | Recipient type, permission area label, group permission section
  "settings.notifications.audience.contact": "고객",
  // src/app/console/[ws]/settings/notifications/page.tsx:129, src/app/console/[ws]/settings/notifications/actions.ts:23 | Row title; also the channel name in the test result toast
  "settings.notifications.browserNotifications": "브라우저 알림",
  // src/app/console/[ws]/settings/notifications/page.tsx:120
  "settings.notifications.changeInProfile": "내 정보에서 바꾸기",
  // src/app/console/[ws]/settings/notifications/page.tsx:88, src/app/console/[ws]/settings/members/page.tsx:124, src/app/console/[ws]/settings/tokens/page.tsx:69 | Screen-reader-only header of the action column
  "settings.notifications.colActions": "동작",
  // src/app/console/[ws]/settings/notifications/page.tsx:88, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:75, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:79 | Table header; also the screen-reader-only header and checkbox label of the enable column in webhook key-value tables
  "settings.notifications.colEnabled": "사용",
  // src/app/console/[ws]/settings/notifications/page.tsx:88
  "settings.notifications.colMethod": "방법",
  // src/app/console/[ws]/settings/notifications/page.tsx:88
  "settings.notifications.colRecipients": "받는 사람",
  // src/app/console/[ws]/settings/notifications/page.tsx:88
  "settings.notifications.colWhen": "보내는 때",
  // src/app/console/[ws]/settings/notifications/page.tsx:76, src/app/console/[ws]/settings/notifications/page.tsx:95
  "settings.notifications.comingSoon": "준비 중",
  // src/app/console/[ws]/settings/notifications/page.tsx:72, src/app/console/[ws]/settings/notifications/page.tsx:73 | Label and group aria-label
  "settings.notifications.contactChannels": "고객에게 보내는 방법",
  // src/app/console/[ws]/settings/notifications/page.tsx:68
  "settings.notifications.debounceSec": "멤버 알림 묶음 시간",
  // src/app/console/[ws]/settings/notifications/page.tsx:57
  "settings.notifications.defaults": "알림 간격",
  "settings.notifications.addWebhookAll": "모든 사이트에 웹훅 추가",
  // src/app/console/[ws]/settings/notifications/page.tsx:59
  "settings.notifications.delaySec": "답장 후 고객 알림 대기",
  // src/app/console/[ws]/settings/notifications/page.tsx:118, src/app/console/[ws]/settings/notifications/actions.ts:23 | Row title; also the channel name in the test result toast ('Test notification: Email notifications: sent')
  "settings.notifications.emailNotifications": "이메일 알림",
  // src/app/console/[ws]/settings/notifications/actions.ts:113
  "settings.notifications.emailSaved": "이메일 알림을 저장했어요.",
  // src/app/console/[ws]/settings/notifications/page.tsx:15, src/app/console/[ws]/settings/notifications/page.tsx:74, src/app/console/[ws]/settings/members/page.tsx:170, src/app/console/[ws]/settings/profile/ProfileForm.tsx:96 | Method column in Outgoing notifications, customer channel checkbox, invite email field label, Profile email field label
  "settings.notifications.kind.email": "이메일",
  // src/app/console/[ws]/settings/notifications/page.tsx:15, src/app/console/[ws]/settings/notifications/page.tsx:75
  "settings.notifications.kind.sms": "문자",
  // src/app/console/[ws]/settings/notifications/page.tsx:15
  "settings.notifications.kind.webPush": "브라우저",
  // src/app/console/[ws]/settings/notifications/page.tsx:15
  "settings.notifications.kind.webhook": "다른 서비스(웹훅)",
  // src/app/console/[ws]/settings/notifications/page.tsx:62
  "settings.notifications.minIntervalSec": "고객 알림 최소 간격",
  // src/app/console/[ws]/settings/notifications/page.tsx:113
  "settings.notifications.mine": "내 알림",
  "settings.notifications.sites": "받을 사이트",
  "settings.notifications.sitesNone": "알림을 받을 수 있는 사이트가 없어요.",
  "settings.notifications.sitesSaved": "받을 사이트를 저장했어요.",
  "settings.notifications.methods": "받는 방법",
  // src/app/console/[ws]/settings/notifications/actions.ts:108
  "settings.notifications.noEmailChannel": "이메일 알림 채널이 없어요. 관리자에게 요청해 주세요.",
  // src/app/console/[ws]/settings/notifications/page.tsx:143
  "settings.notifications.noPermission": "볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.",
  // src/app/console/[ws]/settings/notifications/actions.ts:139
  "settings.notifications.noneEnabled": "받기를 켠 알림이 없어요.",
  // src/app/console/[ws]/settings/notifications/page.tsx:85
  "settings.notifications.outgoing": "보내는 알림",
  // src/app/console/[ws]/settings/notifications/page.tsx:121, src/app/console/[ws]/settings/notifications/page.tsx:131 | Checkbox label
  "settings.notifications.receive": "받기",
  // src/app/console/[ws]/settings/notifications/actions.ts:38 | Result fragment in the test toast
  "settings.notifications.result.failed": "보내지 못했어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:37 | Result fragment in the test toast
  "settings.notifications.result.httpError": "웹훅 주소가 오류로 답해 보내지 못했어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:35 | Result fragment in the test toast
  "settings.notifications.result.notSent": "보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:34 | Result fragment in the test toast
  "settings.notifications.result.sent": "보냈어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:36 | Result fragment in the test toast
  "settings.notifications.result.subscriptionGone": "이 브라우저가 알림을 받지 않아 받기를 껐어요",
  // src/app/console/[ws]/settings/notifications/page.tsx:60, src/app/console/[ws]/settings/notifications/page.tsx:63, src/app/console/[ws]/settings/notifications/page.tsx:66, src/app/console/[ws]/settings/notifications/page.tsx:69 | Unit after a number input
  "settings.notifications.seconds": "초",
  // src/app/console/[ws]/settings/notifications/page.tsx:139
  "settings.notifications.sendTest": "시험 알림 보내기",
  // src/app/console/[ws]/settings/notifications/actions.ts:31 | Result fragment in the test toast
  "settings.notifications.skipped.adapterNotRegistered": "지금은 쓸 수 없어 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:30 | Result fragment in the test toast
  "settings.notifications.skipped.invalidTarget": "받는 곳 정보가 올바르지 않아 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:25 | Result fragment after '{channel}: ' in the test toast, so English starts lowercase
  "settings.notifications.skipped.noEmail": "받을 이메일 주소가 없어 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:26 | Result fragment in the test toast
  "settings.notifications.skipped.noSubscription": "알림을 켠 브라우저가 없어 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:29 | Result fragment in the test toast
  "settings.notifications.skipped.noUrl": "웹훅 주소가 없어 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:28 | Result fragment in the test toast
  "settings.notifications.skipped.smsNotConfigured": "준비 중이라 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:27 | Result fragment in the test toast
  "settings.notifications.skipped.vapidNotConfigured": "브라우저 알림이 설정되지 않아 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/actions.ts:23 | Channel name in the test result toast
  "settings.notifications.smsNotifications": "문자 알림",
  // src/app/console/[ws]/settings/notifications/actions.ts:128
  "settings.notifications.subscriptionDeleted": "구독을 삭제했어요.",
  // src/app/console/[ws]/settings/notifications/actions.ts:142 | Body line of the test notification delivered by email/push
  "settings.notifications.testBody": "quiry에서 보낸 시험 알림이에요.",
  // src/app/console/[ws]/settings/notifications/actions.ts:145 | One item of the test result list; Korean joins with a space, English with a colon
  "settings.notifications.testItem": "{channel} {result}",
  // src/app/console/[ws]/settings/notifications/actions.ts:145 | {results} is a comma-separated list of settings.notifications.testItem
  "settings.notifications.testSummary": "시험 알림: {results}",
  // src/app/console/[ws]/settings/notifications/actions.ts:142 | Title of the test notification delivered by email/push
  "settings.notifications.testTitle": "시험 알림",
  // src/lib/notify/subscriptions.ts:7, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:60 | Notification type checkbox (OPERATOR_TYPES in src/lib/notify/subscriptions.ts, rendered on this page) and webhook event label
  "settings.notifications.type.conversationOpened": "새 문의",
  // src/lib/notify/subscriptions.ts:8 | Notification type checkbox (OPERATOR_TYPES in src/lib/notify/subscriptions.ts)
  "settings.notifications.type.messageFromContact": "고객의 새 메시지",
  // src/app/console/[ws]/settings/notifications/page.tsx:21 | group aria-label
  "settings.notifications.typesAria": "받을 알림",
  // src/app/console/[ws]/settings/notifications/actions.ts:23, src/app/console/[ws]/settings/notifications/actions.ts:74, src/lib/notify/webhook-admin.ts:37 | Channel name in the test result toast and the default name of a new webhook
  "settings.notifications.webhook": "웹훅",
  // src/app/console/[ws]/settings/notifications/actions.ts:80
  "settings.notifications.webhookAdded": "웹훅을 추가했어요.",
  // src/app/console/[ws]/settings/notifications/actions.ts:97
  "settings.notifications.webhookDeleted": "웹훅을 삭제했어요.",
  // src/app/console/[ws]/settings/notifications/actions.ts:90
  "settings.notifications.webhookUrlChanged": "웹훅 주소를 바꿨어요.",
  // src/app/console/[ws]/settings/notifications/page.tsx:17
  "settings.notifications.when.contact": "멤버 답장",
  // src/app/console/[ws]/settings/notifications/page.tsx:17
  "settings.notifications.when.operator": "새 문의, 고객 메시지",
  // src/lib/permission-hints.ts:28 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.api_token_manage.hint": "API 토큰을 만들고 지울 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:181
  "settings.permissions.api_token_manage.label": "API 토큰 관리",
  // src/lib/permission-hints.ts:29 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.audit_read.hint": "누가 언제 무엇을 바꿨는지 활동 기록을 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:181
  "settings.permissions.audit_read.label": "활동 기록 보기",
  // src/lib/permission-hints.ts:15 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_delete.hint": "고객과 그 고객의 문의를 지울 수 있어요. 되돌릴 수 없어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_delete.label": "고객 삭제",
  // src/lib/permission-hints.ts:12 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_edit.hint": "고객 이름과 메모를 고칠 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_edit.label": "고객 정보 수정",
  // src/lib/permission-hints.ts:14 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_export.hint": "고객 목록을 파일로 내려받을 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_export.label": "고객 내보내기",
  // src/lib/permission-hints.ts:13 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_merge.hint": "같은 사람의 고객 기록을 하나로 합칠 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_merge.label": "고객 합치기",
  // src/lib/permission-hints.ts:11 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_pii_read.hint": "고객의 이메일과 휴대폰 번호를 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_pii_read.label": "연락처 전체 보기",
  // src/lib/permission-hints.ts:10 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.contact_read.hint": "고객 목록과 고객 상세를 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:176
  "settings.permissions.contact_read.label": "고객 보기",
  // src/lib/permission-hints.ts:7 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_assign.hint": "문의의 담당자를 정하거나 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_assign.label": "담당자 지정",
  // src/lib/permission-hints.ts:9 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_delete.hint": "문의와 대화 기록을 지울 수 있어요. 되돌릴 수 없어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_delete.label": "문의 삭제",
  // src/lib/permission-hints.ts:6 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_note.hint": "고객에게 보이지 않는 내부 메모를 남길 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_note.label": "내부 메모 쓰기",
  // src/lib/permission-hints.ts:3 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_read_all.hint": "담당자와 상관없이 모든 문의와 대화를 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_read_all.label": "모든 문의 보기",
  // src/lib/permission-hints.ts:4 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_read_assigned.hint": "내가 담당자인 문의만 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_read_assigned.label": "내 담당 문의 보기",
  // src/lib/permission-hints.ts:5 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_reply.hint": "고객에게 답장을 보낼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_reply.label": "고객에게 답장",
  // src/lib/permission-hints.ts:8 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.conversation_status.hint": "문의를 보류, 종료하거나 다시 열 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:175
  "settings.permissions.conversation_status.label": "문의 상태 바꾸기",
  // src/lib/permission-hints.ts:23 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.member_invite.hint": "이메일로 멤버를 초대할 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:180
  "settings.permissions.member_invite.label": "멤버 초대",
  // src/lib/permission-hints.ts:22 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.member_read.hint": "멤버 목록을 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:180
  "settings.permissions.member_read.label": "멤버 보기",
  // src/lib/permission-hints.ts:24 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.member_remove.hint": "멤버를 워크스페이스에서 내보낼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:180
  "settings.permissions.member_remove.label": "멤버 내보내기",
  // src/lib/permission-hints.ts:21 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.notification_adapter_manage.hint": "보내는 알림을 켜고 끄고 웹훅을 관리할 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:179
  "settings.permissions.notification_adapter_manage.label": "알림 채널 관리",
  // src/lib/permission-hints.ts:20 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.notification_rule_manage.hint": "워크스페이스의 알림 기본값을 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:179
  "settings.permissions.notification_rule_manage.label": "알림 규칙 관리",
  // src/lib/permission-hints.ts:19 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.notification_subscribe_self.hint": "내가 받을 이메일, 브라우저 알림을 정할 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:179
  "settings.permissions.notification_subscribe_self.label": "내 알림 설정",
  // src/lib/permission-hints.ts:26 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.permission_group_assign.hint": "멤버에게 권한 그룹을 주거나 뺄 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:180
  "settings.permissions.permission_group_assign.label": "멤버 권한 지정",
  // src/lib/permission-hints.ts:25 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.permission_group_manage.hint": "권한 그룹을 만들고 그룹의 권한을 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:180
  "settings.permissions.permission_group_manage.label": "권한 그룹 관리",
  // src/lib/permission-hints.ts:18 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.theme_manage.hint": "위젯의 색, 로고, 위치를 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:178
  "settings.permissions.theme_manage.label": "테마 수정",
  // src/lib/permission-hints.ts:17 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.widget_manage.hint": "위젯을 만들고 허용 주소와 설정을 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:177
  "settings.permissions.widget_manage.label": "위젯 관리",
  // src/lib/permission-hints.ts:16 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.widget_read.hint": "위젯 설정과 설치 코드를 볼 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:177
  "settings.permissions.widget_read.label": "위젯 설정 보기",
  // src/lib/permission-hints.ts:30 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.workspace_delete.hint": "워크스페이스와 모든 데이터를 지울 수 있어요. 되돌릴 수 없어요",
  // design/snapshot/boards/SettingsTokens.dc.html:181
  "settings.permissions.workspace_delete.label": "워크스페이스 삭제",
  // src/lib/permission-hints.ts:27 | Tooltip on the permission checkbox (tokens and permission groups screens)
  "settings.permissions.workspace_settings.hint": "워크스페이스 이름, 로고, 운영 시간을 바꿀 수 있어요",
  // design/snapshot/boards/SettingsTokens.dc.html:181
  "settings.permissions.workspace_settings.label": "워크스페이스 설정",
  // src/lib/avatar.ts:11 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.deer": "사슴",
  // src/lib/avatar.ts:12 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.duck": "오리",
  // src/lib/avatar.ts:10 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.fox": "여우",
  // src/lib/avatar.ts:12 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.giraffe": "기린",
  // src/lib/avatar.ts:10 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.otter": "수달",
  // src/lib/avatar.ts:11 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.panda": "판다",
  // src/lib/avatar.ts:11 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.penguin": "펭귄",
  // src/lib/avatar.ts:10 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.rabbit": "토끼",
  // src/lib/avatar.ts:12 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.seal": "물개",
  // src/lib/avatar.ts:12 | Default avatar animal: second word of the random default name, and title/alt of the avatar picker image in Profile
  "settings.profile.animal.sparrow": "참새",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:76 | radiogroup aria-label
  "settings.profile.bgColor": "배경색",
  // src/lib/avatar.ts:3 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.blue": "파란",
  // src/lib/avatar.ts:5 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.green": "초록",
  // src/lib/avatar.ts:7 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.lime": "연두",
  // src/lib/avatar.ts:7 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.mint": "민트",
  // src/lib/avatar.ts:6 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.orange": "주황",
  // src/lib/avatar.ts:4 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.pink": "분홍",
  // src/lib/avatar.ts:5 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.purple": "보라",
  // src/lib/avatar.ts:4 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.red": "빨간",
  // src/lib/avatar.ts:6 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.sky": "하늘",
  // src/lib/avatar.ts:3 | Avatar background color name: first word of the random default name and title tooltip of the color swatch in Profile
  "settings.profile.color.yellow": "노란",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:68 | radiogroup aria-label
  "settings.profile.defaultAvatar": "기본 그림",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:99
  "settings.profile.emailHint": "로그인과 알림 메일에 써요. 바꾸면 새 주소로 확인 메일을 보내고, 확인한 뒤부터 바뀌어요",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:93
  "settings.profile.nameHint": "상담할 때 고객에게 이 이름과 사진이 보여요",
  // src/app/console/[ws]/settings/profile/actions.ts:33
  "settings.profile.nameTooLong": "이름은 40자까지 쓸 수 있어요.",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:55
  "settings.profile.photo": "사진",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:64
  "settings.profile.photoHint": "png, jpg, webp · 2MB 이하",
  // src/app/console/[ws]/settings/profile/actions.ts:18
  "settings.profile.photoSize": "2MB 이하 파일만 올릴 수 있어요.",
  // src/app/console/[ws]/settings/profile/actions.ts:17
  "settings.profile.photoTypes": "png, jpg, webp 파일만 올릴 수 있어요.",
  // src/app/console/[ws]/settings/profile/actions.ts:34
  "settings.profile.pickAvatar": "기본 그림과 배경색을 골라 주세요.",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:67
  "settings.profile.pickDefault": "기본 그림에서 고르기",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:105
  "settings.profile.previewAria": "위젯 미리 보기",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:107
  "settings.profile.previewGreeting": "안녕하세요, 무엇을 도와드릴까요?",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:104
  "settings.profile.previewTitle": "고객에게 이렇게 보여요",
  // src/lib/avatar.ts:24 | Random default name, e.g. 노란 수달 / Yellow Otter. {color} from settings.profile.color.*, {animal} from settings.profile.animal.*
  "settings.profile.randomName": "{color} {animal}",
  // src/app/console/[ws]/settings/profile/actions.ts:37
  "settings.profile.reuploadPhoto": "사진을 다시 올려 주세요.",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:45
  "settings.profile.saveEmailFailed": "이름과 사진은 저장했어요. 이메일은 바꾸지 못했어요. 주소를 확인해 주세요.",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:46
  "settings.profile.saveEmailSent": "저장했어요. {email} 로 확인 메일을 보냈어요. 확인한 뒤부터 이메일이 바뀌어요.",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:91
  "settings.profile.suggestName": "다른 이름 추천",
  // src/app/console/[ws]/settings/profile/ProfileForm.tsx:60
  "settings.profile.uploadPhoto": "사진 올리기",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:264
  "settings.theme.advanced": "고급: 나머지 색, 모서리, 서체",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:245, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:353
  "settings.theme.bottomLeft": "왼쪽 아래",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:245, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:353
  "settings.theme.bottomRight": "오른쪽 아래",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:22, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:193 | Section heading and popover title
  "settings.theme.brandSection": "로고와 이름",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.danger": "오류 글자",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.dangerFill": "위험 버튼",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.dangerSoft": "오류 면",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.ink": "본문 글자",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.inkSub": "보조 글자",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.line": "선",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.lineInput": "입력 테두리",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.lineStrong": "강조 선",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.memo": "내부 메모 글자",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.memoSoft": "내부 메모 면",
  "settings.theme.color.memoInk": "내부 메모 글자",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.onPrimary": "주 색 위 글자",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.page": "콘솔 바탕",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.primary": "주 색",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.primaryHover": "눌렀을 때",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.primarySoft": "옅은 면",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.success": "확인 글자",
  // src/lib/settings/theme-validate.ts:8 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.successSoft": "확인 면",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.surface": "바탕",
  // src/lib/settings/theme-validate.ts:7 | Color field label in the theme editor and color name in validation errors
  "settings.theme.color.surfaceSoft": "옅은 바탕",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:22, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:218 | Section heading and popover title
  "settings.theme.colorSection": "색",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:231, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:346
  "settings.theme.contrast": "글자 대비",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:234
  "settings.theme.contrastFail": "주 색 위 글자 {ratio}:1, 4.5:1 미만",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:346
  "settings.theme.contrastFailShort": "{ratio}:1, 4.5:1 미만",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:232
  "settings.theme.contrastInvalid": "색 값을 확인해 주세요",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:233 | {ratio} is a number with one decimal
  "settings.theme.contrastPass": "주 색 위 글자 {ratio}:1 통과",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:346
  "settings.theme.contrastPassShort": "{ratio}:1 통과",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:275
  "settings.theme.fallbackFont": "대체 서체",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:272
  "settings.theme.fontName": "서체 이름",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:276
  "settings.theme.fontUrlHint": "서체 주소는 https:// 로 시작해야 해요.",
  // src/lib/settings/theme-validate.ts:11 | Font-weight name in validation errors only
  "settings.theme.fontWeight.300": "가는",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:273, src/lib/settings/theme-validate.ts:11 | Font URL field label and font-weight name in validation errors
  "settings.theme.fontWeight.400": "보통 400",
  // src/lib/settings/theme-validate.ts:11 | Font-weight name in validation errors only
  "settings.theme.fontWeight.500": "중간",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:274, src/lib/settings/theme-validate.ts:11 | Font URL field label and font-weight name in validation errors
  "settings.theme.fontWeight.700": "굵게 700",
  // src/lib/settings/theme-validate.ts:11 | Font-weight name in validation errors only
  "settings.theme.fontWeight.800": "아주 굵은",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:210, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:324
  "settings.theme.greeting": "인사말",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:371 | Drag guide label while moving the launcher
  "settings.theme.guideHorizontal": "가로 {value}px",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:373 | Drag guide label while moving the launcher
  "settings.theme.guideVertical": "세로 {value}px",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:252
  "settings.theme.horizontal": "가로",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:360 | aria-label
  "settings.theme.horizontalOffset": "가로 여백",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:22, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:239, src/lib/settings/theme-validate.ts:10 | Section heading, popover title, and the launcher corner radius label
  "settings.theme.launcher": "런처",
  "settings.theme.launcherVisible": "런처 보이기",
  "settings.theme.visible": "보이기",
  "settings.theme.openHow": "여는 방법",
  "settings.theme.openHowDesc": "사이트 버튼에서 아래 코드를 부르면 위젯이 열려요. 닫으면 화면에서 사라져요.",
  "settings.theme.openCode": "<button onclick=\"Quiry.open()\">문의하기</button>",
  "settings.theme.openedByCode": "코드로 연 위젯",
  "settings.theme.installGuide": "설치 안내 보기",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:278, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:280, src/lib/settings/theme-validate.ts:45 | Field label, img alt, and field name in validation errors
  "settings.theme.logoOnPrimary": "주 색 위 로고",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:161 | aria-label set on the live preview launcher
  "settings.theme.moveLauncher": "런처 위치 옮기기",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:303
  "settings.theme.noWidget": "위젯이 없어요. 위젯과 설치에서 위젯을 추가해 주세요.",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:250, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:358
  "settings.theme.offset": "여백",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:241, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:350
  "settings.theme.position": "위치",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:242, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:351 | tablist aria-label
  "settings.theme.positionAria": "런처 위치",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:224, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:331 | aria-label of each preset swatch button; {hex} is the primary color hex
  "settings.theme.presetAria": "색 묶음 {hex}",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:221, src/app/console/[ws]/settings/theme/ThemeEditor.tsx:328
  "settings.theme.presets": "색 묶음",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.bubble": "메시지",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.card": "카드",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.chip": "칩, 배지",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.control": "버튼, 입력",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.field": "여러 줄 입력",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.item": "메뉴 항목",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.panel": "위젯 패널",
  // src/lib/settings/theme-validate.ts:10 | Corner radius field label and name in validation errors
  "settings.theme.radius.launcher": "런처 버튼",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:296
  "settings.theme.resetDefaults": "기본값으로 되돌리기",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:294 | {fields} is a comma-separated list of settings.validation.* items
  "settings.theme.saveErrors": "값을 확인해 주세요: {fields}",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:298
  "settings.theme.unsavedChanges": "저장하지 않은 변경 {count}개",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:255
  "settings.theme.vertical": "세로",
  // src/app/console/[ws]/settings/theme/ThemeEditor.tsx:361 | aria-label
  "settings.theme.verticalOffset": "세로 여백",
  // src/app/console/[ws]/settings/tokens/page.tsx:74 | Appended after the first two permission names with a leading space in code (" 외")
  "settings.tokens.andMore": "외",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:69
  "settings.tokens.copyCommand": "명령 복사",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:25
  "settings.tokens.copyNow": "지금 복사해 두세요. 이 화면을 벗어나면 다시 볼 수 없어요.",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:56
  "settings.tokens.create": "토큰 만들기",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:55
  "settings.tokens.createFailed": "만들지 못했어요. 다시 시도해 주세요.",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:56
  "settings.tokens.creating": "만드는 중",
  // src/app/console/[ws]/settings/tokens/page.tsx:66
  "settings.tokens.empty": "아직 토큰이 없어요.",
  // src/app/console/[ws]/settings/tokens/page.tsx:29
  "settings.tokens.errorName": "이름을 입력해 주세요",
  // src/app/console/[ws]/settings/tokens/page.tsx:32
  "settings.tokens.errorPerms": "권한을 하나 이상 골라 주세요",
  // src/app/console/[ws]/settings/tokens/page.tsx:69
  "settings.tokens.lastUsed": "마지막 사용",
  // src/app/console/[ws]/settings/tokens/page.tsx:65
  "settings.tokens.list": "토큰 목록",
  // src/app/console/[ws]/settings/tokens/page.tsx:60
  "settings.tokens.mcp": "MCP 연결",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:22
  "settings.tokens.new": "새 토큰",
  // src/app/console/[ws]/settings/tokens/page.tsx:74 | Number of permissions on a token
  "settings.tokens.permCount": "{count}개",
  // src/app/console/[ws]/settings/tokens/page.tsx:69, src/app/console/[ws]/settings/tokens/TokenCreate.tsx:35
  "settings.tokens.permissions": "권한",
  // src/app/console/[ws]/settings/tokens/page.tsx:76
  "settings.tokens.revoke": "폐기",
  // src/app/console/[ws]/settings/tokens/page.tsx:76
  "settings.tokens.revoked": "폐기됨",
  // src/app/console/[ws]/settings/tokens/TokenCreate.tsx:57
  "settings.tokens.selectedCount": "{total}개 중 {count}개",
  // src/app/console/[ws]/settings/tokens/page.tsx:22 | Placeholder inside the copyable MCP command: --header "Authorization: Bearer <token>"
  "settings.tokens.tokenPlaceholder": "<토큰>",
  // src/app/console/[ws]/settings/tokens/page.tsx:74
  "settings.tokens.unknownPerm": "알 수 없는 권한",
  // src/app/console/[ws]/settings/page.tsx:58, src/app/console/[ws]/settings/theme/page.tsx:33, src/app/console/[ws]/settings/profile/actions.ts:15
  "settings.validation.chooseFile": "파일을 골라 주세요.",
  // src/lib/settings/theme-validate.ts:28 | Theme error list item; {label} is a color name from settings.theme.color.*
  "settings.validation.colorValue": "{label} 값",
  // src/lib/settings/theme-validate.ts:40 | Theme error list item; {weight} is from settings.theme.fontWeight.* (or the raw weight number)
  "settings.validation.fontUrl": "{weight} 서체 주소",
  // src/app/console/[ws]/settings/page.tsx:61, src/app/console/[ws]/settings/theme/page.tsx:36
  "settings.validation.logoSize": "800KB 이하 파일만 올릴 수 있어요.",
  // src/app/console/[ws]/settings/page.tsx:60, src/app/console/[ws]/settings/theme/page.tsx:35
  "settings.validation.logoTypes": "png, svg, jpg, webp 파일만 올릴 수 있어요.",
  // src/lib/settings/theme-validate.ts:34 | Theme error list item; {label} is from settings.theme.radius.*
  "settings.validation.radiusValue": "{label} 모서리",
  // src/app/console/[ws]/settings/theme/page.tsx:19 | Field name inside the theme error list when the saved JSON can't be parsed: 'Check these values: format'
  "settings.validation.themeFormat": "형식",
  // src/app/console/[ws]/settings/page.tsx:64, src/app/console/[ws]/settings/theme/page.tsx:39, src/app/console/[ws]/settings/profile/actions.ts:21
  "settings.validation.uploadFailed": "올리지 못했어요. 다시 시도해 주세요.",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:89
  "settings.webhook.addRow": "줄 추가",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:229, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:230 | Chip next to fixed headers
  "settings.webhook.always": "항상",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:186
  "settings.webhook.basics": "기본",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:233, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:242 | Heading and screen-reader-only label of the body textarea
  "settings.webhook.body": "본문",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:62
  "settings.webhook.bodyKeyValue": "키-값",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:62
  "settings.webhook.bodyRaw": "직접 입력",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:235 | radiogroup aria-label
  "settings.webhook.bodyType": "본문 형식",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:290
  "settings.webhook.colResponse": "응답",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:290
  "settings.webhook.colResult": "결과",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:290
  "settings.webhook.colSentAt": "보낸 때",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:205
  "settings.webhook.contactInfo": "고객 정보",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:82 | aria-label
  "settings.webhook.deleteRow": "줄 삭제",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:181
  "settings.webhook.editTitle": "웹훅 편집",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:60 | Webhook event label
  "settings.webhook.eventMessage": "고객 메시지",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:215
  "settings.webhook.format": "보내는 모양",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:215
  "settings.webhook.formatDesc": "제목, 메시지, 열기 링크",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:234
  "settings.webhook.getNoBody": "GET 은 본문을 보내지 않아요.",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:226
  "settings.webhook.headers": "헤더",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:278
  "settings.webhook.hide": "숨기기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:229
  "settings.webhook.hmacSignature": "HMAC-SHA256 서명",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:206
  "settings.webhook.includeContact": "고객 이름과 연락처를 보내기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:248 | group aria-label
  "settings.webhook.insertVariable": "변수 넣기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:228 | Chip next to the fixed Content-Type header
  "settings.webhook.matchesBodyType": "본문 형식에 맞춤",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:220 | Screen-reader-only label
  "settings.webhook.method": "메서드",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:197 | placeholder
  "settings.webhook.namePlaceholderCustom": "사내 CRM 연동",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:197 | Name placeholder when a preset is chosen; {service} is Slack, Discord, Microsoft Teams or Google Chat
  "settings.webhook.namePlaceholderPreset": "{service} 문의 알림",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:292
  "settings.webhook.noDeliveries": "아직 보낸 알림이 없어요.",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:298
  "settings.webhook.noResponse": "응답 없음",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:230
  "settings.webhook.notificationId": "알림 id",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:268
  "settings.webhook.payloadJson": "보내는 내용(JSON)",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:187, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:188 | Label and radiogroup aria-label
  "settings.webhook.preset": "프리셋",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:19
  "settings.webhook.presetCustom": "직접 설정",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:27
  "settings.webhook.presetSlackText": "{{display.name}} 님이 메시지를 보냈어요 ({{workspace.name}})",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:29 | Link text '[열기]({{url}})' inside the Teams preset JSON copied into the body editor; must match the server preset in src/lib/notify/adapters/webhook.ts
  "settings.webhook.presetTeamsOpen": "열기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:214
  "settings.webhook.presetUrl": "{service} 웹훅 주소",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:260
  "settings.webhook.preview": "미리 보기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:121
  "settings.webhook.previewInvalidJson": "JSON 형식이 올바르지 않아 미리 볼 수 없어요.",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:121 | Fallback preview message for any other validation error
  "settings.webhook.previewNeedUrl": "주소를 입력하면 미리 볼 수 있어요.",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:225
  "settings.webhook.queryParams": "쿼리 파라미터",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:287
  "settings.webhook.recentDeliveries": "최근 전송",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:279
  "settings.webhook.regenerate": "새로 발급",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:211
  "settings.webhook.request": "요청",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:170 | window.confirm text
  "settings.webhook.rotateConfirm": "이전 서명 비밀값은 바로 쓸 수 없게 돼요. 새로 발급할까요?",
  // src/lib/notify/webhook-admin.ts:12 | Sample customer name in the webhook preview payload (placeholder name, like John Doe)
  "settings.webhook.sample.contactName": "홍길동",
  // src/lib/notify/webhook-admin.ts:16 | Sample customer message in the webhook preview payload
  "settings.webhook.sample.line": "안녕하세요, 문의드려요.",
  // src/lib/notify/webhook-admin.ts:16 | Sample notification title in the webhook preview payload; keep the name consistent with settings.webhook.sample.contactName
  "settings.webhook.sample.title": "홍길동 님의 새 메시지 1건",
  // src/lib/notify/webhook-admin.ts:48, src/lib/notify/webhook-admin.ts:60 | Sample widget name in the webhook preview and test payloads
  "settings.webhook.sample.widgetName": "예시 위젯",
  // src/lib/notify/webhook-admin.ts:16 | Sample data in the webhook preview payload
  "settings.webhook.sample.workspaceName": "예시 워크스페이스",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:263 | title tooltip on the disabled Send test button
  "settings.webhook.saveBeforeTest": "저장한 뒤에 시험 보낼 수 있어요",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:64 | Duration like 0.4s in test results and deliveries
  "settings.webhook.seconds": "{seconds}초",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:263
  "settings.webhook.sendTest": "시험 보내기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:198, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:199 | Label and group aria-label
  "settings.webhook.sendWhen": "보낼 때",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:278
  "settings.webhook.show": "보기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:274
  "settings.webhook.signature": "서명",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:43 | Small 'APP' badge next to the bot name in the Slack preview
  "settings.webhook.slackApp": "앱",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:39
  "settings.webhook.slackPreviewAria": "Slack 에서 보이는 모양",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:297
  "settings.webhook.statusFailed": "실패",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:297
  "settings.webhook.statusSent": "보냄",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:211
  "settings.webhook.switchToCustom": "직접 설정으로 바꾸기",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:60, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:296 | Event label for test deliveries in the recent deliveries table
  "settings.webhook.test": "시험",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:163
  "settings.webhook.testFailed": "시험을 보내지 못했어요",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:165 | {status} is the HTTP status, {duration} is settings.webhook.seconds
  "settings.webhook.testHttpError": "{status} 오류 · {duration}",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:163
  "settings.webhook.testInvalidJson": "JSON 형식이 올바르지 않아 보내지 않았어요",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:165
  "settings.webhook.testNoConnection": "받는 주소에 연결하지 못했어요",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:222 | Screen-reader-only label
  "settings.webhook.url": "주소",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:75, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:81 | Key-value table column header and aria-label
  "settings.webhook.value": "값",
  // src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:249
  "settings.webhook.variables": "변수",
  // src/app/console/[ws]/settings/widgets/page.tsx:88, src/app/console/[ws]/settings/widgets/page.tsx:153
  "settings.widgets.add": "위젯 추가",
  // src/app/console/[ws]/settings/widgets/page.tsx:116, src/app/console/[ws]/settings/widgets/page.tsx:156
  "settings.widgets.allowedDomains": "허용 도메인",
  // src/app/console/[ws]/settings/widgets/page.tsx:139 | Last line of the code sample shown in the Node example block; only the word 브라우저 needs translating
  "settings.widgets.codeBrowserComment": "// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })",
  // src/app/console/[ws]/settings/widgets/page.tsx:107
  "settings.widgets.copyCode": "코드 복사",
  // src/app/console/[ws]/settings/widgets/page.tsx:97 | Shown after the widget key: '{key} · {count} domains'
  "settings.widgets.domainCount": "도메인 {count}개",
  // src/app/console/[ws]/settings/widgets/page.tsx:100
  "settings.widgets.empty": "아직 위젯이 없어요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:80
  "settings.widgets.errorDuplicate": "같은 키가 이미 있어요. 다른 키를 입력해 주세요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:80
  "settings.widgets.errorJson": "테마 덮어쓰기를 JSON 객체로 입력해 주세요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:80
  "settings.widgets.errorKey": "키와 이름을 확인해 주세요. 키는 영문 소문자, 숫자, 하이픈으로 2~40자예요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:131 | Section about HMAC identity verification for sites where visitors are logged in
  "settings.widgets.identityTitle": "로그인 사이트 연결",
  // src/app/console/[ws]/settings/widgets/page.tsx:107
  "settings.widgets.installCode": "설치 코드",
  // src/app/console/[ws]/settings/widgets/page.tsx:154, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:75, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:80 | Widget key field; also the key column header and aria-label in webhook key-value tables
  "settings.widgets.key": "키",
  // src/app/console/[ws]/settings/widgets/page.tsx:94 | nav aria-label
  "settings.widgets.listLabel": "위젯 목록",
  // src/app/console/[ws]/settings/widgets/page.tsx:155 | placeholder
  "settings.widgets.namePlaceholder": "새 사이트",
  // src/app/console/[ws]/settings/widgets/page.tsx:138
  "settings.widgets.nodeExample": "Node 서버 예시",
  // src/app/console/[ws]/settings/widgets/page.tsx:109 | Followed by the URL link
  "settings.widgets.pageUrl": "위젯 화면 주소",
  "settings.widgets.contactPage": "문의 페이지",
  "settings.widgets.contactPageLive": "공개 중",
  "settings.widgets.slugLabel": "주소",
  "settings.widgets.qr": "QR 코드",
  "settings.widgets.qrAlt": "{url} 로 가는 QR 코드",
  "settings.widgets.qrSave": "QR 이미지 저장",
  "settings.widgets.appLabel": "quiry 앱",
  "settings.widgets.appListed": "quiry 앱 문의함에 표시",
  "settings.widgets.pagePreview": "휴대폰 화면 미리 보기",
  "settings.widgets.slugTaken": "이미 쓰는 주소예요. 다른 주소를 입력해 주세요.",
  "settings.widgets.slugBad": "영문 소문자, 숫자, 하이픈으로 3자 이상 40자 이하로 입력해 주세요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:144
  "settings.widgets.faqTitle": "자주 묻는 질문",
  "settings.widgets.faqAdd": "질문 추가",
  "settings.widgets.faqLimit": "{n}개까지 넣을 수 있어요",
  "settings.widgets.faqEmpty": "아직 등록한 질문이 없어요.",
  "settings.widgets.faqReorder": "{n}번 질문 순서 바꾸기",
  "settings.widgets.faqQuestion": "질문",
  "settings.widgets.faqAnswer": "답변",
  "settings.widgets.faqCollapse": "접기",
  "settings.widgets.faqUntitled": "제목 없는 질문",
  "settings.widgets.faqSaveFailed": "저장하지 못했어요. 질문과 답변 글자 수를 확인해 주세요.",
  "settings.widgets.rotateHint": "재발급하면 기존 서명은 바로 무효가 돼요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:143
  "settings.widgets.rotateSecret": "비밀값 재발급",
  // src/app/console/[ws]/settings/widgets/page.tsx:79
  "settings.widgets.secretRotated": "서명 비밀값을 재발급했어요. 사이트 서버의 비밀값도 바꿔 주세요.",
  // src/app/console/[ws]/settings/widgets/page.tsx:132, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:275, src/app/console/[ws]/settings/notifications/webhooks/WebhookForm.tsx:277 | Also the webhook signing secret label and its aria-label
  "settings.widgets.signingSecret": "서명 비밀값",
  // src/app/console/[ws]/settings/widgets/page.tsx:121
  "settings.widgets.themeOverride": "테마 덮어쓰기",
  // ---- mail ----
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts, src/app/console/[ws]/settings/members/page.tsx:61, 70, 52 | member (operator). Value when there is no assignee (notification mail) or no permission group (invite mail).
  "mail.common.none": "없음",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:46, 50 | customer (polite). Primary button. Plain-text version reuses it as '<label>: {url}'.
  "mail.customerReply.button": "대화 이어가기",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:47, 50 | customer (polite). Footer note; also last paragraph of the plain-text version.
  "mail.customerReply.footNote": "{site}에서 남긴 문의에 답변이 와서 보내 드려요. 이 메일에 바로 답장하면 전달되지 않아요.",
  // src/lib/notify/adapters/email.ts:45 | customer (polite). Card footer hint next to the site favicon; {site} is a host name.
  "mail.customerReply.hint": "{site} 문의",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:40, 50 | customer (polite). Shown under the last 3 reply bubbles when more replies exist.
  "mail.customerReply.more": "외 {count}개",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:42, 50 | customer (polite). Footer link (signed unsubscribe link). Plain-text version reuses it as '<label>: {url}'.
  "mail.customerReply.muteLink": "이 주소로 오는 답변 메일 끄기",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:41, 50 | customer (polite). {question} is the customer's first message (user content, do not translate).
  "mail.customerReply.myQuestion": "내 문의: {question}",
  // src/lib/notify/adapters/email.ts:37 | customer (polite). Subject of the reply notification email.
  "mail.customerReply.subject": "{workspace}에서 답변이 왔어요",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:44, 50 | customer (polite). Mail heading (h1 and <title>) and first line of the plain-text version.
  "mail.customerReply.title": "문의에 답변이 왔어요",
  // src/lib/mail.ts:11 | operator/dev only. Thrown error; email adapter stores it in deliveries.last_error (not rendered in UI today). Verify code / invite paths surface it as a 500.
  "mail.error.noApiKey": "RESEND_API_KEY 가 없습니다",
  // src/lib/mail.ts:24 | operator/dev only. {detail} is the raw Resend response body (do not translate). Stored in deliveries.last_error; not rendered in UI today.
  "mail.error.sendFailed": "메일 발송 실패 {status}: {detail}",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 61 | invitee (future member). Body paragraph (HTML and plain text).
  "mail.invite.body": "{inviter} 님이 초대했어요. 이 이메일 주소로 로그인하면 바로 참여돼요.",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 62 | invitee. Primary button. Plain-text version reuses it as '<label>: {url}'.
  "mail.invite.button": "로그인하고 참여하기",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 61 | invitee. Facts table label; value is a ko-KR formatted date (month long + day), needs locale-aware formatting.
  "mail.invite.fact.expires": "만료",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 61 | invitee. Facts table label; value is a comma list of group names (user content) or mail.common.none.
  "mail.invite.fact.groups": "권한 그룹",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx, src/lib/settings/index.ts:58, 61, 33
  "mail.invite.fact.workspace": "워크스페이스",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 63 | invitee. Footer note; also last line of the plain-text version.
  "mail.invite.footNote": "초대를 받을 사람이 아니라면 이 메일은 무시해 주세요.",
  // src/app/console/[ws]/settings/members/page.tsx:62 | invitee. Card footer hint; {date} is the expiry date (ko-KR format today).
  "mail.invite.hint": "{date}까지",
  // src/app/console/[ws]/settings/members/page.tsx:60 | invitee. Hidden preheader.
  "mail.invite.preheader": "문의 콘솔에 참여해 주세요. 초대는 14일 뒤 만료돼요.",
  // src/app/console/[ws]/settings/members/page.tsx:57 | invitee (future member). Subject. {inviter} = inviter name or email.
  "mail.invite.subject": "{inviter} 님이 {workspace}에 초대했어요",
  // src/app/console/[ws]/settings/members/page.tsx, src/app/console/[ws]/settings/members/page.tsx:58, 60 | invitee (future member). Heading and plain-text first line.
  "mail.invite.title": "{workspace} 문의 콘솔에 초대받았어요",
  "mail.contactLimit.subject": "{workspace}의 고객 연락처가 Free 한도 1,000명에 도달했어요",
  "mail.contactLimit.title": "고객 연락처가 1,000명에 도달했어요",
  "mail.contactLimit.preheader": "새 고객은 더 등록되지 않아요. 기존 고객의 문의는 계속 받아요.",
  "mail.contactLimit.body": "Free 플랜은 고객 연락처를 1,000명까지 쌓아요. 이제 처음 문의하는 새 고객은 등록되지 않고, 이미 등록된 고객과 기존 대화는 그대로 유지돼요. 한도를 늘리려면 프루퍼에 문의해 주세요.",
  "mail.contactLimit.button": "콘솔 열기",
  "mail.contactLimit.footNote": "이 메일은 워크스페이스 소유자에게 한 번만 보내요.",
  "console.plan.contactLimitTitle": "고객 연락처가 Free 한도 1,000명에 도달했어요",
  "console.plan.contactLimitBody": "새로 문의하는 고객은 등록되지 않아요. 기존 고객과 대화는 그대로예요. 한도를 늘리려면 프루퍼에 문의해 주세요.",
  // scripts/auth-mail-templates.ts | member. Supabase Auth mail (login link, first sign-in confirm). {email} is a Go template value.
  "mail.auth.login.subject": "quiry 로그인 링크",
  "mail.auth.login.preheader": "버튼을 누르면 바로 콘솔이 열려요. 15분 동안 쓸 수 있어요.",
  "mail.auth.login.title": "quiry 콘솔에 로그인하세요",
  "mail.auth.login.lead": "{email}로 로그인을 요청했어요. 아래 버튼을 누르면 바로 콘솔이 열려요. 로그인을 요청한 브라우저에서 눌러 주세요.",
  "mail.auth.login.hint": "15분 동안 쓸 수 있어요",
  "mail.auth.login.button": "로그인",
  "mail.auth.login.footNote": "로그인을 요청하지 않았다면 이 메일은 무시해 주세요. 링크를 다른 사람에게 보내지 마세요.",
  // scripts/auth-mail-templates.ts | member. Supabase Auth mail sent to the new address after an email change.
  "mail.auth.change.subject": "quiry 이메일 주소를 확인해 주세요",
  "mail.auth.change.preheader": "확인하면 로그인과 알림에 이 주소를 써요.",
  "mail.auth.change.title": "새 이메일 주소를 확인해 주세요",
  "mail.auth.change.lead": "quiry 계정의 이메일을 {email}에서 {newEmail}로 바꾸려고 해요. 확인하면 로그인과 알림 메일에 새 주소를 써요.",
  "mail.auth.change.hint": "확인 전까지는 지금 주소를 그대로 써요",
  "mail.auth.change.button": "새 주소 확인",
  "mail.auth.change.footNote": "바꾸려고 한 적이 없다면 이 메일은 무시해 주세요. 주소는 바뀌지 않아요.",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/webhook.ts:53, 45
  "mail.member.customerFallback": "고객",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:61, 70 | member (operator). Facts table label.
  "mail.member.fact.assignee": "담당자",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:60, 70 | member (operator). Facts table label.
  "mail.member.fact.contact": "연락처",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:59, 70 | member (operator). Facts table label. Plain-text version uses '<label>: <value>'.
  "mail.member.fact.site": "사이트",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:59, 70 | member (operator). Facts table label (page path where the conversation started).
  "mail.member.fact.startPage": "시작 페이지",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:60, 70 | member (operator). Contact email status after the address.
  "mail.member.fact.unverified": "확인 전",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:60, 70 | member (operator). Contact email status after the address.
  "mail.member.fact.verified": "확인됨",
  // src/lib/notify/adapters/email.ts:67 | member (operator). Footer note.
  "mail.member.footNote": "{workspace} 받은 문의의 새 문의와 고객 메시지를 이메일로 받고 있어요.",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:66, 70 | member (operator). Primary button. Plain-text version reuses it as '<label>: {url}'.
  "mail.member.replyButton": "답장하기",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:68, 70 | member (operator). Footer link to settings/notifications. Plain-text version reuses it as '<label>: {url}'.
  "mail.member.settingsLink": "내 알림 설정",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts:65, 66 | member (operator). Header right label and card footer hint.
  "mail.memberNewConversation.inbox": "받은 문의",
  // src/lib/notify/adapters/email.ts:56
  "mail.memberNewConversation.subject": "새 문의: {name} · {site}",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts, src/lib/notify/adapters/webhook.ts:65, 70, 63
  "mail.memberNewConversation.title": "{name} 님이 새로 문의했어요",
  // src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts, src/lib/notify/adapters/email.ts, src/lib/notify/adapters/webhook.ts:56, 65, 70, 63 | member (operator). Email subject + heading for follow-up customer messages; also the Slack preset message text (built as '{name} ' + '님이 메시지를 보냈어요').
  "mail.memberNewMessage.title": "{name} 님이 메시지를 보냈어요",
  // src/app/api/mail/off/route.ts:15 | customer (polite). Unsubscribe page success. Note: it actually turns off all email notifications for that address, not one conversation.
  "mail.mute.done": "이 주소로 오는 답변 메일을 껐어요",
  // src/app/api/mail/off/route.ts:12 | customer (polite). HTML page shown after clicking the unsubscribe link (page has lang="ko" hardcoded).
  "mail.mute.invalidLink": "링크가 올바르지 않거나 만료됐어요.",
  // src/app/api/mail/off/route.ts:14 | customer (polite). Unsubscribe page, DB error.
  "mail.mute.retry": "잠시 뒤 다시 시도해 주세요.",
  // src/lib/mail.ts:16
  "mail.shell.fromName": "프루퍼",
  // src/lib/mail.ts, src/lib/notify/adapters/email.ts, src/lib/widget.ts:59, 48, 92
  "mail.shell.sentBy": "{brand}로 보냄",
  // src/lib/widget.ts:91 | customer (polite). aria-label on the digit table (screen readers).
  "mail.verifyCode.ariaLabel": "확인 코드 {code}",
  // src/lib/widget.ts, src/lib/widget.ts:88, 92 | customer (polite). Footer note; also last line of the plain-text version.
  "mail.verifyCode.footNote": "요청하지 않았다면 이 메일은 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.",
  // src/lib/widget.ts, src/lib/widget.ts:88, 91 | customer (polite). Body line under the code (HTML and plain text).
  "mail.verifyCode.instruction": "문의 창에 입력해 주세요. 10분 동안 쓸 수 있어요.",
  // src/lib/widget.ts:90 | customer (polite). Hidden preheader.
  "mail.verifyCode.preheader": "10분 안에 입력해 주세요.",
  // src/lib/widget.ts:87 | customer (polite). Subject of the email verification code mail.
  "mail.verifyCode.subject": "{workspace} 확인 코드 {code}",
  // src/lib/widget.ts:88 | customer (polite). First line of the plain-text version.
  "mail.verifyCode.textCode": "확인 코드: {code}",
  // src/lib/widget.ts:90 | customer (polite). Mail heading and <title>.
  "mail.verifyCode.title": "확인 코드",
  // ---- sms ----
  // src/lib/notify/adapters/sms.ts:109 | customer (polite). Reply notification SMS. 90-byte single-SMS budget (EUC-KR: Hangul 2 bytes, ASCII 1); workspace name is cut to 10 chars when over.
  "sms.customerReply.body": "[{workspace}] 문의에 답변이 왔어요.\n{url}",
  // src/lib/notify/adapters/sms.ts:113 | customer (polite). Verification code SMS. Kept short to fit the 90-byte budget (about 81 bytes plus workspace name of up to 10 chars).
  "sms.verifyCode.body": "[{workspace}] 확인 코드 {code}\n10분 안에 입력해 주세요. 다른 사람에게 알려 주지 마세요.",
  // ---- notify ----
  // src/lib/notify/adapters/email.ts:16 | member. Adapter.label; not rendered anywhere today.
  "notify.adapter.email": "메일",
  // src/lib/notify/adapters/sms.ts:87 | member. Adapter.label; not rendered anywhere today.
  "notify.adapter.sms": "문자 (준비 중)",
  // src/lib/notify/adapters/web_push.ts:133 | member. Adapter.label; not rendered anywhere today.
  "notify.adapter.webPush": "웹 푸시",
  // src/lib/notify/adapters/webhook.ts, src/lib/notify/webhook-admin.ts:148, 37 | member. Adapter.label (not rendered) and default name saved for a new webhook when the name is empty (stored in DB, then shown in settings).
  "notify.adapter.webhook": "웹훅",
  // supabase/migrations/20261129000000_adapter_default_names.sql, supabase/migrations/20261129000000_adapter_default_names.sql:5, 16 | member. Seeded DB value channel_adapters.name (SQL migration); shown in settings. Needs display-time mapping, DB rows stay Korean.
  "notify.adapterName.customerEmail": "고객 이메일 알림",
  // supabase/migrations/20261129000000_adapter_default_names.sql, supabase/migrations/20261129000000_adapter_default_names.sql:6, 17 | member. Seeded DB value channel_adapters.name; needs display-time mapping.
  "notify.adapterName.customerSms": "고객 문자 알림",
  // supabase/migrations/20261129000000_adapter_default_names.sql, supabase/migrations/20261129000000_adapter_default_names.sql:8, 19 | member. Seeded DB value channel_adapters.name; needs display-time mapping.
  "notify.adapterName.memberBrowser": "멤버 브라우저 알림",
  // supabase/migrations/20261129000000_adapter_default_names.sql, supabase/migrations/20261129000000_adapter_default_names.sql:7, 18 | member. Seeded DB value channel_adapters.name; needs display-time mapping.
  "notify.adapterName.memberEmail": "멤버 이메일 알림",
  // src/lib/notify/contact.ts:140 | customer (polite). Stored as payload.title for customer notifications; not shown by the current email/SMS templates but available to future channels.
  "notify.contact.title": "{workspace} 답변 {count}건",
  // src/lib/notify/core.ts, src/lib/notify/adapters/webhook.ts, src/lib/console-data.ts:128, 45, 40 | member. Customer label when no name; used in notification titles, mail subjects, webhook {{display.name}} (when contact info is included) and console lists.
  "notify.contact.unnamed": "이름 없는 고객",
  // src/lib/notify/operator.ts:218 | member (operator). Body line when a conversation opened without a customer message yet (web push body, webhook {{lines}}, member mail bubble).
  "notify.operator.fallbackLine": "새 문의가 왔어요",
  "limit.contacts.title": "고객 연락처 1,000명이 찼어요",
  "limit.contacts.body": "그 뒤로 온 새 고객 {n}명의 문의도 빠짐없이 받아 두었어요. Partner로 바꾸면 바로 열어 보고 답장할 수 있어요.",
  "limit.benefit1": "워크스페이스, 고객 연락처 제한 없음",
  "limit.benefit2": "위젯과 알림 메일의 quiry 표시 끄기",
  "limit.benefit3": "문자 알림",
  "limit.benefit4": "데이터 한 번에 내려받기",
  "limit.contacts.cta": "Partner 도입 문의",
  "limit.later": "나중에 할게요",
  "limit.close": "닫기",
  "limit.contacts.noteInbox": "잠긴 문의도 데이터 내보내기에는 들어가요.",
  "limit.contacts.noteContacts": "잠긴 고객도 데이터 내보내기에는 들어가요.",
  "limit.workspace.title": "Free는 워크스페이스 1개까지예요",
  "limit.workspace.body": "새 워크스페이스를 만들려면 Partner로 바꿔 주세요. 지금 쓰는 워크스페이스와 초대받은 워크스페이스는 그대로 쓸 수 있어요.",
  "limit.lockedName": "새 고객",
  "limit.lockedConv": "Partner에서 열 수 있는 문의예요",
  "limit.lockedContact": "Partner에서 열 수 있는 고객이에요",
  "limit.lockedConvLabel": "잠긴 문의, Partner에서 열 수 있어요",
  "limit.lockedContactLabel": "잠긴 고객, Partner에서 열 수 있어요",
  "notify.operator.titleLocked": "새 문의가 왔어요(잠김)",
  "notify.operator.lockedLine": "Partner에서 열 수 있는 문의예요. 콘솔에서 확인해 주세요.",
  // src/lib/notify/adapters/email.ts, src/lib/notify/operator.ts, src/lib/notify/operator.ts:56, 238, 258
  "notify.operator.titleNewConversation": "새 문의: {name}",
  // src/lib/notify/operator.ts, src/lib/notify/operator.ts:238, 258 | member (operator). Notification title for follow-up messages: web push title and webhook {{title}} (Discord/Teams/Google Chat/custom presets).
  "notify.operator.titleNewMessages": "{name} 님의 새 메시지 {count}건",
  // src/lib/notify/subscriptions.ts:7 | member. Notification type checkbox label in settings/notifications.
  "notify.type.conversationOpened": "새 문의",
  // src/lib/notify/subscriptions.ts:8 | member. Notification type checkbox label in settings/notifications.
  "notify.type.messageFromContact": "고객의 새 메시지",
  // ---- webhook ----
  // src/lib/notify/webhook-admin.ts, src/lib/notify/webhook-admin.ts:22, 56 | member. Webhook save/preview/test error.
  "webhook.error.checkSettings": "웹훅 설정을 확인해 주세요.",
  // src/lib/notify/webhook-admin.ts:22 | member. Returned by the webhook save/preview server action and shown in the webhook form (same text also hardcoded in WebhookForm.tsx:121).
  "webhook.error.headerNewline": "헤더에 줄바꿈을 넣을 수 없어요.",
  // src/lib/notify/webhook-admin.ts:25 | member. Webhook save/preview error.
  "webhook.error.httpsOnly": "https:// 로 시작하는 주소를 입력해 주세요.",
  // src/lib/notify/webhook-admin.ts:12
  "webhook.sample.contactName": "홍길동",
  // src/lib/notify/webhook-admin.ts:16 | member. Sample {{lines}} in preview/test payloads.
  "webhook.sample.line": "안녕하세요, 문의드려요.",
  // src/lib/notify/webhook-admin.ts:16 | member. Sample {{title}}; should be built from notify.operator.titleNewMessages (count 1) + webhook.sample.contactName.
  "webhook.sample.title": "홍길동 님의 새 메시지 1건",
  // src/lib/notify/webhook-admin.ts, src/lib/notify/webhook-admin.ts:48, 60 | member. Sample {{widget.name}} in preview/test payloads.
  "webhook.sample.widgetName": "예시 위젯",
  // src/lib/notify/webhook-admin.ts:16 | member. Sample {{workspace.name}} in preview/test payloads.
  "webhook.sample.workspaceName": "예시 워크스페이스",
  // src/lib/notify/adapters/webhook.ts:78 | member (Teams channel). Markdown link text '[열기]({url})' in the Teams preset message.
  "webhook.teams.openLink": "열기",
  // ---- api ----
  // ---- mcp ----
  // src/app/api/mcp/route.ts:100 | MCP client. Tool description.
  "mcp.addNote.description": "고객에게 보이지 않는 내부 메모를 남긴다. attachments 로 upload_attachment(kind=note) 파일을 붙일 수 있다.",
  // src/app/api/mcp/route.ts:99 | MCP client. Tool title (add_note).
  "mcp.addNote.title": "내부 메모",
  // src/app/api/mcp/route.ts:123 | MCP client. Tool description.
  "mcp.assign.description": "담당자를 멤버 계정 id 또는 이메일로 지정. 둘 다 없으면 담당자를 비운다.",
  // src/app/api/mcp/route.ts:132 | MCP client. Tool error text.
  "mcp.assign.memberNotFound": "그 이메일의 멤버가 없습니다",
  // src/app/api/mcp/route.ts:122 | MCP client. Tool title (assign). Same Korean as CRM activity '담당자 지정' but different English (verb vs past event), so kept separate.
  "mcp.assign.title": "담당자 지정",
  // src/app/api/mcp/route.ts:24 | MCP client (member's AI tool). Tool error text; {permission} is a permission key like conversation.read.all.
  "mcp.error.permissionDenied": "이 토큰에 {permission} 권한이 없습니다",
  // src/lib/mcp/export.ts | MCP client. Tool title (export_workspace).
  "mcp.exportWorkspace.title": "워크스페이스 내보내기",
  // src/lib/mcp/export.ts | MCP client. Tool description; {cap} is a character count.
  "mcp.exportWorkspace.description": "워크스페이스의 고객, 연락처, 문의, 메시지를 콘솔과 같은 조각으로 내보냅니다. 한 번에 한 조각이고 part, total_parts, next_cursor 를 돌려줍니다. next_cursor 가 null 이 될 때까지 그 값을 cursor 로 넘겨 이어 받습니다. Free 는 하루 한 번만 시작할 수 있고 시작한 내보내기는 24시간 안에 이어 받을 수 있습니다. 처리 기록이 남습니다.",
  // src/lib/mcp/export.ts | MCP client. Tool title (export_contacts_csv).
  "mcp.exportContactsCsv.title": "고객 CSV 내보내기",
  // src/lib/mcp/export.ts | MCP client. Tool description; {cap} is a character count.
  "mcp.exportContactsCsv.description": "고객 목록을 CSV 로 내보냅니다. 횟수 제한은 없습니다. 응답은 {cap}자까지이고 넘으면 고객 줄 단위로 조각이 나뉘며, 뒤에 붙는 안내의 cursor 로 이어 받습니다. 처리 기록이 남습니다.",
  // src/lib/mcp/export.ts | MCP client. Note after a truncated CSV; {cap} chars, {total} customers.
  "mcp.exportWorkspace.param.cursor": "이어 받을 조각의 cursor. 처음 시작할 때는 생략합니다.",
  "mcp.exportContactsCsv.param.cursor": "이어 받을 시작 위치. 안내에 적힌 값을 그대로 넘깁니다.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.dailyLimit": "export_daily_limit: 오늘은 이미 전체 내보내기를 시작했어요. 시작한 내보내기는 24시간 안에 이어 받을 수 있어요. 이어 받을 cursor: {cursor}",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.allReceived": "(모두 받았어요)",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.cursorInvalid": "cursor 를 확인할 수 없어요. 처음 받은 next_cursor 를 그대로 써 주세요.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.expired": "내보내기를 시작한 지 24시간이 지났어요. 새로 시작해 주세요.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.order": "앞 조각을 먼저 받아 주세요.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.busy": "같은 내보내기의 다른 조각을 받는 중이에요. 끝난 뒤 다시 요청해 주세요.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.past_end": "더 받을 조각이 없어요.",
  // src/lib/mcp/export.ts | MCP client. Export text shared with the console.
  "export.csvNext": "다음 고객 줄부터 이어 받으려면 cursor {end} 를 넘겨 주세요. 전체 고객은 {total}명이에요.",
  // src/lib/mcp/export.ts | MCP client. Tool title (set_presence).
  "mcp.setPresence.title": "대화 보는 중 표시",
  // src/lib/mcp/export.ts | MCP client. Tool description.
  "mcp.setPresence.description": "내가 이 문의를 보고 있다고 표시합니다. 20초마다 다시 부르지 않으면 사라집니다. 이 사이에 고객 답장 알림이 늦춰집니다.",
  // src/lib/mcp/export.ts | MCP client. Tool title (clear_presence).
  "mcp.clearPresence.title": "대화 보는 중 표시 해제",
  // src/lib/mcp/export.ts | MCP client. Tool description.
  "mcp.clearPresence.description": "이 문의를 보고 있다는 표시를 지웁니다.",
  // src/lib/mcp/notifications.ts | MCP client. Notification tool titles, descriptions and parameter text.
  "mcp.listNotificationSettings.title": "알림 설정 보기",
  "mcp.listNotificationSettings.description": "알림 규칙, 채널(웹훅 시크릿은 숨김), 토큰 소유 계정의 내 구독을 봅니다.",
  "mcp.saveNotificationRules.title": "알림 규칙 저장",
  "mcp.saveNotificationRules.description": "워크스페이스 기본 알림 규칙을 저장합니다. 빼면 지금 값을 유지합니다.",
  "mcp.setAdapterEnabled.title": "채널 켜기와 끄기",
  "mcp.setAdapterEnabled.description": "알림 채널을 켜거나 끕니다.",
  "mcp.addWebhook.title": "웹훅 추가",
  "mcp.addWebhook.description": "웹훅 채널을 추가합니다. https:// 주소만 되고 내부망 주소는 막습니다.",
  "mcp.updateWebhookUrl.title": "웹훅 주소 변경",
  "mcp.updateWebhookUrl.description": "웹훅 주소를 바꿉니다.",
  "mcp.saveWebhookConfig.title": "웹훅 설정 저장",
  "mcp.saveWebhookConfig.description": "웹훅을 전체 설정으로 만들거나 고칩니다.",
  "mcp.deleteWebhook.title": "웹훅 삭제",
  "mcp.deleteWebhook.description": "웹훅 채널을 지웁니다.",
  "mcp.previewWebhook.title": "웹훅 미리보기",
  "mcp.previewWebhook.description": "예시 데이터로 만든 요청을 보여 줍니다. 보내지 않습니다.",
  "mcp.testWebhook.title": "웹훅 시험 발송",
  "mcp.testWebhook.description": "웹훅에 시험 요청을 한 번 보내고 전송 기록을 남깁니다.",
  "mcp.listWebhookDeliveries.title": "웹훅 전송 기록",
  "mcp.listWebhookDeliveries.description": "웹훅의 최근 전송 20건을 봅니다.",
  "mcp.revealWebhookSecret.title": "웹훅 시크릿 보기",
  "mcp.revealWebhookSecret.description": "웹훅 서명 시크릿을 돌려줍니다. 감사 기록이 남습니다.",
  "mcp.rotateWebhookSecret.title": "웹훅 시크릿 재발급",
  "mcp.rotateWebhookSecret.description": "새 시크릿을 발급합니다. 이전 값은 쓸 수 없습니다. 감사 기록이 남습니다.",
  "mcp.setNotifySites.title": "알림 받을 사이트 선택",
  "mcp.setNotifySites.description": "토큰 소유 계정이 알림을 받을 사이트를 정합니다.",
  "mcp.saveEmailSubscription.title": "이메일 구독 저장",
  "mcp.saveEmailSubscription.description": "토큰 소유 계정 본인의 이메일 알림 구독을 저장합니다.",
  "mcp.updateSubscription.title": "구독 수정",
  "mcp.updateSubscription.description": "내 구독의 알림 종류와 켜기 상태를 바꿉니다.",
  "mcp.removeSubscription.title": "구독 삭제",
  "mcp.removeSubscription.description": "내 구독 하나를 지웁니다.",
  "mcp.sendTestNotification.title": "시험 알림 보내기",
  "mcp.sendTestNotification.description": "내 켜진 구독 전부로 시험 알림을 보냅니다.",
  "mcp.webhook.param.config": "웹훅 설정 객체(url, method, headers, body 등)",
  // src/lib/mcp/account.ts | MCP client. Account, token and profile tool titles, descriptions and error text.
  "mcp.listApiTokens.title": "API 토큰 목록",
  "mcp.listApiTokens.description": "워크스페이스 API 토큰을 봅니다. 토큰 값과 해시는 보이지 않습니다.",
  "mcp.createApiToken.title": "API 토큰 발급",
  "mcp.createApiToken.description": "API 토큰을 발급합니다. 권한 키는 이 토큰이 가진 키의 부분집합이어야 하고 api_token.manage 와 workspace.delete 는 줄 수 없습니다. 토큰 값은 이 응답에서만 보입니다.",
  "mcp.revokeApiToken.title": "API 토큰 폐기",
  "mcp.revokeApiToken.description": "API 토큰을 폐기합니다. 지금 쓰는 토큰은 자기 자신을 폐기할 수 없습니다.",
  "mcp.listOauthClients.title": "OAuth 클라이언트 목록",
  "mcp.listOauthClients.description": "사전 등록한 OAuth 클라이언트를 봅니다. 시크릿은 보이지 않습니다.",
  "mcp.createOauthClient.title": "OAuth 클라이언트 발급",
  "mcp.createOauthClient.description": "OAuth 클라이언트를 등록합니다. 권한은 동의 화면에서 멤버가 고릅니다. 시크릿은 이 응답에서만 보입니다.",
  "mcp.revokeOauthClient.title": "OAuth 클라이언트 폐기",
  "mcp.revokeOauthClient.description": "클라이언트와 그 클라이언트의 토큰을 모두 폐기합니다. 지금 쓰는 토큰의 클라이언트는 폐기할 수 없습니다.",
  "mcp.listConnectedApps.title": "연결된 앱 목록",
  "mcp.listConnectedApps.description": "OAuth 로 연결된 앱을 봅니다.",
  "mcp.revokeConnectedApp.title": "연결된 앱 해제",
  "mcp.revokeConnectedApp.description": "연결된 앱 토큰 하나를 폐기합니다. 지금 쓰는 토큰은 해제할 수 없습니다.",
  "mcp.getMyProfile.title": "내 프로필",
  "mcp.getMyProfile.description": "토큰 소유 계정의 프로필을 봅니다.",
  "mcp.uploadAvatar.title": "아바타 사진 올리기",
  "mcp.uploadAvatar.description": "프로필 사진을 올립니다(png, jpeg, webp, 2MB 이하, base64). 돌려받은 url 을 save_my_profile 의 photo 로 넘겨야 붙습니다.",
  "mcp.saveMyProfile.title": "내 프로필 저장",
  "mcp.saveMyProfile.description": "토큰 소유 계정의 이름, 아바타 그림과 색, 언어, 사진을 저장합니다.",
  "mcp.subscribeWebPush.title": "웹 푸시 구독",
  "mcp.subscribeWebPush.description": "브라우저 PushSubscription 객체를 등록합니다. 한계: MCP 클라이언트가 직접 만들 수 없고 브라우저 PushManager 에서 받은 값을 넘기는 용도입니다.",
  "mcp.unsubscribeWebPush.title": "웹 푸시 구독 해제",
  "mcp.unsubscribeWebPush.description": "이 endpoint 의 웹 푸시 구독을 지웁니다.",
  "mcp.deleteMyAccount.title": "내 계정 탈퇴",
  "mcp.deleteMyAccount.description": "토큰 소유 계정의 탈퇴를 예약하고 30일 뒤 지웁니다. confirm_email 이 계정 이메일과 같아야 하고 워크스페이스를 소유한 계정은 거부됩니다. 사람이 분명히 확인한 뒤에만 부르세요.",
  "mcp.error.mintForbidden": "MCP 로는 줄 수 없는 권한입니다: {permissions}",
  "mcp.error.mintExceeds": "이 토큰에 없는 권한이라 줄 수 없습니다: {permissions}",
  "mcp.error.selfRevoke": "토큰은 자기 자신을 폐기할 수 없습니다. 다른 토큰이나 콘솔을 쓰세요.",
  "mcp.error.confirmEmail": "confirm_email 이 계정 이메일과 다릅니다. 아무것도 지우지 않았습니다.",
  "mcp.error.ownerBlocked": "이 계정이 소유한 워크스페이스가 있습니다: {workspaces}. 먼저 넘기거나 삭제하세요. 아무것도 지우지 않았습니다.",
  "mcp.secret.once": "이 값을 지금 저장하세요. 다시 보이지 않습니다.",
  "mcp.uploadAvatar.next": "이 url 을 save_my_profile 의 photo 로 넘기면 적용됩니다.",
  // src/lib/mcp/guard.ts | MCP client. Tool error text for a missing or out-of-scope conversation or customer.
  "mcp.error.notFound": "찾을 수 없습니다",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.updateContact.title": "고객 정보 수정",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.updateContact.description": "고객 이름과 메모를 바꾼다. 넘긴 항목만 바뀌고 null 이나 빈 문자열은 값을 지운다. 수정은 처리 기록에 남는다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.updateContact.nothing": "바꿀 항목이 없습니다. name 이나 memo 를 넘기세요",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.listMergeCandidates.title": "병합 후보 보기",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.listMergeCandidates.description": "이름이나 연락처가 겹쳐 같은 사람일 수 있는 고객을 찾는다. 연락처 원문은 contact.pii.read 권한이 있을 때만 보인다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.mergeContacts.title": "고객 병합",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.mergeContacts.description": "from 고객을 into 고객에 합친다. 되돌릴 수 없어서 confirm 을 true 로 넘겨야 실행되고, 없으면 영향 범위만 알려 준다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.mergeContacts.same": "합칠 두 고객이 같습니다",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.mergeContacts.preview": "합치면 from 고객의 대화와 연락처가 into 고객으로 옮겨지고 되돌릴 수 없습니다. 진행하려면 confirm 을 true 로 다시 호출하세요",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.deleteContact.title": "고객 삭제",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.deleteContact.description": "고객과 그 고객의 연락처, 기기, 대화, 메시지, 알림 기록을 지운다. 되돌릴 수 없어서 confirm 을 true 로 넘겨야 실행되고, 없으면 영향 범위만 알려 준다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.deleteContact.preview": "삭제하면 아래 기록이 모두 지워지고 되돌릴 수 없습니다. 진행하려면 confirm 을 true 로 다시 호출하세요",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.listSavedSearches.title": "저장된 검색 보기",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.listSavedSearches.description": "내가 저장한 고객 검색 목록(최근순, 최대 20개). 저장된 검색은 본인 것만 보인다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.saveSearch.title": "검색 저장",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.saveSearch.description": "고객 목록의 필터와 정렬을 이름과 함께 내 계정에 저장한다. 인자는 search_contacts 와 같고 콘솔 고객 목록에서 그대로 열린다.",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.saveSearch.defaultName": "전체 고객",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.deleteSearch.title": "저장된 검색 삭제",
  // src/lib/mcp/contact-admin.ts | MCP client. Tool text.
  "mcp.deleteSearch.description": "내가 저장한 검색 하나를 지운다. 남이 저장한 검색은 지울 수 없다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.updateWorkspace.description": "워크스페이스 이름과 콘솔 설정 > 기본 값(응대 표시 agent_source, agent_display, agent_avatar, 위젯 언어, 운영 시간, 처리방침 주소)을 바꾼다. 넘긴 항목만 바뀌고 privacy_url 의 null 은 비운다. workspace.settings 권한이 필요하다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.updateWorkspace.title": "워크스페이스 저장",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.setWorkspaceLogo.description": "로고를 올리거나(data_base64 와 content_type) remove 로 뺀다. png, svg, jpg, webp 800KB 이하.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.setWorkspaceLogo.title": "로고 변경",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.deleteWorkspace.description": "워크스페이스 삭제를 예약한다(30일 뒤 파기). confirm_slug 가 워크스페이스 slug 와 같아야 하고 사람이 확인한 뒤에만 부른다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.deleteWorkspace.title": "워크스페이스 삭제",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.inviteMember.description": "이메일로 멤버를 초대한다. group_ids 는 토큰이 가진 권한 안의 그룹만 줄 수 있다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.inviteMember.title": "멤버 초대",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.cancelInvitation.description": "보낸 초대를 취소한다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.cancelInvitation.title": "초대 취소",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.setMemberStatus.description": "멤버를 active(복구), suspended(정지), remove(제거)로 바꾼다. 소유자는 바꿀 수 없다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.setMemberStatus.title": "멤버 상태",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.assignMemberGroups.description": "멤버의 권한 그룹을 통째로 바꾼다. 토큰이 갖지 않은 권한의 그룹은 줄 수 없고, 자기 자신에게 그룹을 더할 수 없다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.assignMemberGroups.title": "역할 배정",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.savePermissionGroup.description": "권한 그룹을 만들거나(id 없음) 고친다. 토큰이 갖지 않은 키는 더할 수 없고, 자기가 속한 그룹의 권한과 사이트 범위는 넓힐 수 없다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.savePermissionGroup.title": "그룹 저장",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool description.
  "mcp.deletePermissionGroup.description": "권한 그룹을 삭제한다.",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool title.
  "mcp.deletePermissionGroup.title": "그룹 삭제",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.cannotGrant": "이 토큰에 없는 {permission} 권한은 남에게 줄 수 없습니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.selfElevation": "자기 자신의 권한을 올리는 변경은 할 수 없습니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.confirmSlug": "confirm_slug 가 워크스페이스 slug 와 같아야 삭제합니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.owner": "워크스페이스 소유자는 바꿀 수 없습니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.invalid": "입력값이 올바르지 않습니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.sitesRequired": "사이트를 고르는 범위에는 사이트가 하나 이상 필요합니다",
  // src/lib/mcp/workspace-settings.ts | MCP client. Tool error text.
  "mcp.error.duplicateName": "같은 이름의 그룹이 이미 있습니다",
  // src/app/api/mcp/route.ts:160 | MCP client. Tool description.
  "mcp.getContact.description": "고객 한 명과 그 고객의 모든 대화(최근순).",
  // src/app/api/mcp/route.ts:166 | MCP client. Tool error text.
  "mcp.getContact.notFound": "고객이 없습니다",
  // src/app/api/mcp/route.ts:159 | MCP client. Tool title (get_contact).
  "mcp.getContact.title": "고객 보기",
  // src/app/api/mcp/route.ts:74 | MCP client. Tool description.
  "mcp.getConversation.description": "대화 하나의 전체 메시지(내부 메모 포함)와 고객. mark_read 가 true 면 토큰 소유자 기준으로 읽음 처리. 열 수 있는 첨부에는 10분짜리 url 이 붙는다.",
  // src/app/api/mcp/route.ts:73 | MCP client. Tool title (get_conversation).
  "mcp.getConversation.title": "대화 보기",
  // src/app/api/mcp/route.ts:51 | MCP client. Tool description read by the AI model.
  "mcp.listConversations.description": "대화 목록. 운영자가 안 읽은 메시지가 있는 대화를 먼저, 그다음 최근 메시지 순.",
  // src/app/api/mcp/route.ts:56 | MCP client. Parameter description.
  "mcp.listConversations.param.since": "ISO 시각. 이 뒤에 메시지가 있었던 대화만",
  // src/lib/mcp/conversations.ts | MCP client. Tool parameter / title / description.
  "mcp.listConversations.param.assignedToMe": "내가 담당한 문의만(true 면 담당자가 토큰 소유 계정인 문의)",
  "mcp.listConversations.param.unassigned": "담당자가 없는 문의만",
  "mcp.listConversations.param.q": "고객 이름 또는 마지막 메시지 미리보기에 포함된 글자(대소문자 무시)",
  "mcp.markRead.title": "읽음 처리",
  "mcp.markRead.description": "문의 하나를 읽음으로 표시한다.",
  // src/app/api/mcp/route.ts:54 | MCP client. Parameter description; widget keys are identifiers, do not translate.
  "mcp.listConversations.param.widget": "위젯 키. 콘솔 위젯 설정에 보이는 키",
  // src/app/api/mcp/route.ts:50 | MCP client. Tool title (list_conversations). Glossary 'Inbox' is the list name; a tool title reads better as a verb phrase.
  "mcp.listConversations.title": "문의 목록",
  // src/app/api/mcp/route.ts:177 | MCP client. Tool description.
  "mcp.listEvents.description": "워크스페이스 이벤트 기록(최근순). type 으로 거를 수 있다.",
  // src/app/api/mcp/route.ts:176 | MCP client. Tool title (list_events).
  "mcp.listEvents.title": "이벤트 기록",
  // src/lib/mcp/sites.ts | MCP client (AI tool). Tool title and description for site management.
  "mcp.listSites.title": "사이트 목록",
  "mcp.listSites.description": "권한 범위 안 사이트와 설정을 나열한다(로그인 연결 비밀 키는 제외).",
  "mcp.update_site_info.title": "사이트 기본 정보 수정",
  "mcp.update_site_info.description": "이름, 파비콘 주소, 위젯 언어, 운영 시간, 처리방침 주소를 바꾼다. 넘긴 항목만 바뀌고 null 은 비운다.",
  "mcp.set_site_agent_display.title": "상담원 표시 방식 수정",
  "mcp.set_site_agent_display.description": "응대자 표시 방식(출처, 이름 표기, 아바타)을 바꾼다.",
  "mcp.set_site_intro.title": "인트로 문구 수정",
  "mcp.set_site_intro.description": "새 대화 소개 카드의 제목과 본문을 바꾼다. null 은 비운다.",
  "mcp.set_site_faq.title": "FAQ 수정",
  "mcp.set_site_faq.description": "사이트 FAQ 전체를 교체한다(최대 5개, 질문 60자, 답변 500자).",
  "mcp.set_site_app_visibility.title": "앱 노출 수정",
  "mcp.set_site_app_visibility.description": "quiry 앱 문의함에 이 사이트를 보일지 정한다.",
  "mcp.set_site_origins.title": "허용 도메인 수정",
  "mcp.set_site_origins.description": "위젯을 설치할 수 있는 origin 목록을 교체한다(최대 30개, 형식에 맞지 않는 항목은 버린다).",
  "mcp.set_site_page.title": "문의 페이지 주소 수정",
  "mcp.set_site_page.description": "문의 페이지 주소(page_slug, 비우면 그대로)와 앱 문의함 표시를 바꾼다. 이미 쓰는 주소면 slug_taken.",
  "mcp.set_site_theme.title": "디자인 테마 수정",
  "mcp.set_site_theme.description": "색, 모서리, 서체, 런처 테마를 사이트에 저장한다(이름과 로고는 무시).",
  "mcp.addSite.title": "사이트 추가",
  "mcp.addSite.description": "사이트를 새로 만든다. 모든 사이트 범위 권한이 있어야 한다.",
  "mcp.deleteSite.title": "사이트 삭제",
  "mcp.deleteSite.description": "사이트를 지운다. confirm_slug 에 그 사이트의 key 를 그대로 넣어야 하고, 마지막 사이트나 문의가 있는 사이트는 지울 수 없다.",
  "mcp.rotateIdentitySecret.title": "로그인 연결 비밀 키 재발급",
  "mcp.rotateIdentitySecret.description": "로그인 연결(identity) 비밀 키를 새로 만들고 이 응답에서만 보여 준다. 이전 키는 즉시 무효가 된다.",
  "mcp.deleteSite.confirmMismatch": "confirm_slug 가 사이트 key 와 다릅니다",
  "mcp.set_workspace_theme.title": "워크스페이스 디자인 수정",
  "mcp.set_workspace_theme.description": "워크스페이스 기본 테마(color, radius, font, launcher)를 저장한다. 넘긴 키만 바뀌고 이름과 로고는 무시한다. launcher.visible 을 false 로 하면 런처 없이 Quiry.open() 으로만 연다. workspace.settings 권한이 필요하다.",
  "mcp.set_workspace_notify.title": "워크스페이스 알림 기본값 수정",
  "mcp.set_workspace_notify.description": "고객 알림(notify_contact), 운영자 알림(notify_operator), 알림 메일 보내는 이름과 회신 주소의 워크스페이스 기본값을 바꾼다. 넘긴 항목만 바뀐다. workspace.settings 권한이 필요하다.",
  "mcp.set_workspace_intro.title": "워크스페이스 소개 카드 수정",
  "mcp.set_workspace_intro.description": "새 대화 소개 카드(intro_title, intro_body)의 워크스페이스 기본값을 바꾼다. 기본을 따르는 사이트에 바로 반영된다. workspace.settings 권한이 필요하다.",
  "mcp.set_workspace_faq.title": "워크스페이스 FAQ 수정",
  "mcp.set_workspace_faq.description": "새 대화 FAQ 의 워크스페이스 기본값을 통째로 바꾼다. 기본을 따르는 사이트에 바로 반영된다. workspace.settings 권한이 필요하다.",
  "mcp.set_site_notify.title": "사이트 알림 수정",
  "mcp.set_site_notify.description": "사이트의 고객 알림, 운영자 알림, 알림 메일 설정을 바꾼다. 알림 섹션을 따로 둔 사이트에서만 보인다(set_site_override). notification.rule.manage 권한이 필요하다.",
  "mcp.set_site_override.title": "사이트 따로 두기",
  "mcp.set_site_override.description": "섹션별로 사이트가 워크스페이스 기본을 따를지(own=false) 따로 둘지(own=true) 정한다. 따로 두면 지금 기본값이 사이트 값으로 복사된다. color, launcher 는 site.design, 나머지는 site.manage 권한이 필요하다.",
  "mcp.list_members.title": "멤버 목록",
  "mcp.list_members.description": "멤버의 이름, 이메일, 상태, 소유자 여부, 권한 그룹. member.read 권한이 필요하다.",
  "mcp.list_invitations.title": "초대 목록",
  "mcp.list_invitations.description": "받지 않았고 만료되지 않은 초대. member.read 권한이 필요하다.",
  "mcp.list_permission_groups.title": "권한 그룹 목록",
  "mcp.list_permission_groups.description": "권한 그룹과 그룹별 권한 키, 사이트 범위, 멤버. permission_group.manage 권한이 필요하다.",
  "mcp.upload_attachment.title": "첨부 올리기",
  "mcp.upload_attachment.description": "대화에 보낼 파일을 올린다. 셸이 있으면 data_base64 없이 불러 upload_url 을 받고 curl -X PUT --data-binary @파일 로 올린다. 셸이 없으면 data_base64 로 넘긴다. 받은 path 와 name 을 reply 나 add_note 의 attachments 에 넣는다. 한 메시지 5개, 파일 10MB, 실행 파일은 받지 않는다.",
  "mcp.reply.param.attachments": "upload_attachment 로 받은 path(와 name). 5개까지. 첨부만 보내면 body 는 비워도 된다.",
  "mcp.set_typing.title": "입력 중 표시",
  "mcp.set_typing.description": "고객 화면에 입력 중을 켜거나 끈다. 켠 신호는 6초 뒤 저절로 꺼지므로 계속 보이려면 3초마다 다시 부른다. reply 를 보내면 저절로 꺼진다. 내부 메모에는 쓰지 않는다.",
  "mcp.attachment.bad_request": "첨부를 읽을 수 없습니다",
  "mcp.attachment.not_found": "올린 첨부를 찾을 수 없습니다. upload_attachment 부터 다시 하세요",
  "mcp.attachment.too_many_files": "한 메시지에 5개까지 보낼 수 있습니다",
  "mcp.attachment.file_too_large": "파일은 10MB 까지입니다",
  "mcp.attachment.unsupported_type": "보낼 수 없는 형식입니다(실행 파일)",
  // src/app/api/mcp/route.ts:89 | MCP client. Tool description (safety instruction for the model; keep the 'only after a person reviewed' meaning).
  "mcp.reply.description": "고객에게 답장한다. 고객에게 발송되므로 사람이 내용을 확인한 뒤에만 부른다. 고객이 화면을 보고 있지 않으면 디바운스 뒤 고객 연락처로 알림이 간다. attachments 로 upload_attachment 파일을 붙인다.",
  // src/app/api/mcp/route.ts:88 | MCP client. Tool title (reply).
  "mcp.reply.title": "답장 보내기",
  // src/app/api/mcp/route.ts:141 | MCP client. Tool description.
  "mcp.searchContacts.description": "콘솔 고객 목록과 같은 필터와 정렬로 고객을 찾는다. query 는 이름, 이메일, 휴대폰 일부, 문의 내용에 걸린다. 연락처 원문은 contact.pii.read 권한이 있을 때만 보인다.",
  // src/app/api/mcp/route.ts:140 | MCP client. Tool title (search_contacts).
  "mcp.searchContacts.title": "고객 찾기",
  // src/app/api/mcp/route.ts:111 | MCP client. Tool description; enum values stay as is.
  "mcp.setStatus.description": "open(다시 열기), snoozed(보류, snooze_until 필요), closed(종료).",
  // src/app/api/mcp/route.ts:110 | MCP client. Tool title (set_status).
  "mcp.setStatus.title": "대화 상태",
  // ---- crm ----
  // src/lib/crm-data.ts:226 | member. Composite: {status} is one of crm.activity.closed/snoozed/reopened. Lives in src/lib; may overlap with the console/settings/widget area dictionaries.
  "crm.activity.statusBy": "{name}이(가) {status}",
  // src/lib/crm-data.ts:261 | member. fmtDuration. Lives in src/lib; may overlap with the console/settings/widget area dictionaries.
  "crm.duration.days": "{days}일",
  // src/lib/crm-data.ts:259 | member. fmtDuration. Lives in src/lib; may overlap with the console/settings/widget area dictionaries.
  "crm.duration.hours": "{hours}시간",
  "common.app.title": "프루퍼 문의",
  "error.notFound.title": "찾는 페이지가 없어요",
  "error.notFound.body": "주소를 다시 확인해 주세요.",
  "error.server.title": "페이지를 불러오지 못했어요",
  "error.server.body": "잠시 뒤 다시 시도해 주세요.",
  "error.home": "quiry 홈으로",
  "error.openConsole": "콘솔 열기",
  "error.retry": "다시 시도",
  "error.copyright": "© 프루퍼",
  "error.forbidden.title": "볼 권한이 없어요",
  "error.forbidden.body": "관리자에게 권한 그룹을 요청해 주세요.",
  "error.openInbox": "받은 문의로 가기",
  "error.expired.title": "로그인 링크가 만료됐어요",
  "error.expired.body": "새 링크를 받아 다시 로그인해 주세요.",
  "error.expired.send": "새 로그인 링크 받기",
  "error.expired.sent": "새 링크를 보냈어요. 메일함을 확인해 주세요.",
  "error.expired.invite": "초대 링크였다면 초대한 멤버에게 다시 보내 달라고 해 주세요.",
  "error.mobile.gone.title": "찾는 서비스가 없어요",
  "error.mobile.gone.body": "주소가 바뀌었거나 quiry를 더 이상 쓰지 않는 서비스예요.",
  "error.mobile.gone.cta": "문의함으로 가기",
  "error.mobile.offline.title": "인터넷에 연결되어\n있지 않아요",
  "error.mobile.offline.body": "연결을 확인하고 다시 시도해 주세요.",
  "widget.err.unavailable.title": "지금은 문의 창을 열 수 없어요",
  "widget.err.unavailable.body": "이 사이트의 다른 연락 방법으로 문의해 주세요.",
  "widget.err.load.title": "문의 창을 불러오지 못했어요",
  "widget.err.load.body": "잠시 뒤 다시 시도해 주세요.",
  "widget.err.gone.title": "찾는 문의가 없어요",
  "widget.err.gone.body": "지워졌거나 다른 연락처로 남긴 문의예요.",
  "widget.err.gone.list": "내 문의 보기",
  "console.contactDetail.kpi.mailNotices": "메일 알림",
  "settings.language.ko": "한국어",
  "settings.language.en": "English",
  "settings.general.tz.utc": "(GMT+00:00) UTC",
  "settings.general.widgetLanguage": "위젯 언어",
  "settings.general.widgetLanguageAuto": "방문자 브라우저 언어 따르기",
  "settings.general.widgetLanguageHint": "위젯과 고객에게 가는 알림 메일, 문자에 써요. 브라우저 언어를 따르면 한국어가 아닌 방문자에게는 영어로 보여요. 위젯 이름과 인사말은 입력한 그대로 보여요",
  "settings.profile.language": "언어",
  "settings.profile.languageHint": "콘솔 화면과 나에게 오는 알림 메일에 써요",
  "settings.profile.pickLanguage": "언어를 골라 주세요.",
  "settings.notifications.push.checking": "확인 중",
  "settings.notifications.push.unsupported": "이 브라우저에서는 알림을 받을 수 없어요",
  "settings.notifications.push.denied": "브라우저 알림이 차단돼 있어요. 브라우저 설정에서 허용해 주세요",
  "settings.notifications.push.turnOn": "이 브라우저에서 알림 켜기",
  "settings.notifications.push.turnOff": "이 브라우저에서 알림 끄기",
  "settings.notifications.push.busy": "처리 중",
  "settings.notifications.push.enableFailed": "알림을 켜지 못했어요. 다시 시도해 주세요.",
  "settings.notifications.push.disableFailed": "알림을 끄지 못했어요. 다시 시도해 주세요.",
  "settings.notifications.push.adapterMissing": "브라우저 알림 채널이 꺼져 있어요. 관리자에게 요청해 주세요.",
  "login.title": "콘솔 로그인",
  "login.desc": "초대받은 이메일이나 Google 계정으로 로그인하세요.",
  "login.send": "로그인 링크 받기",
  "login.google": "Google 계정으로 로그인",
  "login.first": "처음이신가요?",
  "login.attach": "우리 사이트에 quiry 붙이기",
  "login.sent.title": "메일을 확인하세요",
  "login.sent.desc": "{email}로 로그인 링크를 보냈어요. 링크를 누르면 바로 콘솔이 열려요.",
  "login.sent.tips": "메일이 안 보이면 스팸함도 확인해 주세요. 링크는 이 브라우저에서 열어야 바로 로그인돼요.",
  "login.sent.notCame": "메일이 오지 않았나요?",
  "login.sent.resend": "다시 보내기",
  "login.sent.wait": "{n}초 뒤에 다시 보낼 수 있어요",
  "login.sent.other": "다른 이메일로 로그인",
  "login.badEmail": "이메일 주소를 확인해 주세요.",
  // ---- landing (quiry.me 첫 화면) ----
  "landing.meta.title": "콰이어리 - 바이브 코더들을 위한 고객센터",
  "landing.meta.desc": "Cursor, Claude Code, Lovable로 만든 사이트에 코딩 AI가 바로 붙이는 바이브 코더들을 위한 고객센터. 늦게 보낸 답장도 고객의 메일이나 문자로 닿고, 고객은 같은 대화로 돌아옵니다.",
  "landing.nav.home": "quiry 홈",
  "landing.nav.menu": "주요 메뉴",
  "landing.nav.story": "이어지는 대화",
  "landing.nav.install": "설치",
  "landing.nav.faq": "자주 묻는 질문",
  "landing.nav.login": "콘솔 로그인",
  "landing.nav.contact": "도입 문의",
  "landing.hero.t1": "고객이 창을 닫아도",
  "landing.hero.t2": "대화는 이어져야 합니다",
  "landing.hero.lead": "늦게 보낸 답장도 고객이 남긴 메일이나 문자로 닿고, 고객은 그 링크로 같은 대화에 돌아옵니다.",
  "landing.hero.code": "설치 코드 보기",
  "landing.hero.alt": "quiry 콘솔의 받은 문의 화면. 김서연 님의 문의와 팀의 답장, 내부 메모가 한 대화에 있다",
  "landing.hero.b1.who": "김서연 · 오후 1:52",
  "landing.hero.b1": "12월 둘째 주에 시작할 수 있을까요?",
  "landing.hero.b2.who": "이지원 · 오후 2:14",
  "landing.hero.b2": "일정안 정리해서 보내 드릴게요.",
  "landing.story.t1": "답장이",
  "landing.story.t2": "고객을 따라갑니다",
  "landing.sc1.when": "편하게 묻기",
  "landing.sc1.t1": "연락처만 남기고",
  "landing.sc1.t2": "창을 닫습니다",
  "landing.sc1.desc": "답을 기다리며 붙잡혀 있지 않아도 되니, 고객은 부담 없이 먼저 물어봅니다.",
  "landing.sc1.alt": "위젯에서 고객이 일정을 묻고, 답변 알림을 받을 메일 주소 입력 칸이 뜬 화면",
  "landing.sc2.when": "늦어도 닿기",
  "landing.sc2.t1": "답장은 고객이 남긴",
  "landing.sc2.t2": "연락처로 찾아갑니다",
  "landing.sc2.desc": "답이 조금 늦어도 고객을 놓치지 않습니다. 메일이든 문자든 고객이 남긴 곳으로, 읽지 않은 답장만 가서 알림이 넘치지도 않습니다.",
  "landing.sc2.badge": "새 답변 1",
  "landing.sc2.alt": "고객에게 간 답변 알림 메일. 팀의 답장과 대화 이어가기 버튼이 있다",
  "landing.sc2.smsAlt": "같은 답변을 알리는 문자. 대화로 돌아가는 짧은 링크가 들어 있다",
  "landing.sc3.when": "그대로 잇기",
  "landing.sc3.t1": "처음부터 다시 설명하지",
  "landing.sc3.t2": "않아도 됩니다",
  "landing.sc3.desc": "앞서 나눈 대화와 팀 메모가 그대로 남아 있어, 다시 온 고객과 바로 다음 이야기를 이어 갑니다.",
  "landing.sc3.alt": "다시 연 위젯의 홈 화면. 진행 중인 문의에 이지원 님의 새 답변이 표시되어 있다",
  "landing.mo.label": "quiry가 받아 내는 문의",
  "landing.mo.end": "놓치지 않습니다",
  "landing.mo1.big": "새벽 2시에 들어온 문의도",
  "landing.mo1.note": "Slack, Discord, Teams, Google Chat으로 팀에게 바로 알립니다.",
  "landing.mo2.big": "답을 기다리다 나간 고객도",
  "landing.mo2.note": "3분 안에 읽지 않은 답장은 메일이나 문자로 따라갑니다.",
  "landing.mo3.big": "두 사람이 같이 열어 본 문의도",
  "landing.mo3.note": "누가 맡았고 누가 보고 있는지 화면에 보입니다.",
  "landing.mo4.big": "세 번째 사이트에서 온 문의도",
  "landing.mo4.note": "사이트가 늘어도 받은 편지함은 한곳입니다.",
  "landing.install.kick": "바이브 코딩 최적화",
  "landing.install.t1": "코딩 AI한테",
  "landing.install.t2": "붙여 달라고 하세요",
  "landing.install.desc": "Cursor, Claude Code, Lovable로 만든 사이트라면 이 문장 하나면 돼요. 위젯을 달고, 로그인한 회원 정보까지 이어 줘요.",
  "landing.install.tabs": "설치 방법",
  "landing.install.tabAi": "AI에게 부탁",
  "landing.install.tabCode": "코드로 넣기",
  "landing.install.prompt1": " 를 읽고 우리 사이트 모든 페이지에 quiry 위젯을 붙여 줘. 워크스페이스는 ",
  "landing.install.prompt2": ", 위젯은 ",
  "landing.install.prompt3": " 야. 로그인한 회원이면 이름과 이메일도 quiry에 넘겨 줘.",
  "landing.install.copy": "복사",
  "landing.install.copied": "복사됨",
  "landing.site.label": "회사 브랜드에 맞춘 위젯 예시",
  "landing.site.themes": "테마 색",
  "landing.greet.name": "프루퍼",
  "landing.greet.status": "운영 중 · 평일 10:00-19:00",
  "landing.greet.body": "안녕하세요. 견적이나 일정 문의를 남겨 주시면 영업일 안에 답해 드려요.",
  "landing.greet.btn": "새 문의하기",
  "landing.ai.t1": "내 AI와 함께",
  "landing.ai.t2": "쓸 수 있습니다",
  "landing.ai.desc": "쓰고 있는 AI에 quiry를 연결하면, 아직 답하지 않은 문의를 골라 주고 답장 초안까지 써 둡니다. 고객에게 보내는 건 사람이 확인한 뒤입니다.",
  "landing.ai.fine": "Claude 같은 AI 도구와 연결됩니다(MCP 지원). AI가 읽기만 할지, 답장까지 쓸지는 팀이 정합니다.",
  "landing.ai.label": "AI에게 문의 정리를 맡긴 대화 예시",
  "landing.ai.q": "오늘 들어온 문의 중에 아직 답 못 한 것만 정리해 줘",
  "landing.ai.a.head": "아직 답하지 않은 문의는 2건입니다.",
  "landing.ai.a1.name": "박도윤",
  "landing.ai.a1.body": "채용 대행 범위에 평판 조회도 들어가는지 묻습니다. 이번 주 안에 내부 보고가 필요하다고 합니다.",
  "landing.ai.a1.src": "hravengers.co.kr · 오후 1:40",
  "landing.ai.a2.name": "정하은",
  "landing.ai.a2.body": "다음 주 미팅을 논현동 사무실에서 해도 되는지, 가능한 시간대를 묻습니다.",
  "landing.ai.a2.src": "proofer.tech · 어제",
  "landing.ai.draft.title": "박도윤 님께 보낼 답장 초안",
  "landing.ai.draft.body": "평판 조회는 기본 범위에 들어갑니다. 이번 주 보고에 쓰실 수 있게 진행 일정을 정리해 내일 오전까지 보내 드리겠습니다.",
  "landing.nav.pricing": "요금",
  "landing.pricing.t1": "무료로 시작해도 좋고,",
  "landing.pricing.t2": "함께 키우면 더 좋습니다",
  "landing.pricing.desc": "첫 문의는 오늘, 바로 설치하여 받으세요. 고객이 몰려오는 날엔 파트너로써 곁에 서드리겠습니다.",
  "landing.pricing.free.name": "Free",
  "landing.pricing.free.price": "0원",
  "landing.pricing.free.for": "작은 팀과 처음 쓰는 팀",
  "landing.pricing.free.i1": "워크스페이스 1개",
  "landing.pricing.free.i2": "위젯과 문의함",
  "landing.pricing.free.i3": "범용 AI MCP 지원",
  "landing.pricing.free.i4": "데이터 내보내기",
  "landing.pricing.free.i5": "고객 연락처 1,000명까지",
  "landing.pricing.free.cta": "Free로 시작하기",
  "landing.pricing.partner.name": "Partner",
  "landing.pricing.partner.price": "협의 후 결정",
  "landing.pricing.partner.for": "quiry와 함께합니다",
  "landing.pricing.partner.i1": "Free의 모든 기능",
  "landing.pricing.partner.i2": "워크스페이스, 고객 연락처 제한 없음",
  "landing.pricing.partner.i3": "위젯과 알림 메일의 quiry 표시 끄기",
  "landing.pricing.partner.i4": "문자 알림",
  "landing.pricing.soon": "준비 중",
  "landing.pricing.next": "Partner에게 먼저 열리는 기능을 준비하고 있어요",
  "landing.pricing.partner.cta": "도입 문의",
  "landing.faq.t1": "도입 전에",
  "landing.faq.t2": "자주 묻는 질문",
  "landing.faq.q1": "Lovable이나 Cursor로 만든 사이트에도 붙나요?",
  "landing.faq.a1": "네. 코딩 AI에게 설치 문장을 보내면 위젯을 붙이고, 로그인한 회원 정보까지 이어 줍니다. Bolt, v0, Replit으로 만든 사이트도 같습니다.",
  "landing.faq.q2": "Claude Code 같은 AI 도구에서 문의를 확인할 수 있나요?",
  "landing.faq.a2": "네. quiry는 MCP를 지원해서, Claude Code에 연결하면 새 문의를 확인하고 답장할 수 있습니다.",
  "landing.faq.q3": "지금 쓰는 채널톡에서 옮길 수 있나요?",
  "landing.faq.a3": "네. quiry를 만든 프루퍼도 채널톡을 쓰다가 옮겼습니다. 지난 대화 기록을 옮기는 방법은 도입 상담 때 같이 정합니다.",
  "landing.faq.q4": "우리 사이트 디자인과 어울릴까요?",
  "landing.faq.a4": "위젯의 색, 로고, 이름, 인사말, 글꼴, 런처 위치를 우리 브랜드에 맞게 바꿀 수 있습니다.",
  "landing.faq.q5": "런처 없이 우리 버튼으로 열 수 있나요?",
  "landing.faq.a5": "네. 설정에서 런처를 끄고 사이트 버튼에서 Quiry.open()을 부르면 위젯이 열리고, 닫으면 사라집니다.",
  "landing.faq.q6": "고객 데이터는 어디에 저장되나요?",
  "landing.faq.a6": "서울 리전의 데이터베이스에 저장되고, 앱 서버만 접근합니다.",
  "landing.faq.q7": "영어로 문의하는 고객도 받을 수 있나요?",
  "landing.faq.a7": "위젯과 알림 메일을 한국어와 영어로 쓸 수 있고, 방문자 브라우저 언어에 맞출 수도 있습니다.",
  "landing.faq.q8": "비용은 어떻게 되나요?",
  "landing.faq.a8": "문의를 받고 답하는 기본 기능은 Free로 씁니다. Free는 워크스페이스 1개, 고객 연락처 1,000명까지이고, 그보다 더 쓰거나 quiry 표시 끄기, 문자 알림처럼 비용이 드는 기능을 쓰려면 Partner를 씁니다. Partner 요금은 도입 상담 때 안내해 드립니다.",
  "landing.band.t1": "설명 듣는 것보다",
  "landing.band.t2": "한 번 써 보는 게 빨라요",
  "landing.band.desc": "오른쪽 아래 위젯에 아무거나 물어보세요. 이 위젯도 quiry라서, 창을 닫아도 답장이 따라오는 걸 직접 겪어 볼 수 있어요.",
  "landing.band.cta": "위젯으로 물어보기",
  "landing.foot.menu": "바닥 메뉴",
  "landing.foot.co": "프루퍼 주식회사",
  "landing.foot.ceo": "대표 임한솔",
  "landing.foot.biz": "사업자등록번호 337-81-03650",
  "landing.foot.addr": "서울 강남구 강남대로112길 47, 2층 421A",
  // 개인정보 권리 기능(티켓 f893cc9a): 내보내기, 워크스페이스 삭제, 계정 탈퇴, 고객 삭제
  "settings.privacy.exportTitle": "데이터 내보내기",
  "settings.privacy.exportHint": "고객, 연락처, 대화, 메시지를 파일로 내려받아요.",
  "settings.privacy.exportJson": "전체 내려받기 (JSON)",
  "settings.privacy.exportCsv": "고객 목록 내려받기 (CSV)",
  "settings.privacy.filesTitle": "첨부파일",
  "settings.privacy.fileGet": "받기",
  "settings.privacy.fileFail": "받지 못했어요. 잠시 뒤에 다시 해 보세요.",
  "settings.privacy.dangerTitle": "워크스페이스 삭제",
  "settings.privacy.deleteWorkspace": "워크스페이스 삭제",
  "settings.privacy.deleteWorkspaceHint": "삭제하면 위젯과 콘솔이 바로 닫혀요. 30일 동안은 데이터 내보내기만 할 수 있고, 30일이 지나면 모든 데이터가 지워져요.",
  "settings.privacy.deleteWorkspaceTitle": "워크스페이스를 삭제할까요?",
  "settings.privacy.deleteWorkspaceBody": "지금부터 위젯과 콘솔이 닫혀요. 30일 안에는 데이터 내보내기만 할 수 있고, 30일 뒤에 모든 데이터가 지워져요.",
  "settings.privacy.typeName": "확인을 위해 워크스페이스 이름 {name} 을 입력해 주세요.",
  "settings.privacy.deleteConfirm": "삭제하기",
  "settings.privacy.nameMismatch": "입력한 이름이 맞지 않아요.",
  "settings.privacy.failed": "처리하지 못했어요. 잠시 뒤에 다시 시도해 주세요.",
  "settings.privacy.pendingTitle": "삭제가 예약된 워크스페이스예요",
  "settings.privacy.pendingBody": "{date} 에 모든 데이터가 지워져요. 그 전까지는 데이터 내보내기와 첨부파일 받기만 할 수 있어요.",
  "settings.privacy.deleteNow": "바로 지우기",
  "settings.privacy.deleteNowTitle": "지금 바로 지울까요?",
  "settings.privacy.deleteNowBody": "모든 데이터와 파일이 바로 지워지고 되돌릴 수 없어요.",
  "settings.privacy.deleteNowOwnerOnly": "바로 지우기는 소유자만 할 수 있어요.",
  "settings.privacy.withdrawTitle": "계정 탈퇴",
  "settings.privacy.withdrawHint": "탈퇴하면 바로 로그아웃되고 이 계정으로 들어올 수 없어요. 30일이 지나면 계정과 개인정보가 모두 지워져요. 다른 워크스페이스의 대화 기록에는 작성자가 탈퇴한 멤버로 보여요.",
  "settings.privacy.withdrawButton": "탈퇴하기",
  "settings.privacy.withdrawDialogTitle": "탈퇴할까요?",
  "settings.privacy.withdrawDialogBody": "바로 로그아웃되고, 30일 뒤에 계정과 개인정보가 지워져요.",
  "settings.privacy.typeEmail": "확인을 위해 이메일 {email} 을 입력해 주세요.",
  "settings.privacy.withdrawBlocked": "소유한 워크스페이스가 있어서 탈퇴할 수 없어요. 소유자를 넘기거나 워크스페이스를 먼저 삭제해 주세요: {names}",
  "settings.permissions.workspace_export.label": "데이터 내보내기",
  "settings.permissions.workspace_export.hint": "고객, 대화, 메시지를 파일로 내려받아요",
  "console.contactDetail.delete": "고객 삭제",
  "console.contactDetail.deleteTitle": "이 고객을 삭제할까요?",
  "console.contactDetail.deleteBody": "연락처, 기기, 대화, 메시지, 알림 기록이 모두 지워지고 되돌릴 수 없어요.",
  "console.contactDetail.deleteFailed": "고객을 삭제하지 못했어요. 잠시 뒤에 다시 시도해 주세요.",
  "legal.eyebrow": "quiry 정책",
  "legal.meta.title": "{doc} | quiry",
  "legal.draft": "초안입니다. 시행일이 정해지기 전이라 아직 효력이 없어요.",
  "legal.koOnly": "This page is available in Korean only.",
  "legal.login": "콘솔 로그인",
  "legal.edition": "{date} 판",
  "legal.effective": "시행일",
  "legal.editionSelect": "다른 판 보기",
  "legal.editionCurrent": "{date} 판(현재)",
  "legal.tabs": "정책 문서",
  "legal.doc.terms": "이용약관",
  "legal.doc.termsDesc": "quiry 를 쓰는 사업자와 프루퍼 주식회사 사이의 서비스 이용 계약",
  "legal.doc.dpa": "개인정보 처리위탁 약관",
  "legal.doc.dpaDesc": "고객 정보 처리를 프루퍼에 맡기는 조건과 다시 맡기는 곳",
  "legal.doc.privacy": "개인정보 처리방침",
  "legal.doc.privacyDesc": "프루퍼가 개인정보를 처리하는 방법",
  "legal.toc": "목차",
  "legal.tbd": "미정",
  "legal.footer": "프루퍼 주식회사, 대표 임한솔, 사업자등록번호 337-81-03650, 서울특별시 강남구 강남대로112길 47, 2층 421A",
  "legal.sum.aria": "한눈에 보기",
  "legal.sum.collect.q": "무엇을 받나요",
  "legal.sum.collect.a": "로그인에 쓰는 이메일, 표시 이름과 사진, 접속 기록",
  "legal.sum.why.q": "왜 받나요",
  "legal.sum.why.a": "로그인, 멤버 표시, 새 문의 알림, 보안",
  "legal.sum.keep.q": "얼마나 두나요",
  "legal.sum.keep.a": "탈퇴 후 30일까지. 접속 기록은 {{accessLogRetention:3개월}}",
  "legal.sum.who.q": "누구에게 맡기나요",
  "legal.sum.who.a": "Supabase, Vercel, Resend",
  "legal.sum.abroad.q": "해외로 가나요",
  "legal.sum.abroad.a": "네, 미국 법인이 처리해요. 저장 위치는 서울",
  "legal.sum.ask.q": "어디로 묻나요",
  "legal.sum.ask.a": "보호책임자 {{officer:임한솔 대표}}, {{email:연락 이메일}}",
  "login.legal": "계속하면 {terms}과 {dpa}에 동의하게 돼요. {privacy}도 확인해 주세요.",
  "login.legalTerms": "계속하면 {terms}과 {dpa}에 동의하게 돼요.",
  "widget.legal.policy": "{name} 개인정보 처리방침",
  "console.legal.notice": "이용약관, 개인정보 처리위탁 약관, 개인정보 처리방침이 생겼어요. {date}부터 적용돼요.",
  "console.legal.view": "내용 보기",
  "console.legal.agree": "동의하고 계속",
  "console.legal.label": "약관 안내",
  "settings.nav.legal": "약관과 개인정보",
  "settings.nav.groupWorkspace": "워크스페이스",
  "settings.nav.groupSites": "사이트",
  "settings.nav.addSite": "사이트 추가",
  "settings.nav.myNotifications": "내 알림",
  "settings.nav.design": "디자인",
  "settings.nav.conversation": "새 대화",
  "settings.site.tabsLabel": "사이트 설정",
  "settings.site.favicon": "파비콘",
  "settings.site.faviconAndName": "파비콘과 이름",
  "settings.site.editInBasic": "기본 탭에서 바꾸기",
  "settings.site.tab.basic": "기본",
  "settings.site.tab.design": "디자인",
  "settings.site.tab.conversation": "새 대화",
  "settings.site.tab.notifications": "알림",
  "settings.site.tab.install": "설치",
  "settings.site.notify.mailTitle": "알림 메일",
  "settings.site.notify.chipWs": "워크스페이스",
  "settings.site.notify.chipSite": "이 사이트",
  "settings.site.notify.fromName": "보내는 이름",
  "settings.site.notify.replyTo": "답장 받을 주소",
  "settings.site.notify.saveFailed": "저장하지 못했어요. 입력한 값을 확인해 주세요.",
  "settings.site.intro.title": "소개 카드",
  "settings.site.intro.titleLabel": "제목",
  "settings.site.intro.bodyLabel": "내용",
  "settings.site.intro.saveFailed": "저장하지 못했어요. 글자 수를 확인해 주세요.",
  "settings.site.addTitle": "사이트 추가",
  "settings.site.errorKey": "주소 키는 영문 소문자, 숫자, 하이픈으로 2자에서 40자까지 쓸 수 있어요. new 는 쓸 수 없어요.",
  "settings.site.errorName": "이름을 입력해 주세요.",
  "settings.site.errorDup": "이미 있는 주소 키예요.",
  "settings.site.inherit.same": "워크스페이스와 같게",
  "settings.site.inherit.own": "이 사이트만 따로",
  "settings.site.inherit.aria": "{name} 값",
  "settings.site.inherit.from": "워크스페이스 {where}에서 바꾸기",
  "settings.site.inherit.whereGeneral": "기본",
  "settings.site.inherit.whereDesign": "디자인",
  "settings.site.inherit.whereConversation": "새 대화",
  "settings.site.inherit.whereNotifications": "알림",
  "settings.site.basic.title": "사이트",
  "settings.site.basic.favicon": "파비콘",
  "settings.site.basic.currentFavicon": "현재 파비콘",
  "settings.site.basic.faviconHint": "png, svg, ico, webp · 정사각형 · 200KB 이하 · 비워 두면 워크스페이스 로고",
  "settings.site.basic.faviconTypes": "png, svg, ico, webp 파일만 올릴 수 있어요.",
  "settings.site.basic.faviconSize": "200KB 이하 파일만 올릴 수 있어요.",
  "settings.site.basic.responderTitle": "응대 표시",
  "settings.site.basic.responder": "누구로 응대할지",
  "settings.site.basic.responderSite": "사이트",
  "settings.site.basic.responderWorkspace": "워크스페이스",
  "settings.site.basic.agentName": "보이는 이름",
  "settings.site.basic.agentNameAria": "고객에게 보이는 이름",
  "settings.site.basic.nameSite": "사이트 이름만",
  "settings.site.basic.nameSiteAndMember": "사이트 이름과 멤버 이름",
  "settings.site.basic.nameMember": "멤버 이름만",
  "settings.site.basic.agentAvatar": "보이는 사진",
  "settings.site.basic.agentAvatarAria": "고객에게 보이는 사진",
  "settings.site.basic.avatarSite": "사이트 파비콘",
  "settings.site.basic.avatarWorkspace": "워크스페이스 로고",
  "settings.site.basic.avatarMember": "멤버 사진",
  "settings.site.basic.privacyTitle": "개인정보 처리방침",
  "settings.site.basic.privacyUrl": "주소",
  "settings.site.basic.privacyHint": "위젯에서 이메일을 받는 칸 아래 링크로 보여요. 비워 두면 quiry 안내 페이지로 연결돼요.",
  "settings.site.basic.errorHours": "시작 시간을 끝 시간보다 앞으로 맞추고 시간대를 목록에서 골라 주세요.",
  "settings.site.basic.errorUrl": "처리방침 주소는 http 또는 https 로 시작해야 해요.",
  "settings.site.basic.deleteTitle": "사이트 삭제",
  "settings.site.basic.deleteButton": "{name} 사이트 삭제",
  "settings.site.basic.deleteDialogTitle": "사이트를 삭제할까요?",
  "settings.site.basic.deleteDialogBody": "삭제하면 되돌릴 수 없고, 설치 코드와 이 사이트의 설정이 모두 사라져요.",
  "settings.site.basic.deleteConfirm": "삭제",
  "settings.site.basic.errorLastSite": "마지막 사이트는 삭제할 수 없어요.",
  "settings.site.basic.errorHasConversations": "문의가 쌓인 사이트는 삭제할 수 없어요.",
  "settings.site.basic.readOnly": "사이트 설정 보기 권한만 있어서 읽기만 할 수 있어요.",
  "settings.general.errorName": "이름을 입력해 주세요.",
  "settings.legal.docsTitle": "quiry 약관",
  "settings.legal.editionChip": "{date} 판",
  "settings.legal.view": "보기",
  "settings.legal.soon": "준비 중",
  "settings.legal.termsDesc": "프루퍼와 우리 워크스페이스 사이의 서비스 계약",
  "settings.legal.dpaDesc": "우리 고객 정보를 프루퍼에 맡기는 조건과 다시 맡기는 곳",
  "settings.legal.privacyDesc": "프루퍼가 멤버 정보를 처리하는 방법",
  "settings.legal.accepted": "{name} 님이 {when}에 이 판에 동의했어요. 다시 맡기는 곳이 바뀌면 30일 전에 소유자 이메일로 알려 드려요.",
  "settings.legal.notAccepted": "아직 이 판에 동의한 멤버가 없어요. 다시 맡기는 곳이 바뀌면 30일 전에 소유자 이메일로 알려 드려요.",
  "settings.legal.policyTitle": "우리 개인정보 처리방침",
  "settings.legal.address": "주소",
  "settings.legal.addressHint": "위젯에서 이메일을 받는 칸 아래 링크로 보여요. 비워 두면 quiry 안내 페이지로 연결돼요.",
  "settings.legal.addressReadonly": "주소는 일반 설정을 바꿀 수 있는 멤버만 바꿀 수 있어요.",
  "settings.legal.errorUrl": "https:// 로 시작하는 주소를 넣어 주세요.",
  "settings.legal.snipTitle": "처리방침에 넣을 내용",
  "settings.legal.copyAll": "전체 복사",
  "settings.legal.snipIntro": "quiry 로 문의를 받으면 고객 정보 처리를 프루퍼에 맡기는 것이라, 우리 처리방침의 위탁과 국외 이전 항목에 아래 내용이 있어야 해요.",
  "settings.legal.delegateTitle": "처리 위탁",
  "settings.legal.colTrustee": "수탁자",
  "settings.legal.colTask": "위탁 업무",
  "settings.legal.rowProofer": "프루퍼 주식회사(quiry)",
  "settings.legal.rowProoferTask": "웹사이트 문의 접수와 응대, 답변 알림 발송, 문의 기록 보관",
  "settings.legal.rowSmsNote": "(프루퍼가 다시 맡김)",
  "settings.legal.rowSmsTask": "확인 코드와 답변 알림 문자 발송",
  "settings.legal.abroadTitle": "국외 이전",
  "settings.legal.colTo": "이전받는 자",
  "settings.legal.colCountry": "국가",
  "settings.legal.colItems": "항목",
  "settings.legal.colPurpose": "목적",
  "settings.legal.rowSupabaseCountry": "저장은 서울, 운영 법인은 미국",
  "settings.legal.rowSupabaseItems": "문의 내용, 이름, 연락처, 접속 정보",
  "settings.legal.rowSupabasePurpose": "문의 기록 저장",
  "settings.legal.rowUS": "미국",
  "settings.legal.rowVercelCountry": "실행 위치 대한민국(서울 리전), 운영 법인 미국",
  "settings.legal.rowVercelItems": "요청 내용, 접속 IP, 브라우저 정보",
  "settings.legal.rowVercelPurpose": "서비스 실행",
  "settings.legal.rowResendItems": "이메일 주소, 알림에 담긴 대화 일부",
  "settings.legal.rowResendPurpose": "이메일 발송",
  "settings.legal.snipNote": "이전 시기와 방법, 보유 기간까지 담긴 전체 문구는 복사하면 함께 들어가요.",
  // src/components/manual/ManualPage.tsx | 매뉴얼(/docs)
  "console.shell.manual": "매뉴얼",
  "llms.summary": "바이브 코더들을 위한 고객센터. 웹사이트나 앱에 위젯 한 줄을 붙이면 방문자의 문의가 콘솔로 들어오고, 답장은 이메일로도 닿습니다.",
  "llms.installNote": "위젯 script, data 속성, Quiry.identify와 서버 서명, 로그아웃, SPA 주의",
  "llms.useWhen1": "사용자가 자기 웹사이트나 앱(Lovable, Cursor, Claude Code, Codex, Bolt, v0, Replit, Next.js)에 고객 문의 채팅을 붙여 달라고 할 때",
  "llms.useWhen2": "로그인한 회원을 문의 채팅의 고객과 이어 달라고 할 때 (서버 서명과 Quiry.identify)",
  "llms.useWhen3": "문의 채팅에 답장하면 고객에게 이메일로 알려 달라고 할 때",
  "llms.useWhen4": "채널톡을 대신할 도구를 찾을 때",
  "manual.title": "매뉴얼",
  "manual.meta.home": "quiry 매뉴얼",
  "manual.meta.title": "{title} · quiry 매뉴얼",
  "manual.meta.desc": "quiry 콘솔로 문의를 받고 답하는 방법",
  "manual.nav": "매뉴얼 목차",
  "manual.menu": "목차",
  "manual.pager": "이전 장과 다음 장",
  "manual.prev": "이전",
  "manual.next": "다음",
  "manual.group.start": "시작하기",
  "manual.group.builders": "빌더별 설치",
  "manual.group.tasks": "작업별 안내",
  "manual.group.reply": "문의에 답하기",
  "manual.group.settings": "설정하기",
  "manual.group.team": "팀과 연동",
  "manual.group.ops": "운영",
  "landing.foot.docs": "매뉴얼",
  "landing.foot.ct": "채널톡에서 옮기기",
  // ---- 채널톡 이관 페이지 (quiry.me/channeltalk) ----
  "ct.meta.title": "채널톡 대안 quiry로 옮겨 오기 - quiry",
  "ct.meta.desc": "채널톡 대안, 채널톡 무료 대체를 찾는다면 quiry로 옮겨 오세요. 채널톡 문의 기록은 프루퍼가 옮겨 드려요. 사이트에서는 채널톡 코드 자리에 quiry 설치 코드를 넣어요.",
  "ct.nav.home": "quiry 홈",
  "ct.nav.menu": "이 페이지",
  "ct.nav.case": "프루퍼 사례",
  "ct.nav.steps": "옮기는 순서",
  "ct.nav.code": "코드 바꾸기",
  "ct.nav.faq": "자주 묻는 질문",
  "ct.nav.manual": "매뉴얼",
  "ct.nav.contact": "이관 문의",
  "ct.hero.from": "채널톡",
  "ct.hero.to": "quiry로 옮기기",
  "ct.hero.t1": "채널톡 문의 기록,",
  "ct.hero.t2": "콰이어리가 옮겨 드려요",
  "ct.hero.lead": "사이트에서는 채널톡 코드 자리에 quiry 설치 코드를 넣어요.",
  "ct.hero.cta": "이관 문의하기",
  "ct.hero.steps": "옮기는 순서 보기",
  "ct.hero.b1.who": "김서연 · 오전 10:12",
  "ct.hero.b1": "지난달에 문의한 견적 건, 이어서 볼 수 있을까요?",
  "ct.hero.b2.who": "이지원 · 오전 10:15",
  "ct.hero.b2": "네, 그때 문의 보면서 답드릴게요.",
  "ct.diff.k": "quiry 소개",
  "ct.diff.t1": "문의를 받고 답하는 데",
  "ct.diff.t2": "필요한 것만 골라 써요",
  "ct.diff.1.k": "설치",
  "ct.diff.1.t": "어디든 가볍게 설치해 써요",
  "ct.diff.1.p": "설치 코드를 붙여 넣으면 문의 버튼이 생겨요. 페이지 속도는 그대로예요.",
  "ct.diff.2.k": "quiry 앱",
  "ct.diff.2.t": "고객은 앱 하나로 답을 받아요",
  "ct.diff.2.p": "고객이 여러 서비스에 남긴 문의를 quiry 앱 한곳에서 보고, 답이 오면 알림을 받아요.",
  "ct.diff.3.k": "API · MCP",
  "ct.diff.3.t": "쓰던 AI에 그대로 붙여요",
  "ct.diff.3.p": "Claude나 ChatGPT처럼 팀이 쓰던 AI에 MCP로 연결해 문의를 보고 답장해요.",
  "ct.diff.4.k": "데이터와 약관",
  "ct.diff.4.t": "고객 데이터는 고객사 것이에요",
  "ct.diff.4.p": "무료로 쓰는 동안에도 고객, 대화, 메시지를 언제든 파일로 내려받을 수 있어요. 학습, 광고, 판매에는 쓰지 않아요.",
  "ct.case.k": "프루퍼 사례",
  "ct.case.t": "우리가 먼저 옮겼어요",
  "ct.case.desc": "2026년 11월, proofer.tech와 하위 사이트의 채널톡을 quiry로 바꿨어요.",
  "ct.case.n16": "16건",
  "ct.case.n1": "1건",
  "ct.case.s1": "페이지를 열 때 받는 위젯 크기",
  "ct.case.s2": "위젯이 페이지에 더하는 요청 수",
  "ct.case.s3": "휴대폰에서 화면이 멈춘 시간",
  "ct.case.src": "proofer.tech · Lighthouse 3회 중앙값 · 2026-11-28 · 크기와 요청 수는 데스크톱, 멈춘 시간(TBT)은 휴대폰",
  "ct.tl.1.d": "11월 26일",
  "ct.tl.1.t": "문의 기록 모으기",
  "ct.tl.1.p": "채널톡 화면에서 문의와 고객 연락처",
  "ct.tl.2.d": "11월 28일",
  "ct.tl.2.t": "quiry에 넣기",
  "ct.tl.2.p": "문의와 고객을 넣고 같은 페이지에서 속도 비교",
  "ct.tl.3.d": "11월 29일",
  "ct.tl.3.t": "사이트 5곳 교체",
  "ct.tl.3.p": "설치 코드를 바꾸고 실제 문의로 답장과 알림 메일 확인",
  "ct.steps.k": "옮기는 순서",
  "ct.steps.t": "네 단계로 옮겨요",
  "ct.step.1.t": "이관 문의",
  "ct.step.1.p": "쓰는 사이트, 문의 버튼, 회원 연결을 함께 정리해요.",
  "ct.step.1.w": "함께",
  "ct.step.2.t": "사이트 추가",
  "ct.step.2.p": "콘솔에서 사이트를 만들고 채널톡이 붙어 있던 도메인을 허용해요.",
  "ct.step.2.w": "우리 팀",
  "ct.step.3.t": "지난 문의 넣기",
  "ct.step.3.p": "채널톡에서 내려받은 파일을 보내 주세요. 문의와 고객을 넣어 드려요.",
  "ct.step.3.w": "프루퍼",
  "ct.step.4.t": "코드 바꾸고 끄기",
  "ct.step.4.p": "설치 코드를 바꾸고 채널톡을 꺼요.",
  "ct.step.4.w": "우리 팀",
  "ct.code.k": "코드 바꾸기",
  "ct.code.t1": "채널톡 인터페이스로",
  "ct.code.t2": "설치 코드를 넣어요",
  "ct.code.del.label": "지울 채널톡 코드",
  "ct.code.del.cap": "지울 코드",
  "ct.code.add.label": "넣을 quiry 코드",
  "ct.code.add.cap": "넣을 코드",
  "ct.code.add.c": "// 회원 연결",
  "ct.code.add.spot": "문의 버튼",
  "ct.map.h1": "채널톡",
  "ct.map.h2": "quiry",
  "ct.map.h3": "메모",
  "ct.call.1.n": "창 열기",
  "ct.call.2.n": "버튼 이름 남기기",
  "ct.call.3.n": "quiry 서명 비밀값으로 다시 서명",
  "ct.call.4.n": "안 읽은 답변 수",
  "ct.call.5.n": "문의 버튼 숨기기",
  "ct.what.k": "옮기는 범위",
  "ct.what.t1": "데이터 마이그레이션",
  "ct.what.1.a": "상담",
  "ct.what.1.b": "받은 문의",
  "ct.what.1.c": "종료 상태, 채널톡에서 이관 표시",
  "ct.what.2.a": "상담 메시지",
  "ct.what.2.b": "문의 메시지",
  "ct.what.2.c": "무료 플랜은 마지막 메시지만",
  "ct.what.3.a": "고객 이름, 이메일, 휴대폰",
  "ct.what.3.b": "고객",
  "ct.what.3.c": "",
  "ct.what.4.a": "회원 id",
  "ct.what.4.b": "고객의 회원 연결",
  "ct.what.4.c": "회원 연결을 쓰던 경우",
  "ct.what.5.a": "유입 페이지",
  "ct.what.5.b": "문의의 시작 페이지",
  "ct.what.5.c": "",
  "ct.what.6.a": "태그, 워크플로우, 서포트봇, 마케팅, 팀챗, 전화, 카카오 상담톡",
  "ct.what.6.b": "옮기지 않음",
  "ct.what.6.c": "내려받은 원본 파일에 남아요",
  "ct.faq.t": "자주 묻는 질문",
  "ct.faq.q1": "채널톡 무료 플랜이라 데이터를 내려받을 수 없어요",
  "ct.faq.a1": "화면에 보이는 문의 목록, 문의마다 마지막 메시지, 고객 연락처를 옮겨요. 30일 지난 문의는 마지막 메시지만 옮겨요. 2026년 11월 채널톡 기준이에요.",
  "ct.faq.q2": "유료 플랜이면 무엇을 보내면 되나요?",
  "ct.faq.a2": "수신함에서 상담을 모두 고르고 액션 > 데이터 다운로드로 대화 내역을 포함한 JSON을 받아 보내 주세요. 파일 비밀번호는 따로 알려 주세요.",
  "ct.faq.q3": "바꾸는 사이에 온 문의는요?",
  "ct.faq.a3": "설치 코드를 바꾼 뒤 새 문의는 quiry로 와요. 채널톡을 끄기 직전에 파일을 한 번 더 보내 주세요. 그사이 문의까지 넣어 드려요.",
  "ct.faq.q4": "고객에게 따로 알려야 하나요?",
  "ct.faq.a4": "아니요. 옮기는 동안 고객에게 메일이나 문자를 보내지 않고, 문의 버튼은 같은 자리에 있어요.",
  "ct.faq.q5": "요금은 어떻게 되나요?",
  "ct.faq.a5": "이관 문의에서 사이트 수와 쓰는 방식을 보고 안내해 드려요.",
  "ct.end.t1": "옮길 사이트를",
  "ct.end.t2": "알려 주세요",
  "ct.end.p1": "사이트 주소와 지금 쓰는 채널톡 플랜만 알려주시면",
  "ct.end.p2": "나머지는 저희가 알아서 안내드리겠습니다!",
  "ct.end.manual": "매뉴얼 보기",
  "ct.foot.menu": "바닥 메뉴",
};

export const en: Record<string, string> = {
  "app.me.title": "Me",
  "app.me.email": "Email",
  "app.me.verified": "Verified",
  "app.me.addEmail": "Add email",
  "app.me.notify": "Notifications",
  "app.me.pushApp": "App notifications",
  "app.me.pushEmail": "Email notifications",
  "app.me.pushDenied": "Allow notifications in your browser settings",
  "app.me.pushUnsupported": "This browser doesn't support app notifications",
  "app.me.pushFail": "Couldn't change notifications. Try again",
  "app.me.terms": "Terms of Service",
  "app.me.privacy": "Privacy Policy",
  "app.me.logout": "Log out",
  "app.verify.bar": "Verify email",
  "app.verify.back": "Back",
  "app.verify.emailTitle": "Enter the email to add",
  "app.verify.emailLead": "We'll send you a code.",
  "app.verify.emailLabel": "Email",
  "app.verify.send": "Get code",
  "app.verify.title": "Enter the 6-digit code",
  "app.verify.sent": " - we sent a code to this address.",
  "app.verify.digit": "Digit {n}",
  "app.verify.code": "Verification code",
  "app.verify.attempts": "You can try up to 5 times",
  "app.verify.resend": "Resend code",
  "app.verify.confirm": "Verify",
  "app.verify.spam": "Can't find it? Check your spam folder.",
  "app.verify.retype": "Change email",
  "app.verify.err.invalid_email": "Check the email address",
  "app.verify.err.code_mismatch": "That code doesn't match",
  "app.verify.err.code_expired": "The code expired. Get a new one",
  "app.verify.err.too_many_attempts": "Too many tries. Get a new code",
  "app.verify.err.email_taken": "That email is already verified on another account",
  "app.verify.err.other": "Try again in a moment",
  "app.nav.label": "App menu",
  "app.nav.inbox": "Inbox",
  "app.nav.services": "Services",
  "app.nav.me": "Me",
  "app.nav.unreadSr": ", new replies",
  "app.home.title": "Inbox",
  "app.home.summary": "{sites} services · {unread} new replies",
  "app.home.serviceFilter": "Service",
  "app.home.allServices": "All services",
  "app.home.active": "Open",
  "app.home.closed": "Closed",
  "app.home.newReply": "New reply",
  "app.home.yesterday": "Yesterday",
  "app.home.empty": "You haven't sent any messages yet.",
  "app.home.emptyUnread": "No new replies.",
  "app.new.title": "Where do you want to ask?",
  "app.new.close": "Close",
  "app.new.recent": "Recently contacted",
  "app.new.old": "Contacted a while ago",
  "app.new.open": "Open now",
  "app.new.closed": "Outside business hours",
  "app.new.note": "To contact a service for the first time, start from the widget on its site. Once you do, it shows up here too.",
  "app.services.title": "Services",
  "app.services.count": "{count} services",
  "app.services.search": "Find a service",
  "app.services.open": "Open",
  "app.services.past": "Closed",
  "app.services.empty": "You haven't contacted any service yet.",
  "app.services.aria": "{name}, {count} new replies",
  "app.services.ariaOpenNow": "open now",
  "app.services.ariaClosedNow": "outside business hours",
  "settings.tokens.oauthClientNew": "Create OAuth client",
  "settings.tokens.oauthClients": "OAuth clients",
  "settings.tokens.oauthClientId": "Client ID",
  "settings.tokens.oauthClientSecret": "Client secret",
  "settings.tokens.oauthCopyId": "Copy ID",
  "settings.tokens.oauthCopySecret": "Copy secret",
  "settings.tokens.oauthWithSecret": "Also issue a client secret",
  "settings.tokens.oauthPublic": "No secret",
  "oauth.authorize.title": "Connect {app}",
  "oauth.authorize.desc": "{app} wants to access the {workspace} workspace. Review the permissions to allow.",
  "oauth.authorize.allow": "Allow",
  "oauth.authorize.deny": "Cancel",
  "oauth.authorize.noPerm": "You don't have any permission to grant in this workspace.",
  "oauth.authorize.otherWs": "Choose another workspace",
  "oauth.authorize.unnamed": "Unnamed app",
  "oauth.authorize.pickTitle": "Connect {app}",
  "oauth.authorize.pick": "Choose a workspace to connect.",
  "oauth.authorize.none": "There is no workspace to connect.",
  "oauth.authorize.invalidTitle": "Can't connect",
  "oauth.authorize.invalid": "The connection request isn't valid. Try again from the app.",
  "settings.tokens.oauth": "Connected apps",
  "settings.tokens.oauthEmpty": "No connected apps.",
  // ---- common ----
  "console.workspaces.title": "Choose a workspace",
  "console.workspaces.desc": "Pick the workspace you want to enter.",
  "console.workspaces.list": "Workspaces",
  "console.workspaces.widgets": "{count} widgets",
  "console.workspaces.widgets#one": "{count} widget",
  "console.workspaces.recent": "Recent",
  "console.workspaces.unread": "{count} unread conversations",
  "console.workspaces.unread#one": "{count} unread conversation",
  "console.workspaces.denied": "You don't have access to this workspace. Ask an admin to invite you.",
  "console.workspaces.noneTitle": "No workspace to enter",
  "console.workspaces.noneDesc": "This account has no invitations. Check that you logged in with the address that received the invite email.",
  "console.workspaces.first": "New here?",
  "console.workspaces.firstLink": "Add quiry to your service",
  "console.start.title": "Get started with quiry",
  "console.start.name": "Workspace name",
  "console.start.slug": "Address",
  "console.start.url": "Site to add the widget to",
  "console.start.urlHint": "You can add more later",
  "console.start.submit": "Get started",
  "console.start.plan": "1 workspace, up to 1,000 customer contacts",
  "console.start.invited": "Were you invited?",
  "console.start.invitedLink": "Sign in with the invited address",
  "console.start.err.name": "Enter a workspace name.",
  "console.start.err.slug": "Use 3 to 30 lowercase letters, numbers, or hyphens.",
  "console.start.err.slugTaken": "That address is already taken. Try another one.",
  "console.start.err.slugReserved": "That address can't be used. Try another one.",
  "console.start.err.url": "Check the site address. Example: https://example.com",
  "console.start.err.freeLimit": "Free includes 1 workspace. Use the one you already created.",
  "console.start.err.rateLimited": "You created too many in a short time. Try again in a moment.",
  "console.start.err.server": "Couldn't create it. Try again in a moment.",
  "console.start.setupTitle": "Add the widget",
  "console.start.setupDesc": "Send the sentence below to your coding AI as it is.",
  "console.start.waiting": "Waiting for the widget to show up on {host}",
  "console.start.seen": "The widget is live",
  "console.start.later": "I'll add it later",
  "console.start.toInbox": "Go to inbox",
  "console.workspaces.add": "New workspace",
  "console.workspaces.addFree": "Start your own workspace on Free",
  "console.workspaces.addFull": "Free includes 1 workspace",
  "console.workspaces.addUpgrade": "Learn about Partner",
  "common.add": "Add",
  "common.all": "All",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.copied": "Copied",
  "common.copy": "Copy",
  "common.delete": "Delete",
  "common.edit": "Edit",
  "common.loading": "Loading",
  "common.name": "Name",
  "common.none": "None",
  "common.retryFailed": "Couldn't save. Try again.",
  "common.save": "Save",
  "common.saved": "Saved.",
  "common.saving": "Saving...",
  "common.search": "Search",
  "common.send": "Send",
  "common.sendEmpty": "Enter a message",
  "common.sending": "Sending...",
  // ---- widget ----
  "widget.chat.back": "Back",
  "widget.chat.backToList": "Back to my conversations",
  "widget.chat.defaultGreeting": "Hi there. Feel free to ask us anything.",
  "widget.chat.historyMarker": "Earlier conversation history · {time}",
  "widget.chat.introTitle": "Contact {name}",
  "widget.chat.faqTitle": "Frequently asked questions",
  "widget.chat.faqTag": "FAQ",
  "widget.chat.loadingConversation": "Loading conversation",
  "widget.chat.messageLabel": "Message",
  "widget.chat.placeholder": "Type a message",
  "widget.chat.previewPlaceholder": "You can't send messages in preview",
  "widget.chat.offline": "You're offline. Reconnecting...",
  "widget.chat.resend": "Send again",
  "widget.chat.sampleCustomerMessage": "Hi. We'd like an organizational assessment next month. Could we start in the second week of December?",
  "widget.chat.sampleOperatorName": "Jiwon Lee",
  "widget.chat.sampleOperatorReply": "Thanks, we've reviewed the materials. We'll put together a proposed schedule and send it here by tomorrow morning.",
  "widget.chat.sendFailed": "Couldn't send",
  "widget.chat.typingSr": "{name} is typing",
  "widget.chat.newMessages": "{n} new messages",
  "widget.attach.clip": "Attach a file",
  "widget.attach.pending": "Attachments to send",
  "widget.attach.uploading": "Uploading",
  "widget.attach.remove": "Remove",
  "widget.attach.tooLarge": "{name} is over 10 MB, so it wasn't added",
  "widget.attach.tooMany": "You can send up to {n} at a time",
  "widget.attach.sendFailed": "Couldn't send",
  "widget.chat.today": "Today",
  "widget.chat.photo": "Photo from the team",
  "widget.chat.photoMine": "Photo from the customer",
  "widget.error.codeExpired": "This code has expired. Please request a new one.",
  "widget.error.codeMismatch": "That code is incorrect. Please try again.",
  "widget.error.generic": "Something went wrong. Please try again.",
  "widget.error.invalidEmail": "Please enter a valid email address.",
  "widget.error.loadFailed": "We couldn't load this screen.",
  "widget.error.previewUnavailable": "This isn't available in preview.",
  "widget.error.reload": "Reload",
  "widget.error.tooManyAttempts": "Too many attempts. Please request a new code.",
  "widget.error.tooManyCodes": "You can't request more codes right now. Please try again later.",
  "widget.home.allConversations": "All my conversations ({count})",
  "widget.home.changeContact": "Change",
  "widget.home.closeWidget": "Close widget",
  "widget.home.dayFri": "Fri",
  "widget.home.dayMon": "Mon",
  "widget.home.daySat": "Sat",
  "widget.home.daySun": "Sun",
  "widget.home.dayThu": "Thu",
  "widget.home.dayTue": "Tue",
  "widget.home.dayWed": "Wed",
  "widget.home.hoursEveryDay": "Every day",
  "widget.home.hoursWeekdays": "Weekdays",
  "widget.home.navHome": "Home",
  "widget.home.navLabel": "Widget menu",
  "widget.home.navMyConversations": "My conversations",
  "widget.home.navUnreadSr": ", {count} new replies",
  "widget.home.navUnreadSr#one": ", {count} new reply",
  "widget.home.newConversation": "New conversation",
  "widget.home.notVerified": "Not verified",
  "widget.home.openConversationsTitle": "Open conversations",
  "widget.home.poweredBy": "Add it to your service",
  "widget.home.recoverLink": "Load conversations from another device",
  "widget.home.sentByMe": "You",
  "widget.home.statusAway": "Away",
  "widget.home.statusOnline": "Online",
  "widget.home.unreadReplyAria": "Unread reply",
  "widget.home.verified": "Verified",
  "widget.home.verify": "Verify",
  "widget.launcher.label": "Contact us",
  "widget.list.awaitingReply": "Waiting for reply",
  "widget.list.closed": "Closed",
  "widget.list.emptyClosed": "You have no closed conversations.",
  "widget.list.emptyOpen": "You have no open conversations.",
  "widget.list.newReply": "New reply",
  "widget.list.newReplyFrom": "New reply from {name}",
  "widget.list.replied": "Replied",
  "widget.list.sampleClosedPreview": "We'll go ahead with option 2 from your quote.",
  "widget.list.sampleClosedTitle": "Request to proceed with quote option 2",
  "widget.list.sampleTitle": "Scheduling an organizational assessment next month",
  "widget.list.tabClosed": "Closed {count}",
  "widget.list.tabOpen": "Open {count}",
  "widget.list.tabsLabel": "Conversation status",
  "widget.list.untitled": "Conversation",
  "widget.list.yesterday": "Yesterday",
  "widget.install.title": "quiry",
  "widget.install.lead": "Leave your question and forget about it. quiry tells you when a reply arrives.",
  "widget.install.button": "Install the quiry app",
  "widget.install.continue": "Continue in browser",
  "widget.install.stay": "Continue here",
  "widget.install.open": "Open quiry.me",
  "widget.install.step1": "Tap the Share button at the bottom of Safari",
  "widget.install.step2": "Choose Add to Home Screen",
  "widget.install.step3": "Tap Add at the top right",
  "widget.app.back": "Back to services",
  "widget.app.convsTitle": "Conversations",
  "widget.notify.appEnable": "Turn on app notifications",
  "widget.notify.appOn": "App notifications are on",
  "widget.notify.orEmail": "Or by email",
  "widget.notify.body": "We'll email you even if you close this window.",
  "widget.notify.contactInfoTitle": "Contact info for notifications",
  "widget.notify.currentContact": "You're currently getting notifications at {contact}.",
  "widget.notify.emailLabel": "Email",
  "widget.notify.newEmailTitle": "Enter your new email",
  "widget.notify.saveFailed": "We couldn't save it. Please try again.",
  "widget.notify.skip": "Maybe later",
  "widget.notify.submit": "Notify me",
  "widget.notify.title": "Want us to let you know when we reply?",
  "widget.verify.attemptsHint": "You can try up to 5 times",
  "widget.verify.codeHeading": "Enter the 6-digit code",
  "widget.verify.codeLabel": "Verification code",
  "widget.verify.codeResent": "We sent a new code to {email}.",
  "widget.verify.codeSent": "We sent a code to {email}.",
  "widget.verify.confirmCode": "Verify code",
  "widget.verify.digitAria": "Digit {n}",
  "widget.verify.emailCodeAria": "Verification code {code}",
  "widget.verify.emailCodeLine": "Verification code: {code}",
  "widget.verify.emailFootNote": "If you didn't request this, you can ignore this email. Please don't share this code with anyone.",
  "widget.verify.emailHeading": "Enter the email you used when you contacted us",
  "widget.verify.emailHelp": "We'll send a verification code to this email.",
  "widget.verify.emailInstruction": "Please enter it in the chat window. It's valid for 10 minutes.",
  "widget.verify.emailPreheader": "Please enter it within 10 minutes.",
  "widget.verify.emailSentBy": "Sent via {brand}",
  "widget.verify.emailSubject": "Your {brand} verification code: {code}",
  "widget.verify.getCode": "Get verification code",
  "widget.verify.recoverTitle": "Load past conversations",
  "widget.verify.reenterEmail": "Re-enter email",
  "widget.verify.resendCode": "Resend code",
  "widget.verify.spamHint": "Can't find the email? Check your spam folder.",
  "widget.verify.verifyEmailTitle": "Verify email",
  "console.compose.attach": "Attach files",
  "console.compose.attachRemove": "Remove {name}",
  "console.compose.attachUploading": "Uploading",
  "console.compose.attachTooBig": "Files can be up to {size}MB.",
  "console.compose.attachTooMany": "You can send up to {count} at a time.",
  "console.compose.attachBadType": "This file type can't be sent.",
  "console.compose.attachFailed": "Couldn't upload. Try again.",
  // ---- console ----
  "console.common.assignee": "Assignee",
  "console.common.channelTalk": "Channel Talk",
  "console.common.contactInfo": "Contact info",
  "console.common.conversationCount": "{count} conversations",
  "console.common.conversationCount#one": "{count} conversation",
  "console.common.conversations": "Conversations",
  "console.common.customer": "Customer",
  "console.att.prev": "Previous image",
  "console.att.next": "Next image",
  "console.att.download": "Download original",
  "console.att.close": "Close",
  "console.att.open": "View {name}",
  "console.common.customerDetails": "Customer details",
  "console.common.customerHistory": "Customer history",
  "console.common.customerList": "Customer list",
  "console.common.customerNote": "Customer note",
  "console.common.device.generic": "Device",
  "console.common.device.unknown": "Unknown device",
  "console.common.email": "Email",
  "console.common.error.badRequest": "Check what you entered.",
  "console.common.error.forbidden": "You don't have permission. Ask an admin for a permission group.",
  "console.common.error.notFound": "Couldn't find the conversation or customer.",
  "console.common.error.serverError": "Something went wrong. Try again in a moment.",
  "console.common.error.unauthorized": "Your session expired. Log in again.",
  "console.common.firstVisit": "First visit",
  "console.common.lastConversation": "Last conversation",
  "console.common.lastSeen": "Last seen",
  "console.common.memberFallback": "Former member",
  "console.common.mobile": "Mobile",
  "console.common.name": "Name",
  "console.common.noContent": "No content",
  "console.common.noConversations": "No conversations",
  "console.common.saveFailed": "Couldn't save. Try again.",
  "console.common.sites": "Sites",
  "console.common.source": "Source",
  "console.common.status.closed": "Closed",
  "console.common.status.open": "Open",
  "console.common.status.snoozed": "Snoozed",
  "console.common.switchOff": "Off",
  "console.common.switchOn": "On",
  "console.common.unassigned": "Unassigned",
  "console.common.unnamedCustomer": "Unnamed customer",
  "console.common.userId": "User ID",
  "console.common.verified": "Verified",
  "console.contactDetail.verifiedTip": "Email verified by code · {date}",
  "console.contactDetail.verifiedTipNoDate": "Email verified by code",
  "console.common.viewing": "Viewing",
  "console.common.waitingForReply": "Waiting for reply",
  "console.common.widget": "Widget",
  "console.common.site": "Site",
  "console.compose.hint": "{enter} to send · {shift}+{enter} for new line",
  "console.compose.coTyping": "{name} is writing a reply in this conversation",
  "console.chat.typingSr": "{name} is typing",
  "console.chat.typingPreview": "Typing...",
  "console.chat.newMessages": "{n} new messages",
  "console.chat.sendFailed": "Couldn't send",
  "console.chat.resend": "Send again",
  "console.compose.hintSwitch": "{tab} to switch between reply and note",
  "console.compose.internalNote": "Internal note",
  "console.compose.noPermission": "You don't have permission to reply. Ask an admin for a permission group.",
  "console.compose.notePlaceholder": "Note visible only to your team",
  "console.compose.reply": "Reply",
  "console.compose.replyPlaceholder": "Reply to {name}",
  "console.compose.replyTab": "Reply to customer",
  "console.compose.closedNoteReply": "This conversation is closed. Sending a reply reopens it.",
  "console.compose.closedNoteNote": "This conversation is closed. Notes keep it closed.",
  "console.compose.saveNote": "Save note",
  "console.compose.targetLabel": "Compose mode",
  "console.contactDetail.activity.assigned": "Assignee set",
  "console.contactDetail.activity.assignedTo": "Assigned to {name}",
  "console.contactDetail.activity.closed": "Conversation closed",
  "console.contactDetail.activity.closedBy": "{name} closed the conversation",
  "console.contactDetail.activity.edited": "Customer details edited",
  "console.contactDetail.activity.editedBy": "{name} edited customer details",
  "console.contactDetail.activity.emailLeft": "Left an email address",
  "console.contactDetail.activity.emailNotice": "Reply notification sent by email",
  "console.contactDetail.activity.emailVerified": "Email verified",
  "console.contactDetail.activity.firstReply": "{name} sent the first reply",
  "console.contactDetail.activity.merged": "Merged with another customer",
  "console.contactDetail.activity.mobileLeft": "Left a mobile number",
  "console.contactDetail.activity.mobileVerified": "Mobile verified",
  "console.contactDetail.activity.reopened": "Conversation reopened",
  "console.contactDetail.activity.reopenedBy": "{name} reopened the conversation",
  "console.contactDetail.activity.smsNotice": "Reply notification sent by SMS",
  "console.contactDetail.activity.snoozed": "Conversation snoozed",
  "console.contactDetail.activity.snoozedBy": "{name} snoozed the conversation",
  "console.contactDetail.activity.started": "Conversation started",
  "console.contactDetail.activity.startedOn": "Conversation started on {site}",
  "console.contactDetail.addNote": "Add note",
  "console.contactDetail.allActivity": "View all activity",
  "console.contactDetail.back": "Back to customers",
  "console.contactDetail.devicesCount": "Devices {count}",
  "console.contactDetail.dupSameEmail": "Same email: {value}",
  "console.contactDetail.dupSameMobile": "Same mobile: {value}",
  "console.contactDetail.dupTitle": "{count} possible duplicates",
  "console.contactDetail.dupTitle#one": "{count} possible duplicate",
  "console.contactDetail.firstPage": "First page visited",
  "console.contactDetail.kpi.avgFirstReply": "Avg. first response",
  "console.contactDetail.kpi.count": "{count}",
  "console.contactDetail.kpi.count#one": "{count}",
  "console.contactDetail.kpi.lastNotice": "Last sent {date}",
  "console.contactDetail.kpi.noReplies": "No replies yet",
  "console.contactDetail.kpi.noticeCount": "{count} sent",
  "console.contactDetail.kpi.noticeCount#one": "{count} sent",
  "console.contactDetail.kpi.notices": "Notifications",
  "console.contactDetail.kpi.openClosed": "{open} open · {closed} closed",
  "console.contactDetail.kpi.replied": "Replied to {count} conversations",
  "console.contactDetail.kpi.replied#one": "Replied to {count} conversation",
  "console.contactDetail.merge": "Merge into this customer",
  "console.contactDetail.mergeConfirm": "Click again to merge",
  "console.contactDetail.mergeWarning": "Merging can't be undone.",
  "console.contactDetail.merging": "Merging...",
  "console.contactDetail.messageCount": "{count} messages",
  "console.contactDetail.messageCount#one": "{count} message",
  "console.contactDetail.noActivity": "No activity",
  "console.contactDetail.notFound": "Customer not found.",
  "console.contactDetail.openActive": "Go to open conversation",
  "console.contactDetail.piiHidden": "Some contact info is hidden.",
  "console.contactDetail.previewMember": "Member: {preview}",
  "console.contactDetail.profileSummary": "First visit {date} · {count} conversations",
  "console.contactDetail.profileSummary#one": "First visit {date} · {count} conversation",
  "console.contactDetail.recentActivity": "Recent activity",
  "console.contactDetail.registeredUser": "Registered user",
  "console.contactDetail.tab.activity": "Activity",
  "console.contactDetail.tab.overview": "Overview",
  "console.contactDetail.viewAllConversations": "View all {count}",
  "console.contactDetail.viewAllConversations#one": "View all {count}",
  "console.contactDetail.views": "Views",
  "console.contactPanel.devices": "Devices",
  "console.contactPanel.nameAndNote": "Name and customer note",
  "console.contactPanel.noPiiPermission": "You don't have permission to view personal info.",
  "console.contactPanel.otherConversations": "{count} other conversations",
  "console.contactPanel.otherConversations#one": "{count} other conversation",
  "console.contactPanel.files": "{count} files in this conversation",
  "console.contactPanel.files#one": "{count} file in this conversation",
  "console.contactPanel.saved": "Saved",
  "console.contactPanel.startPage": "Start page",
  "console.contactPanel.started": "Started",
  "console.contactPanel.summary": "{count} conversations · First seen {date}",
  "console.contactPanel.summary#one": "{count} conversation · First seen {date}",
  "console.contactPanel.thisConversation": "This conversation",
  "console.contacts.appliedFilters": "Applied filters",
  "console.contacts.chip.assignee": "Assignee: {name}",
  "console.contacts.chip.firstVisit": "First visit: {period}",
  "console.contacts.chip.lastSeen": "Last seen: {period}",
  "console.contacts.chip.search": "Search: {query}",
  "console.contacts.chip.site": "Site: {name}",
  "console.contacts.chip.source": "Source: {source}",
  "console.contacts.clearAll": "Clear all",
  "console.contacts.allClosed": "All closed",
  "console.contacts.convCount": "{count}",
  "console.contacts.convCount#one": "{count}",
  "console.contacts.contactFacet.hasEmail": "Has email",
  "console.contacts.contactFacet.hasMobile": "Has mobile",
  "console.contacts.deleteSavedSearch": "Delete {name}",
  "console.contacts.empty": "No customers yet",
  "console.contacts.facet.status": "Conversation status",
  "console.contacts.filters": "Filters",
  "console.contacts.matchedCount": "{matched} of {total} customers",
  "console.contacts.noMatch": "No customers match these filters",
  "console.contacts.noPermission": "You don't have permission to view customers. Ask an admin for a permission group.",
  "console.contacts.openCount": "{count} open",
  "console.contacts.openCount#one": "{count} open",
  "console.contacts.period.30d": "Last 30 days",
  "console.contacts.period.7d": "Last 7 days",
  "console.contacts.period.90d": "Last 90 days",
  "console.contacts.period.today": "Today",
  "console.contacts.quickViews": "Quick views",
  "console.contacts.removeFilter": "Remove",
  "console.contacts.reset": "Reset",
  "app.signin.appName": "콰이어리(quiry)",
  "app.signin.headA": "Questions sent everywhere,",
  "app.signin.headB": "answers in one place",
  "app.signin.email": "Email",
  "app.signin.emailPh": "name@company.com",
  "app.signin.send": "Get a verification code",
  "app.signin.terms": "Terms of Service",
  "app.signin.privacy": "Privacy Policy",
  "app.signin.back": "Back",
  "app.signin.verifyA": "Enter the 6-digit code",
  "app.signin.verifyB": "we emailed you",
  "app.signin.sentTo": "We sent a code to {email}.",
  "app.signin.codeLabel": "Verification code",
  "app.signin.digit": "Digit {n}",
  "app.signin.valid": "Enter it within 10 minutes",
  "app.signin.resend": "Resend code",
  "app.signin.resent": "We sent the code again.",
  "app.signin.login": "Sign in",
  "app.signin.spam": "If you can't find the email, check your spam folder.",
  "app.signin.retype": "Use a different email",
  "app.signin.deco1Who": "Proofer",
  "app.signin.deco1": "We sent you the schedule.",
  "app.signin.deco2Who": "pofol",
  "app.signin.deco2": "I uploaded a revised version.",
  "app.signin.deco3Who": "HR Avengers",
  "app.signin.deco3": "Confirmed for Tuesday at 3.",
  "app.signin.err.invalid_email": "Check your email address.",
  "app.signin.err.too_many_codes": "You asked for codes too often. Try again in a moment.",
  "app.signin.err.code_expired": "The code has expired. Request a new one.",
  "app.signin.err.code_mismatch": "That code doesn't match. Check it and try again.",
  "app.signin.err.too_many_attempts": "Too many attempts. Request a new code.",
  "app.signin.err.generic": "Something went wrong. Try again in a moment.",
  "console.contacts.filterBtn": "Filters {n}",
  "console.contacts.viewResults": "View {count}",
  "console.contacts.seenShort": "Seen",
  "console.contacts.moreSites": "Show {n} more",
  "console.contacts.filtersLabel": "Search and filters",
  "console.contacts.saveSearch": "Save search",
  "console.contacts.savedSearchAllName": "All customers",
  "console.contacts.savedSearchDefaultName": "Saved search",
  "console.contacts.savedSearches": "Saved searches",
  "console.contacts.searchLabel": "Search customers",
  "console.contacts.searchPlaceholder": "Name or message",
  "console.contacts.searchPlaceholderPii": "Name, email, mobile, or message",
  "console.contacts.selectedCount": "{count} selected",
  "console.contacts.selectedCount#one": "{count} selected",
  "console.contacts.snoozedCount": "{count} snoozed",
  "console.contacts.snoozedCount#one": "{count} snoozed",
  "console.contacts.sort": "Sort",
  "console.contacts.sort.conv": "Recent conversations",
  "console.contacts.sort.first": "Newest first visit",
  "console.contacts.sort.name": "Name",
  "console.contacts.sort.seen": "Recently seen",
  "console.contacts.status.none": "No conversations",
  "console.contacts.title": "Customers",
  "console.contacts.totalCount": "{count} customers",
  "console.contacts.totalCount#one": "{count} customer",
  "console.contacts.truncated": "Showing the first {count} customers. Narrow your filters.",
  "console.contacts.unknown": "Unknown",
  "console.contacts.view.dup": "Possible duplicates",
  "console.contacts.view.new": "New in last 7 days",
  "console.contacts.view.open": "Open conversations",
  "console.contacts.view.verified": "Verified contact info",
  "console.contacts.waitingFor": "Waiting {duration}",
  "console.conversation.assigneeOption": "Assigned to {name}",
  "console.conversation.assigneeOptionMe": "Assigned to {name} (you)",
  "console.conversation.assigneeChange": "Assignee {name}, change",
  "console.conversation.close": "Close",
  "console.conversation.back": "Back to list",
  "console.conversation.emailVerified": "Email verified",
  "console.conversation.label": "Conversation",
  "console.conversation.migrationRecord": "Migration record",
  "console.conversation.mobileVerified": "Mobile verified",
  "console.conversation.noEarlierMessages": "Earlier messages not available",
  "console.conversation.noteHeader": "Internal note · {name}",
  "console.conversation.noticeKind.email": "email",
  "console.conversation.noticeKind.sms": "SMS",
  "console.conversation.noticeKind.webPush": "browser",
  "console.conversation.noticeKind.webhook": "webhook",
  "console.conversation.noticeSent": "Sent {kind} notification to customer",
  "console.conversation.reopen": "Reopen",
  "console.conversation.snooze": "Snooze",
  "console.conversation.snooze1h": "1 hour",
  "console.conversation.snooze3d": "3 days",
  "console.conversation.snooze3h": "3 hours",
  "console.conversation.snoozeTomorrow": "Tomorrow at 9 AM",
  "console.conversation.snoozedUntil": "Snoozed · Until {date}",
  "console.conversation.viewers": "{names} are viewing",
  "console.conversation.viewers#one": "{names} is viewing",
  "console.inbox.allWidgets": "All sites",
  "console.inbox.filter.mine": "Assigned to me",
  "console.inbox.filter.unread": "Unread",
  "console.inbox.filtersLabel": "Conversation filters",
  "console.inbox.install.title": "Install the app to get notifications",
  "console.inbox.install.body": "Add quiry to your home screen to get phone notifications for new conversations and customer messages.",
  "console.inbox.install.how": "How to install",
  "console.inbox.install.dismiss": "Dismiss",
  "console.inbox.install.pushTitle": "Get notified about new conversations?",
  "console.inbox.install.pushBody": "Turn on notifications on this device to hear right away about new conversations and customer messages.",
  "console.inbox.install.pushOn": "Turn on notifications",
  "console.inbox.install.later": "Later",
  "console.inbox.install.dialogTitle": "Add to Home Screen",
  "console.inbox.install.dialogLead": "You can only get phone notifications from the installed app. iPhone needs iOS 16.4 or later.",
  "console.inbox.install.step1": "Tap the Share button at the bottom of Safari",
  "console.inbox.install.step1Hint": "It's the square with an arrow pointing up",
  "console.inbox.install.step2": "Tap \"Add to Home Screen\"",
  "console.inbox.install.step2Hint": "If you don't see it, scroll down the list",
  "console.inbox.install.step3": "Open the quiry app on your home screen and turn on notifications",
  "console.inbox.install.step3Hint": "You may need to sign in again in the app",
  "console.inbox.install.done": "Got it",
  "console.inbox.listLabel": "Conversation list",
  "console.inbox.metaMigrated": "{assignee} · Migrated from Channel Talk",
  "console.inbox.noPermission": "You don't have permission to view conversations. Ask an admin for a permission group.",
  "console.inbox.wrongAccount": "This link was sent to a different account. Sign in with the account that received the notification to view the conversation.",
  "console.inbox.wrongAccountAction": "Log out and sign in again",
  "console.inbox.noResults": "No results",
  "console.inbox.notFound": "Conversation not found, or you don't have permission to view it",
  "console.inbox.previewMe": "You: {preview}",
  "console.inbox.searchPlaceholder": "Search name, email, or message",
  "console.inbox.selectConversation": "Select a conversation",
  "console.inbox.statusLabel": "Status",
  "console.inbox.title": "Inbox",
  "console.inbox.unreadCount": "{count} unread",
  "console.inbox.unreadCount#one": "{count} unread",
  "console.inbox.widgetsLabel": "Sites",
  "console.login.withdrawn": "This account has been withdrawn.",
  "console.login.failed": "Couldn't log you in. Request a new login link.",
  "console.login.google": "Log in with Google",
  "console.login.googleFailed": "Couldn't log in with Google. Get a login link by email instead.",
  "console.login.linkSent": "We sent you a login link. Check your inbox at {email} and click the link.",
  "console.login.or": "or",
  "console.login.rateLimited": "Try again in a moment.",
  "console.login.sendFailed": "Couldn't send the email. Try again.",
  "console.login.sendLink": "Email me a login link",
  "console.login.title": "Log in to console",
  "console.shell.accountButton": "My account, {name}",
  "console.shell.accountMenu": "My account",
  "console.shell.logoLabel": "{workspace}, Inbox",
  "console.shell.logout": "Log out",
  "console.shell.navUnread": "{label}, {count} unread",
  "console.shell.navUnread#one": "{label}, {count} unread",
  "console.shell.profile": "Profile",
  "console.shell.railLabel": "Console menu",
  "console.shell.settings": "Settings",
  "console.shell.workspaceDenied": "You don't have access to this workspace. Ask an admin to invite you.",
  "console.shell.workspaceOwner": "{workspace} · Owner",
  "console.shell.workspaces": "Workspaces",
  "console.skeleton.loadingConversation": "Loading conversation",
  "console.skeleton.loadingConversationList": "Loading conversations",
  "console.skeleton.loadingCustomerDetails": "Loading customer details",
  "console.skeleton.loadingCustomerHistory": "Loading customer history",
  "console.skeleton.loadingCustomerList": "Loading customers",
  "console.time.days": "{count}d",
  "console.time.days#one": "{count}d",
  "console.time.daysHours": "{days}d {hours}h",
  "console.time.hours": "{count}h",
  "console.time.hours#one": "{count}h",
  "console.time.hoursMinutes": "{hours}h {minutes}m",
  "console.time.intlLocale": "en-US",
  "console.time.minutes": "{count}m",
  "console.time.minutes#one": "{count}m",
  // ---- settings ----
  "settings.general.agentAvatarHint": "Each member's photo is the one they set in Profile",
  "settings.general.agentAvatarLogo": "Workspace logo",
  "settings.general.agentAvatarMember": "Member photo",
  "settings.general.agentAvatarTitle": "Photo shown to customers",
  "settings.general.agentNameCompany": "Company name only",
  "settings.general.agentNameCompanyAndName": "Company and member name",
  "settings.general.agentNameHint": "How the name of the member who replied appears in the widget, notification emails, and SMS",
  "settings.general.agentNameName": "Member name only",
  "settings.general.agentNameTitle": "Name shown to customers",
  "settings.general.businessDays": "Business days",
  "settings.general.businessHours": "Business hours",
  "settings.general.currentLogo": "Current logo",
  "settings.general.day.fri": "Fri",
  "settings.general.day.mon": "Mon",
  "settings.general.day.sat": "Sat",
  "settings.general.day.sun": "Sun",
  "settings.general.day.thu": "Thu",
  "settings.general.day.tue": "Tue",
  "settings.general.day.wed": "Wed",
  "settings.general.end": "End",
  "settings.general.errorNameOrHours": "Enter a name and set the start time before the end time.",
  "settings.general.errorTimezone": "Choose a time zone from the list.",
  "settings.general.from": "to",
  "settings.general.hours": "Hours",
  "settings.general.logo": "Logo",
  "settings.general.logoHint": "PNG, SVG, JPG, WebP · 800KB max",
  "settings.general.previewGreeting": "Hello",
  "settings.general.removeLogo": "Remove",
  "settings.general.start": "Start",
  "settings.general.timezone": "Time zone",
  "settings.general.tz.hoChiMinh": "(GMT+07:00) Ho Chi Minh City",
  "settings.general.tz.london": "(GMT+00:00) London",
  "settings.general.tz.losAngeles": "(GMT-08:00) Los Angeles",
  "settings.general.tz.newYork": "(GMT-05:00) New York",
  "settings.general.tz.seoul": "(GMT+09:00) Seoul",
  "settings.general.tz.singapore": "(GMT+08:00) Singapore",
  "settings.general.tz.tokyo": "(GMT+09:00) Tokyo",
  "settings.general.until": "",
  "settings.general.uploadFile": "Upload file",
  "settings.general.workspace": "Workspace",
  "settings.groups.addMembers": "Add members",
  "settings.groups.areaWidget": "Widgets",
  "settings.groups.create": "Create",
  "settings.groups.deleteGroup": "Delete group",
  "settings.groups.deleteHint": "Deleting a group also removes these permissions from its members.",
  "settings.groups.deleted": "Deleted.",
  "settings.groups.description": "Description",
  "settings.groups.errorDuplicate": "A group with that name already exists. Enter a different name.",
  "settings.groups.errorName": "Enter a name.",
  "settings.groups.groupName": "Group name",
  "settings.groups.listLabel": "Permission group list",
  "settings.groups.memberCount": "{count} members",
  "settings.groups.memberCount#one": "{count} member",
  "settings.groups.new": "New group",
  "settings.groups.noName": "No name",
  "settings.groups.permCount": "{count} permissions",
  "settings.groups.permCount#one": "{count} permission",
  "settings.groups.sectionConversation": "Conversations",
  "settings.groups.sectionMembers": "Members & permissions",
  "settings.groups.sectionSite": "Site settings",
  "settings.groups.sitePerms": "Site permissions",
  "settings.groups.workspacePerms": "Workspace permissions",
  "settings.groups.applySites": "Sites it applies to",
  "settings.groups.scopeAll": "All sites",
  "settings.groups.scopeSome": "Selected sites only",
  "settings.groups.allSites": "All sites",
  "settings.groups.siteCount": "{count} sites",
  "settings.groups.siteCount#one": "{count} site",
  "settings.groups.selectAll": "Select all",
  "settings.groups.selectAllOf": "Select all {name}",
  "settings.groups.errorSites": "Select at least one site.",
  "settings.permissions.site_settings_read.label": "View site settings",
  "settings.permissions.site_settings_read.hint": "Can view site settings and the install code",
  "settings.permissions.site_manage.label": "Manage sites",
  "settings.permissions.site_manage.hint": "Can create sites and change allowed domains and settings",
  "settings.permissions.site_design.label": "Edit design",
  "settings.permissions.site_design.hint": "Can change the site widget's colors, launcher, and preview",
  "settings.groups.selectedCount": "{count} of {total} selected",
  "settings.members.applied": "Changes applied.",
  "settings.members.cancelInvite": "Cancel invite",
  "settings.members.change": "Change",
  "settings.members.colStatus": "Status",
  "settings.members.deletedGroup": "Deleted group",
  "settings.members.errorEmail": "Check the email address.",
  "settings.members.errorOwner": "The workspace owner can't be suspended or removed.",
  "settings.members.groupsDialogAria": "{name}'s permission groups",
  "settings.members.inviteExpiry": "Invites expire after 14 days.",
  "settings.members.inviteSection": "Invite",
  "settings.members.inviteUntil": "Valid until {date}",
  "settings.members.invited": "Invite sent.",
  "settings.members.noGroups": "No groups",
  "settings.members.owner": "Owner",
  "settings.members.pendingInvites": "Pending invites",
  "settings.members.remove": "Remove",
  "settings.members.sendInvite": "Send invite",
  "settings.members.statusActive": "Active",
  "settings.members.statusSuspended": "Suspended",
  "settings.members.suspend": "Suspend",
  "settings.members.unsuspend": "Reactivate",
  "settings.nav.ariaLabel": "Settings menu",
  "settings.nav.general": "Basics",
  "settings.nav.groupAccount": "My account",
  "settings.nav.groupPeople": "People",
  "settings.nav.groups": "Permission groups",
  "settings.nav.members": "Members",
  "settings.nav.notifications": "Notifications",
  "settings.nav.profile": "Profile",
  "settings.nav.theme": "Theme",
  "settings.nav.title": "Settings",
  "settings.nav.tokens": "API tokens",
  "settings.nav.widgets": "Widgets & install",
  "settings.notifications.activeWindowSec": "Active viewing window",
  "settings.notifications.addWebhook": "Add webhook",
  "settings.notifications.audience.contact": "Customers",
  "settings.notifications.browserNotifications": "Browser notifications",
  "settings.notifications.changeInProfile": "Change in Profile",
  "settings.notifications.colActions": "Actions",
  "settings.notifications.colEnabled": "Enabled",
  "settings.notifications.colMethod": "Method",
  "settings.notifications.colRecipients": "Recipients",
  "settings.notifications.colWhen": "When",
  "settings.notifications.comingSoon": "Coming soon",
  "settings.notifications.contactChannels": "How to notify customers",
  "settings.notifications.debounceSec": "Member notification batching window",
  "settings.notifications.defaults": "Notification intervals",
  "settings.notifications.addWebhookAll": "Add webhook to all sites",
  "settings.notifications.delaySec": "Customer notification delay after a reply",
  "settings.notifications.emailNotifications": "Email notifications",
  "settings.notifications.emailSaved": "Email notifications saved.",
  "settings.notifications.kind.email": "Email",
  "settings.notifications.kind.sms": "SMS",
  "settings.notifications.kind.webPush": "Browser",
  "settings.notifications.kind.webhook": "Other services (webhook)",
  "settings.notifications.minIntervalSec": "Minimum gap between customer notifications",
  "settings.notifications.mine": "My notifications",
  "settings.notifications.sites": "Sites to get alerts for",
  "settings.notifications.sitesNone": "No sites available for alerts.",
  "settings.notifications.sitesSaved": "Saved the sites.",
  "settings.notifications.methods": "Delivery methods",
  "settings.notifications.noEmailChannel": "There's no email notification channel. Ask an admin to set one up.",
  "settings.notifications.noPermission": "You don't have permission to view this. Ask an admin for a permission group.",
  "settings.notifications.noneEnabled": "You don't have any notifications turned on.",
  "settings.notifications.outgoing": "Outgoing notifications",
  "settings.notifications.receive": "Receive",
  "settings.notifications.result.failed": "failed",
  "settings.notifications.result.httpError": "failed: the webhook URL returned an error",
  "settings.notifications.result.notSent": "not sent",
  "settings.notifications.result.sent": "sent",
  "settings.notifications.result.subscriptionGone": "this browser no longer accepts notifications, so it was turned off",
  "settings.notifications.seconds": "sec",
  "settings.notifications.sendTest": "Send test notification",
  "settings.notifications.skipped.adapterNotRegistered": "not sent: currently unavailable",
  "settings.notifications.skipped.invalidTarget": "not sent: the destination is invalid",
  "settings.notifications.skipped.noEmail": "not sent: no email address to send to",
  "settings.notifications.skipped.noSubscription": "not sent: no browser has notifications turned on",
  "settings.notifications.skipped.noUrl": "not sent: no webhook URL",
  "settings.notifications.skipped.smsNotConfigured": "not sent: coming soon",
  "settings.notifications.skipped.vapidNotConfigured": "not sent: browser notifications aren't set up",
  "settings.notifications.smsNotifications": "SMS notifications",
  "settings.notifications.subscriptionDeleted": "Subscription deleted.",
  "settings.notifications.testBody": "This is a test notification from quiry.",
  "settings.notifications.testItem": "{channel}: {result}",
  "settings.notifications.testSummary": "Test notification: {results}",
  "settings.notifications.testTitle": "Test notification",
  "settings.notifications.type.conversationOpened": "New conversation",
  "settings.notifications.type.messageFromContact": "New customer message",
  "settings.notifications.typesAria": "Notifications to receive",
  "settings.notifications.webhook": "Webhook",
  "settings.notifications.webhookAdded": "Webhook added.",
  "settings.notifications.webhookDeleted": "Webhook deleted.",
  "settings.notifications.webhookUrlChanged": "Webhook URL updated.",
  "settings.notifications.when.contact": "Member replies",
  "settings.notifications.when.operator": "New conversations, customer messages",
  "settings.permissions.api_token_manage.hint": "Can create and delete API tokens",
  "settings.permissions.api_token_manage.label": "Manage API tokens",
  "settings.permissions.audit_read.hint": "Can view the activity log of who changed what and when",
  "settings.permissions.audit_read.label": "View activity log",
  "settings.permissions.contact_delete.hint": "Can delete customers and their conversations. This can't be undone",
  "settings.permissions.contact_delete.label": "Delete customers",
  "settings.permissions.contact_edit.hint": "Can edit customer names and notes",
  "settings.permissions.contact_edit.label": "Edit customer details",
  "settings.permissions.contact_export.hint": "Can download the customer list as a file",
  "settings.permissions.contact_export.label": "Export customers",
  "settings.permissions.contact_merge.hint": "Can merge records of the same person into one customer",
  "settings.permissions.contact_merge.label": "Merge customers",
  "settings.permissions.contact_pii_read.hint": "Can view customers' email addresses and mobile numbers",
  "settings.permissions.contact_pii_read.label": "View full contact info",
  "settings.permissions.contact_read.hint": "Can view the customer list and customer profiles",
  "settings.permissions.contact_read.label": "View customers",
  "settings.permissions.conversation_assign.hint": "Can set or change the assignee of a conversation",
  "settings.permissions.conversation_assign.label": "Assign conversations",
  "settings.permissions.conversation_delete.hint": "Can delete conversations and their message history. This can't be undone",
  "settings.permissions.conversation_delete.label": "Delete conversations",
  "settings.permissions.conversation_note.hint": "Can leave internal notes that customers can't see",
  "settings.permissions.conversation_note.label": "Write internal notes",
  "settings.permissions.conversation_read_all.hint": "Can view every conversation and message, whoever the assignee is",
  "settings.permissions.conversation_read_all.label": "View all conversations",
  "settings.permissions.conversation_read_assigned.hint": "Can view only conversations assigned to them",
  "settings.permissions.conversation_read_assigned.label": "View assigned conversations",
  "settings.permissions.conversation_reply.hint": "Can send replies to customers",
  "settings.permissions.conversation_reply.label": "Reply to customers",
  "settings.permissions.conversation_status.hint": "Can snooze, close, or reopen conversations",
  "settings.permissions.conversation_status.label": "Change conversation status",
  "settings.permissions.member_invite.hint": "Can invite members by email",
  "settings.permissions.member_invite.label": "Invite members",
  "settings.permissions.member_read.hint": "Can view the member list",
  "settings.permissions.member_read.label": "View members",
  "settings.permissions.member_remove.hint": "Can remove members from the workspace",
  "settings.permissions.member_remove.label": "Remove members",
  "settings.permissions.notification_adapter_manage.hint": "Can turn outgoing notifications on and off and manage webhooks",
  "settings.permissions.notification_adapter_manage.label": "Manage notification channels",
  "settings.permissions.notification_rule_manage.hint": "Can change the workspace's notification defaults",
  "settings.permissions.notification_rule_manage.label": "Manage notification rules",
  "settings.permissions.notification_subscribe_self.hint": "Can choose which email and browser notifications they receive",
  "settings.permissions.notification_subscribe_self.label": "Manage my notifications",
  "settings.permissions.permission_group_assign.hint": "Can give or remove permission groups for members",
  "settings.permissions.permission_group_assign.label": "Assign member permissions",
  "settings.permissions.permission_group_manage.hint": "Can create permission groups and change their permissions",
  "settings.permissions.permission_group_manage.label": "Manage permission groups",
  "settings.permissions.theme_manage.hint": "Can change the widget's colors, logo, and position",
  "settings.permissions.theme_manage.label": "Edit theme",
  "settings.permissions.widget_manage.hint": "Can create widgets and change allowed domains and settings",
  "settings.permissions.widget_manage.label": "Manage widgets",
  "settings.permissions.widget_read.hint": "Can view widget settings and install code",
  "settings.permissions.widget_read.label": "View widget settings",
  "settings.permissions.workspace_delete.hint": "Can delete the workspace and all its data. This can't be undone",
  "settings.permissions.workspace_delete.label": "Delete workspace",
  "settings.permissions.workspace_settings.hint": "Can change the workspace name, logo, and business hours",
  "settings.permissions.workspace_settings.label": "Workspace settings",
  "settings.profile.animal.deer": "Deer",
  "settings.profile.animal.duck": "Duck",
  "settings.profile.animal.fox": "Fox",
  "settings.profile.animal.giraffe": "Giraffe",
  "settings.profile.animal.otter": "Otter",
  "settings.profile.animal.panda": "Panda",
  "settings.profile.animal.penguin": "Penguin",
  "settings.profile.animal.rabbit": "Rabbit",
  "settings.profile.animal.seal": "Seal",
  "settings.profile.animal.sparrow": "Sparrow",
  "settings.profile.bgColor": "Background color",
  "settings.profile.color.blue": "Blue",
  "settings.profile.color.green": "Green",
  "settings.profile.color.lime": "Lime",
  "settings.profile.color.mint": "Mint",
  "settings.profile.color.orange": "Orange",
  "settings.profile.color.pink": "Pink",
  "settings.profile.color.purple": "Purple",
  "settings.profile.color.red": "Red",
  "settings.profile.color.sky": "Sky",
  "settings.profile.color.yellow": "Yellow",
  "settings.profile.defaultAvatar": "Default avatar",
  "settings.profile.emailHint": "Used for login and notification emails. If you change it, we'll send a confirmation email to the new address, and the change applies once you confirm",
  "settings.profile.nameHint": "Customers see this name and photo when you chat with them",
  "settings.profile.nameTooLong": "Names can be up to 40 characters.",
  "settings.profile.photo": "Photo",
  "settings.profile.photoHint": "PNG, JPG, WebP · 2MB max",
  "settings.profile.photoSize": "Files must be 2MB or smaller.",
  "settings.profile.photoTypes": "You can only upload PNG, JPG, or WebP files.",
  "settings.profile.pickAvatar": "Choose a default avatar and background color.",
  "settings.profile.pickDefault": "Choose a default avatar",
  "settings.profile.previewAria": "Widget preview",
  "settings.profile.previewGreeting": "Hi, how can I help you?",
  "settings.profile.previewTitle": "What customers see",
  "settings.profile.randomName": "{color} {animal}",
  "settings.profile.reuploadPhoto": "Upload the photo again.",
  "settings.profile.saveEmailFailed": "Name and photo saved, but the email couldn't be changed. Check the address.",
  "settings.profile.saveEmailSent": "Saved. We sent a confirmation email to {email}. Your email changes once you confirm.",
  "settings.profile.suggestName": "Suggest another name",
  "settings.profile.uploadPhoto": "Upload photo",
  "settings.theme.advanced": "Advanced: other colors, corners, fonts",
  "settings.theme.bottomLeft": "Bottom left",
  "settings.theme.bottomRight": "Bottom right",
  "settings.theme.brandSection": "Logo and name",
  "settings.theme.color.danger": "Error text",
  "settings.theme.color.dangerFill": "Danger button",
  "settings.theme.color.dangerSoft": "Error fill",
  "settings.theme.color.ink": "Body text",
  "settings.theme.color.inkSub": "Secondary text",
  "settings.theme.color.line": "Border",
  "settings.theme.color.lineInput": "Input border",
  "settings.theme.color.lineStrong": "Strong border",
  "settings.theme.color.memo": "Internal note text",
  "settings.theme.color.memoSoft": "Internal note fill",
  "settings.theme.color.memoInk": "Internal note text",
  "settings.theme.color.onPrimary": "Text on primary",
  "settings.theme.color.page": "Console background",
  "settings.theme.color.primary": "Primary",
  "settings.theme.color.primaryHover": "Pressed",
  "settings.theme.color.primarySoft": "Soft fill",
  "settings.theme.color.success": "Success text",
  "settings.theme.color.successSoft": "Success fill",
  "settings.theme.color.surface": "Background",
  "settings.theme.color.surfaceSoft": "Soft background",
  "settings.theme.colorSection": "Colors",
  "settings.theme.contrast": "Text contrast",
  "settings.theme.contrastFail": "Text on primary {ratio}:1, below 4.5:1",
  "settings.theme.contrastFailShort": "{ratio}:1, below 4.5:1",
  "settings.theme.contrastInvalid": "Check the color values",
  "settings.theme.contrastPass": "Text on primary {ratio}:1, passes",
  "settings.theme.contrastPassShort": "{ratio}:1, passes",
  "settings.theme.fallbackFont": "Fallback font",
  "settings.theme.fontName": "Font name",
  "settings.theme.fontUrlHint": "Font URLs must start with https://.",
  "settings.theme.fontWeight.300": "Light",
  "settings.theme.fontWeight.400": "Regular 400",
  "settings.theme.fontWeight.500": "Medium",
  "settings.theme.fontWeight.700": "Bold 700",
  "settings.theme.fontWeight.800": "Extra bold",
  "settings.theme.greeting": "Greeting",
  "settings.theme.guideHorizontal": "Horizontal {value}px",
  "settings.theme.guideVertical": "Vertical {value}px",
  "settings.theme.horizontal": "Horizontal",
  "settings.theme.horizontalOffset": "Horizontal offset",
  "settings.theme.launcher": "Launcher",
  "settings.theme.launcherVisible": "Show launcher",
  "settings.theme.visible": "Show",
  "settings.theme.openHow": "How to open",
  "settings.theme.openHowDesc": "Call the code below from a button on your site to open the widget. Closing it removes it from the screen.",
  "settings.theme.openCode": "<button onclick=\"Quiry.open()\">Contact us</button>",
  "settings.theme.openedByCode": "Widget opened by code",
  "settings.theme.installGuide": "View install guide",
  "settings.theme.logoOnPrimary": "Logo on primary color",
  "settings.theme.moveLauncher": "Move launcher",
  "settings.theme.noWidget": "There's no widget yet. Add one in Widgets & install.",
  "settings.theme.offset": "Offset",
  "settings.theme.position": "Position",
  "settings.theme.positionAria": "Launcher position",
  "settings.theme.presetAria": "Color preset {hex}",
  "settings.theme.presets": "Color presets",
  "settings.theme.radius.bubble": "Messages",
  "settings.theme.radius.card": "Cards",
  "settings.theme.radius.chip": "Chips, badges",
  "settings.theme.radius.control": "Buttons, inputs",
  "settings.theme.radius.field": "Multiline inputs",
  "settings.theme.radius.item": "Menu items",
  "settings.theme.radius.panel": "Widget panel",
  "settings.theme.radius.launcher": "Launcher button",
  "settings.theme.resetDefaults": "Reset to defaults",
  "settings.theme.saveErrors": "Check these values: {fields}",
  "settings.theme.unsavedChanges": "{count} unsaved changes",
  "settings.theme.unsavedChanges#one": "{count} unsaved change",
  "settings.theme.vertical": "Vertical",
  "settings.theme.verticalOffset": "Vertical offset",
  "settings.tokens.andMore": "and more",
  "settings.tokens.copyCommand": "Copy command",
  "settings.tokens.copyNow": "Copy it now. You won't be able to see it again after you leave this page.",
  "settings.tokens.create": "Create token",
  "settings.tokens.createFailed": "Couldn't create the token. Try again.",
  "settings.tokens.creating": "Creating...",
  "settings.tokens.empty": "No tokens yet.",
  "settings.tokens.errorName": "Enter a name",
  "settings.tokens.errorPerms": "Choose at least one permission",
  "settings.tokens.lastUsed": "Last used",
  "settings.tokens.list": "Tokens",
  "settings.tokens.mcp": "MCP connection",
  "settings.tokens.new": "New token",
  "settings.tokens.permCount": "{count} permissions",
  "settings.tokens.permCount#one": "{count} permission",
  "settings.tokens.permissions": "Permissions",
  "settings.tokens.revoke": "Revoke",
  "settings.tokens.revoked": "Revoked",
  "settings.tokens.selectedCount": "{count} of {total}",
  "settings.tokens.tokenPlaceholder": "<token>",
  "settings.tokens.unknownPerm": "Unknown permission",
  "settings.validation.chooseFile": "Choose a file.",
  "settings.validation.colorValue": "{label} value",
  "settings.validation.fontUrl": "{weight} font URL",
  "settings.validation.logoSize": "Files must be 800KB or smaller.",
  "settings.validation.logoTypes": "You can only upload PNG, SVG, JPG, or WebP files.",
  "settings.validation.radiusValue": "{label} corner radius",
  "settings.validation.themeFormat": "format",
  "settings.validation.uploadFailed": "Couldn't upload. Try again.",
  "settings.webhook.addRow": "Add row",
  "settings.webhook.always": "Always",
  "settings.webhook.basics": "Basics",
  "settings.webhook.body": "Body",
  "settings.webhook.bodyKeyValue": "Key-value",
  "settings.webhook.bodyRaw": "Raw",
  "settings.webhook.bodyType": "Body type",
  "settings.webhook.colResponse": "Response",
  "settings.webhook.colResult": "Result",
  "settings.webhook.colSentAt": "Sent at",
  "settings.webhook.contactInfo": "Customer details",
  "settings.webhook.deleteRow": "Delete row",
  "settings.webhook.editTitle": "Edit webhook",
  "settings.webhook.eventMessage": "Customer message",
  "settings.webhook.format": "Format",
  "settings.webhook.formatDesc": "Title, message, open link",
  "settings.webhook.getNoBody": "GET requests don't send a body.",
  "settings.webhook.headers": "Headers",
  "settings.webhook.hide": "Hide",
  "settings.webhook.hmacSignature": "HMAC-SHA256 signature",
  "settings.webhook.includeContact": "Include the customer's name and contact info",
  "settings.webhook.insertVariable": "Insert variable",
  "settings.webhook.matchesBodyType": "Matches body type",
  "settings.webhook.method": "Method",
  "settings.webhook.namePlaceholderCustom": "Internal CRM integration",
  "settings.webhook.namePlaceholderPreset": "{service} conversation notifications",
  "settings.webhook.noDeliveries": "No notifications sent yet.",
  "settings.webhook.noResponse": "No response",
  "settings.webhook.notificationId": "Notification ID",
  "settings.webhook.payloadJson": "Payload (JSON)",
  "settings.webhook.preset": "Preset",
  "settings.webhook.presetCustom": "Custom",
  "settings.webhook.presetSlackText": "{{display.name}} sent a message ({{workspace.name}})",
  "settings.webhook.presetTeamsOpen": "Open",
  "settings.webhook.presetUrl": "{service} webhook URL",
  "settings.webhook.preview": "Preview",
  "settings.webhook.previewInvalidJson": "Can't preview: the JSON is invalid.",
  "settings.webhook.previewNeedUrl": "Enter a URL to see a preview.",
  "settings.webhook.queryParams": "Query parameters",
  "settings.webhook.recentDeliveries": "Recent deliveries",
  "settings.webhook.regenerate": "Regenerate",
  "settings.webhook.request": "Request",
  "settings.webhook.rotateConfirm": "The old signing secret will stop working immediately. Regenerate it?",
  "settings.webhook.sample.contactName": "Jane Doe",
  "settings.webhook.sample.line": "Hi, I have a question.",
  "settings.webhook.sample.title": "1 new message from Jane Doe",
  "settings.webhook.sample.widgetName": "Example widget",
  "settings.webhook.sample.workspaceName": "Example workspace",
  "settings.webhook.saveBeforeTest": "Save first to send a test",
  "settings.webhook.seconds": "{seconds}s",
  "settings.webhook.sendTest": "Send test",
  "settings.webhook.sendWhen": "Send when",
  "settings.webhook.show": "Show",
  "settings.webhook.signature": "Signature",
  "settings.webhook.slackApp": "App",
  "settings.webhook.slackPreviewAria": "How it looks in Slack",
  "settings.webhook.statusFailed": "Failed",
  "settings.webhook.statusSent": "Sent",
  "settings.webhook.switchToCustom": "Switch to custom",
  "settings.webhook.test": "Test",
  "settings.webhook.testFailed": "Couldn't send the test",
  "settings.webhook.testHttpError": "{status} error · {duration}",
  "settings.webhook.testInvalidJson": "Not sent: the JSON is invalid",
  "settings.webhook.testNoConnection": "Couldn't connect to the URL",
  "settings.webhook.url": "URL",
  "settings.webhook.value": "Value",
  "settings.webhook.variables": "Variables",
  "settings.widgets.add": "Add widget",
  "settings.widgets.allowedDomains": "Allowed domains",
  "settings.widgets.codeBrowserComment": "// Browser: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })",
  "settings.widgets.copyCode": "Copy code",
  "settings.widgets.domainCount": "{count} domains",
  "settings.widgets.domainCount#one": "{count} domain",
  "settings.widgets.empty": "No widgets yet.",
  "settings.widgets.errorDuplicate": "That key is already in use. Enter a different key.",
  "settings.widgets.errorJson": "Enter the theme override as a JSON object.",
  "settings.widgets.errorKey": "Check the key and name. Keys are 2-40 characters: lowercase letters, numbers, and hyphens.",
  "settings.widgets.identityTitle": "Connect logged-in users",
  "settings.widgets.installCode": "Install code",
  "settings.widgets.key": "Key",
  "settings.widgets.listLabel": "Widget list",
  "settings.widgets.namePlaceholder": "New site",
  "settings.widgets.nodeExample": "Node server example",
  "settings.widgets.pageUrl": "Widget page URL",
  "settings.widgets.contactPage": "Contact page",
  "settings.widgets.contactPageLive": "Live",
  "settings.widgets.slugLabel": "Address",
  "settings.widgets.qr": "QR code",
  "settings.widgets.qrAlt": "QR code for {url}",
  "settings.widgets.qrSave": "Save QR image",
  "settings.widgets.appLabel": "quiry app",
  "settings.widgets.appListed": "Show in the quiry app inbox",
  "settings.widgets.pagePreview": "Preview on phone",
  "settings.widgets.slugTaken": "That address is already taken. Try another one.",
  "settings.widgets.slugBad": "Use 3 to 40 lowercase letters, numbers, or hyphens.",
  "settings.widgets.faqTitle": "FAQ",
  "settings.widgets.faqAdd": "Add question",
  "settings.widgets.faqLimit": "You can add up to {n}",
  "settings.widgets.faqEmpty": "No questions yet.",
  "settings.widgets.faqReorder": "Reorder question {n}",
  "settings.widgets.faqQuestion": "Question",
  "settings.widgets.faqAnswer": "Answer",
  "settings.widgets.faqCollapse": "Collapse",
  "settings.widgets.faqUntitled": "Untitled question",
  "settings.widgets.faqSaveFailed": "Couldn't save. Check the question and answer length.",
  "settings.widgets.rotateHint": "Regenerating makes existing signatures invalid immediately.",
  "settings.widgets.rotateSecret": "Regenerate secret",
  "settings.widgets.secretRotated": "Signing secret regenerated. Update the secret on your site's server too.",
  "settings.widgets.signingSecret": "Signing secret",
  "settings.widgets.themeOverride": "Theme override",
  // ---- mail ----
  "mail.common.none": "None",
  "mail.customerReply.button": "Continue the conversation",
  "mail.customerReply.footNote": "We're sending this because you got a reply to the conversation you started on {site}. Replies to this email won't be delivered.",
  "mail.customerReply.hint": "Conversation on {site}",
  "mail.customerReply.more": "and {count} more",
  "mail.customerReply.more#one": "and {count} more",
  "mail.customerReply.muteLink": "Stop reply emails to this address",
  "mail.customerReply.myQuestion": "Your question: {question}",
  "mail.customerReply.subject": "You have a new reply from {workspace}",
  "mail.customerReply.title": "You have a reply to your conversation",
  "mail.error.noApiKey": "RESEND_API_KEY is not set",
  "mail.error.sendFailed": "Email send failed {status}: {detail}",
  "mail.invite.body": "{inviter} invited you. Log in with this email address to join right away.",
  "mail.invite.button": "Log in and join",
  "mail.invite.fact.expires": "Expires",
  "mail.invite.fact.groups": "Permission groups",
  "mail.invite.fact.workspace": "Workspace",
  "mail.invite.footNote": "If you weren't expecting this invite, you can ignore this email.",
  "mail.invite.hint": "Valid until {date}",
  "mail.invite.preheader": "Join the console. This invite expires in 14 days.",
  "mail.invite.subject": "{inviter} invited you to {workspace}",
  "mail.invite.title": "You're invited to the {workspace} console",
  "mail.contactLimit.subject": "{workspace} reached the Free limit of 1,000 contacts",
  "mail.contactLimit.title": "You reached 1,000 contacts",
  "mail.contactLimit.preheader": "New customers can't be added. Existing customers can still write in.",
  "mail.contactLimit.body": "The Free plan holds up to 1,000 customer contacts. New customers who write in for the first time can no longer be added. Existing customers and conversations are unchanged. Contact Proofer to raise the limit.",
  "mail.contactLimit.button": "Open console",
  "mail.contactLimit.footNote": "This email is sent once, to the workspace owner.",
  "console.plan.contactLimitTitle": "You reached the Free limit of 1,000 contacts",
  "console.plan.contactLimitBody": "New customers can't be added. Existing customers and conversations are unchanged. Contact Proofer to raise the limit.",
  "mail.auth.login.subject": "quiry login link",
  "mail.auth.login.preheader": "Press the button to open the console right away. It works for 15 minutes.",
  "mail.auth.login.title": "Log in to the quiry console",
  "mail.auth.login.lead": "A login was requested for {email}. Press the button below to open the console right away. Press it in the browser where you requested the login.",
  "mail.auth.login.hint": "Works for 15 minutes",
  "mail.auth.login.button": "Log in",
  "mail.auth.login.footNote": "If you didn't request this, you can ignore this email. Don't share the link with anyone.",
  "mail.auth.change.subject": "Please confirm your quiry email address",
  "mail.auth.change.preheader": "Once confirmed, this address is used for login and notifications.",
  "mail.auth.change.title": "Confirm your new email address",
  "mail.auth.change.lead": "You're changing your quiry account email from {email} to {newEmail}. Once confirmed, the new address is used for login and notification emails.",
  "mail.auth.change.hint": "Until you confirm, your current address stays in use",
  "mail.auth.change.button": "Confirm new address",
  "mail.auth.change.footNote": "If you didn't ask for this change, you can ignore this email. Your address won't change.",
  "mail.member.customerFallback": "Customer",
  "mail.member.fact.assignee": "Assignee",
  "mail.member.fact.contact": "Contact info",
  "mail.member.fact.site": "Site",
  "mail.member.fact.startPage": "Start page",
  "mail.member.fact.unverified": "Not verified",
  "mail.member.fact.verified": "Verified",
  "mail.member.footNote": "You're receiving emails about new conversations and customer messages in the {workspace} Inbox.",
  "mail.member.replyButton": "Reply",
  "mail.member.settingsLink": "My notification settings",
  "mail.memberNewConversation.inbox": "Inbox",
  "mail.memberNewConversation.subject": "New conversation: {name} · {site}",
  "mail.memberNewConversation.title": "{name} started a new conversation",
  "mail.memberNewMessage.title": "{name} sent a message",
  "mail.mute.done": "Reply emails to this address are turned off",
  "mail.mute.invalidLink": "This link is invalid or has expired.",
  "mail.mute.retry": "Please try again in a moment.",
  "mail.shell.fromName": "proofer",
  "mail.shell.sentBy": "Sent via {brand}",
  "mail.verifyCode.ariaLabel": "Verification code {code}",
  "mail.verifyCode.footNote": "If you didn't request this, you can ignore this email. Please don't share this code with anyone.",
  "mail.verifyCode.instruction": "Please enter it in the chat window. It's valid for 10 minutes.",
  "mail.verifyCode.preheader": "Please enter it within 10 minutes.",
  "mail.verifyCode.subject": "Your {workspace} verification code: {code}",
  "mail.verifyCode.textCode": "Verification code: {code}",
  "mail.verifyCode.title": "Verification code",
  // ---- sms ----
  "sms.customerReply.body": "[{workspace}] You have a reply to your conversation.\n{url}",
  "sms.verifyCode.body": "[{workspace}] Your code: {code}\nValid for 10 min. Don't share it.",
  // ---- notify ----
  "notify.adapter.email": "Email",
  "notify.adapter.sms": "SMS (coming soon)",
  "notify.adapter.webPush": "Web push",
  "notify.adapter.webhook": "Webhook",
  "notify.adapterName.customerEmail": "Customer email notifications",
  "notify.adapterName.customerSms": "Customer SMS notifications",
  "notify.adapterName.memberBrowser": "Member browser notifications",
  "notify.adapterName.memberEmail": "Member email notifications",
  "notify.contact.title": "{count} replies from {workspace}",
  "notify.contact.title#one": "{count} reply from {workspace}",
  "notify.contact.unnamed": "Unnamed customer",
  "notify.operator.fallbackLine": "You have a new conversation",
  "limit.contacts.title": "Your 1,000 customer contacts are full",
  "limit.contacts.body": "We saved every inquiry from the {n} new customers who came after that. Switch to Partner to open them and reply right away.",
  "limit.benefit1": "No limit on workspaces or customer contacts",
  "limit.benefit2": "Turn off the quiry mark on the widget and notification emails",
  "limit.benefit3": "Text message notifications",
  "limit.benefit4": "Download all your data at once",
  "limit.contacts.cta": "Ask about Partner",
  "limit.later": "Maybe later",
  "limit.close": "Close",
  "limit.contacts.noteInbox": "Locked inquiries are still included in data exports.",
  "limit.contacts.noteContacts": "Locked customers are still included in data exports.",
  "limit.workspace.title": "Free includes 1 workspace",
  "limit.workspace.body": "To create a new workspace, switch to Partner. Your current workspace and the ones you were invited to keep working as they are.",
  "limit.lockedName": "New customer",
  "limit.lockedConv": "Available to open on Partner",
  "limit.lockedContact": "Available to open on Partner",
  "limit.lockedConvLabel": "Locked inquiry, available on Partner",
  "limit.lockedContactLabel": "Locked customer, available on Partner",
  "notify.operator.titleLocked": "New inquiry (locked)",
  "notify.operator.lockedLine": "This inquiry opens on Partner. Check the console.",
  "notify.operator.titleNewConversation": "New conversation: {name}",
  "notify.operator.titleNewMessages": "{count} new messages from {name}",
  "notify.operator.titleNewMessages#one": "{count} new message from {name}",
  "notify.type.conversationOpened": "New conversation",
  "notify.type.messageFromContact": "New customer message",
  // ---- webhook ----
  "webhook.error.checkSettings": "Check the webhook settings.",
  "webhook.error.headerNewline": "Headers can't contain line breaks.",
  "webhook.error.httpsOnly": "Enter a URL that starts with https://.",
  "webhook.sample.contactName": "Jane Doe",
  "webhook.sample.line": "Hi, I have a question.",
  "webhook.sample.title": "1 new message from Jane Doe",
  "webhook.sample.widgetName": "Example widget",
  "webhook.sample.workspaceName": "Example workspace",
  "webhook.teams.openLink": "Open",
  // ---- mcp ----
  "mcp.addNote.description": "Leaves an internal note that the customer can't see. attachments can carry files from upload_attachment (kind=note).",
  "mcp.addNote.title": "Internal note",
  "mcp.assign.description": "Sets the assignee by member account id or email. If neither is given, the conversation becomes unassigned.",
  "mcp.assign.memberNotFound": "No member has that email",
  "mcp.assign.title": "Assign",
  "mcp.error.permissionDenied": "This token doesn't have the {permission} permission",
  "mcp.error.notFound": "Not found",
  "mcp.updateContact.title": "Edit customer",
  "mcp.updateContact.description": "Changes a customer's name and memo. Only the fields you pass change; null or an empty string clears the value. The edit is written to the processing log.",
  "mcp.updateContact.nothing": "Nothing to change. Pass name or memo",
  "mcp.listMergeCandidates.title": "List merge candidates",
  "mcp.listMergeCandidates.description": "Finds customers that may be the same person because a name or contact detail overlaps. Full contact info is shown only with the contact.pii.read permission.",
  "mcp.mergeContacts.title": "Merge customers",
  "mcp.mergeContacts.description": "Merges the from customer into the into customer. This cannot be undone, so it runs only with confirm set to true; without it you get a preview of what would change.",
  "mcp.mergeContacts.same": "The two customers are the same",
  "mcp.mergeContacts.preview": "Merging moves the from customer's conversations and contact details into the into customer and cannot be undone. Call again with confirm set to true to proceed",
  "mcp.deleteContact.title": "Delete customer",
  "mcp.deleteContact.description": "Deletes a customer along with their contact details, devices, conversations, messages, and notification records. This cannot be undone, so it runs only with confirm set to true; without it you get a preview of what would be deleted.",
  "mcp.deleteContact.preview": "Deleting removes all of the records below and cannot be undone. Call again with confirm set to true to proceed",
  "mcp.listSavedSearches.title": "List saved searches",
  "mcp.listSavedSearches.description": "Your saved customer searches (most recent first, up to 20). You only see your own.",
  "mcp.saveSearch.title": "Save search",
  "mcp.saveSearch.description": "Saves a customer list filter and sort under a name on your account. Arguments match search_contacts, and the saved search opens as is in the console customer list.",
  "mcp.saveSearch.defaultName": "All customers",
  "mcp.deleteSearch.title": "Delete saved search",
  "mcp.deleteSearch.description": "Deletes one of your saved searches. You cannot delete someone else's.",
  "mcp.updateWorkspace.description": "Changes the workspace name and the console Settings > General defaults (responder agent_source, agent_display, agent_avatar, widget language, business hours, privacy URL). Only the fields you pass change; null privacy_url clears it. Requires the workspace.settings permission.",
  "mcp.updateWorkspace.title": "Update workspace",
  "mcp.setWorkspaceLogo.description": "Uploads the workspace logo (data_base64 and content_type) or removes it with remove. PNG, SVG, JPG, or WebP up to 800KB.",
  "mcp.setWorkspaceLogo.title": "Set workspace logo",
  "mcp.deleteWorkspace.description": "Schedules the workspace for deletion (purged after 30 days). confirm_slug must equal the workspace slug. Call only after a person has confirmed.",
  "mcp.deleteWorkspace.title": "Delete workspace",
  "mcp.inviteMember.description": "Invites a member by email. group_ids may only include groups whose permissions this token already holds.",
  "mcp.inviteMember.title": "Invite member",
  "mcp.cancelInvitation.description": "Cancels a pending invitation.",
  "mcp.cancelInvitation.title": "Cancel invitation",
  "mcp.setMemberStatus.description": "Sets a member to active, suspended, or remove. The workspace owner can't be changed.",
  "mcp.setMemberStatus.title": "Member status",
  "mcp.assignMemberGroups.description": "Replaces a member's permission groups. Can't grant groups with permissions this token lacks, and can't add groups to the token owner.",
  "mcp.assignMemberGroups.title": "Assign groups",
  "mcp.savePermissionGroup.description": "Creates (no id) or updates a permission group. Can't add keys this token lacks, and can't widen a group the token owner belongs to.",
  "mcp.savePermissionGroup.title": "Save permission group",
  "mcp.deletePermissionGroup.description": "Deletes a permission group.",
  "mcp.deletePermissionGroup.title": "Delete permission group",
  "mcp.error.cannotGrant": "Can't grant {permission}: this token doesn't hold it",
  "mcp.error.selfElevation": "Can't raise the token owner's own permissions",
  "mcp.error.confirmSlug": "confirm_slug must equal the workspace slug",
  "mcp.error.owner": "The workspace owner can't be changed",
  "mcp.error.invalid": "Invalid input",
  "mcp.error.sitesRequired": "Selected scope needs at least one site",
  "mcp.error.duplicateName": "A group with this name already exists",
  "mcp.getContact.description": "One customer and all of their conversations (most recent first).",
  "mcp.getContact.notFound": "Customer not found",
  "mcp.getContact.title": "View customer",
  "mcp.getConversation.description": "All messages in one conversation (including internal notes) and its customer. If mark_read is true, marks it as read for the token owner. Attachments you can open carry a url valid for 10 minutes.",
  "mcp.getConversation.title": "View conversation",
  "mcp.listApiTokens.title": "API tokens",
  "mcp.listApiTokens.description": "Lists the workspace API tokens (names, permission keys, last use). Token values and hashes are never shown.",
  "mcp.createApiToken.title": "Create API token",
  "mcp.createApiToken.description": "Creates an API token. permission_keys must be a subset of the keys this token holds, and api_token.manage and workspace.delete cannot be granted through MCP. The token value is returned only in this response.",
  "mcp.revokeApiToken.title": "Revoke API token",
  "mcp.revokeApiToken.description": "Revokes an API token. The token you are calling with cannot revoke itself.",
  "mcp.listOauthClients.title": "OAuth clients",
  "mcp.listOauthClients.description": "Lists the workspace's pre-registered OAuth clients. Secrets are never shown.",
  "mcp.createOauthClient.title": "Create OAuth client",
  "mcp.createOauthClient.description": "Registers an OAuth client. Clients hold no permissions: the approving member picks keys on the consent screen, which never offers api_token.manage or workspace.delete. A client secret, if requested, is returned only in this response.",
  "mcp.revokeOauthClient.title": "Revoke OAuth client",
  "mcp.revokeOauthClient.description": "Revokes an OAuth client and every token it issued. Cannot revoke the client the calling token came from.",
  "mcp.listConnectedApps.title": "Connected apps",
  "mcp.listConnectedApps.description": "Lists apps connected through OAuth (client name, member, permission keys, last use).",
  "mcp.revokeConnectedApp.title": "Disconnect app",
  "mcp.revokeConnectedApp.description": "Revokes one connected-app token. The token you are calling with cannot revoke itself.",
  "mcp.getMyProfile.title": "My profile",
  "mcp.getMyProfile.description": "Shows the token owner's own profile.",
  "mcp.uploadAvatar.title": "Upload avatar",
  "mcp.uploadAvatar.description": "Uploads a profile photo (png, jpeg or webp, up to 2 MB, base64) to the token owner's own folder. It is attached only when you pass the returned url as photo to save_my_profile.",
  "mcp.saveMyProfile.title": "Save my profile",
  "mcp.saveMyProfile.description": "Saves the token owner's own name (up to 40 characters), avatar animal and color, language (ko or en) and photo. photo must be empty (default avatar), the current photo, or a url from upload_avatar.",
  "mcp.subscribeWebPush.title": "Subscribe web push",
  "mcp.subscribeWebPush.description": "Registers a browser PushSubscription object (endpoint and keys) for the token owner. Limit: an MCP client cannot create one itself. It must come from a browser's PushManager, so use it only to relay a subscription obtained there.",
  "mcp.unsubscribeWebPush.title": "Unsubscribe web push",
  "mcp.unsubscribeWebPush.description": "Removes the token owner's web push subscription with this endpoint.",
  "mcp.deleteMyAccount.title": "Delete my account",
  "mcp.deleteMyAccount.description": "Schedules the token owner's own account for withdrawal and deletes it after 30 days. confirm_email must equal the account email. Accounts that still own a workspace are refused. Call only after the person has explicitly confirmed.",
  "mcp.error.mintForbidden": "These permissions cannot be granted through MCP: {permissions}",
  "mcp.error.mintExceeds": "This token does not hold these permissions, so it cannot grant them: {permissions}",
  "mcp.error.selfRevoke": "A token cannot revoke itself. Use a different token or the console.",
  "mcp.error.confirmEmail": "confirm_email does not match the account email. Nothing was deleted.",
  "mcp.error.ownerBlocked": "This account still owns workspaces: {workspaces}. Transfer or delete them first. Nothing was deleted.",
  "mcp.secret.once": "Save this value now. It is not shown again.",
  "mcp.uploadAvatar.next": "Pass this url as photo to save_my_profile to use it.",
  "mcp.listNotificationSettings.title": "Notification settings",
  "mcp.listNotificationSettings.description": "Shows notification rules, channels (webhook secrets are hidden) and the token owner's own subscriptions.",
  "mcp.saveNotificationRules.title": "Save notification rules",
  "mcp.saveNotificationRules.description": "Saves workspace default notification rules (customer reply delay, minimum interval, active window, channels, operator debounce). Omitted values keep their current setting.",
  "mcp.setAdapterEnabled.title": "Enable or disable channel",
  "mcp.setAdapterEnabled.description": "Turns a notification channel on or off.",
  "mcp.addWebhook.title": "Add webhook",
  "mcp.addWebhook.description": "Adds a webhook channel. The URL must be https:// and requests to private addresses are blocked. A secret is generated; read it with reveal_webhook_secret.",
  "mcp.updateWebhookUrl.title": "Change webhook URL",
  "mcp.updateWebhookUrl.description": "Changes the URL of a webhook. It must be https://.",
  "mcp.saveWebhookConfig.title": "Save webhook config",
  "mcp.saveWebhookConfig.description": "Creates (id null) or updates a webhook with a full config: url, method, headers, body, preset. Validated like the console form. Use preview_webhook first.",
  "mcp.deleteWebhook.title": "Delete webhook",
  "mcp.deleteWebhook.description": "Deletes a webhook channel.",
  "mcp.previewWebhook.title": "Preview webhook",
  "mcp.previewWebhook.description": "Builds the request a webhook config would send with sample data, secrets masked. Nothing is sent.",
  "mcp.testWebhook.title": "Test webhook",
  "mcp.testWebhook.description": "Sends one test request to the webhook URL (private addresses are blocked) and records the delivery.",
  "mcp.listWebhookDeliveries.title": "Webhook deliveries",
  "mcp.listWebhookDeliveries.description": "Lists the 20 most recent deliveries of a webhook.",
  "mcp.revealWebhookSecret.title": "Reveal webhook secret",
  "mcp.revealWebhookSecret.description": "Returns the webhook signing secret. This access is recorded in the audit log.",
  "mcp.rotateWebhookSecret.title": "Rotate webhook secret",
  "mcp.rotateWebhookSecret.description": "Issues a new webhook signing secret and returns it. The old one stops working. Recorded in the audit log.",
  "mcp.setNotifySites.title": "Choose notification sites",
  "mcp.setNotifySites.description": "Sets which sites the token owner is notified about. Sites in their scope that are not listed are muted.",
  "mcp.saveEmailSubscription.title": "Save email subscription",
  "mcp.saveEmailSubscription.description": "Sets the token owner's own email notification subscription (sent to their account email).",
  "mcp.updateSubscription.title": "Update subscription",
  "mcp.updateSubscription.description": "Changes the types and on/off of one of the token owner's own subscriptions.",
  "mcp.removeSubscription.title": "Remove subscription",
  "mcp.removeSubscription.description": "Deletes one of the token owner's own subscriptions.",
  "mcp.sendTestNotification.title": "Send test notification",
  "mcp.sendTestNotification.description": "Sends a test notification to all of the token owner's enabled subscriptions.",
  "mcp.webhook.param.config": "Webhook config object (url, method, headers, body, ...)",
  "mcp.exportWorkspace.title": "Export workspace",
  "mcp.exportWorkspace.description": "Exports the workspace's customers, identities, conversations and messages in the same chunks as the console. One chunk per call; the result has part, total_parts and next_cursor. Pass next_cursor back as cursor until it is null. Free workspaces can start one export a day and resume it for 24 hours. Leaves a processing-log entry.",
  "mcp.exportContactsCsv.title": "Export customers CSV",
  "mcp.exportContactsCsv.description": "Exports the customer list as CSV, with no daily limit. The response is capped at {cap} characters; beyond that it is split by customer rows and a note with the cursor to continue follows. Leaves a processing-log entry.",
  "mcp.exportWorkspace.param.cursor": "Cursor of the chunk to resume. Omit it to start.",
  "mcp.exportContactsCsv.param.cursor": "Start position to resume from. Pass the value from the note as is.",
  "export.dailyLimit": "export_daily_limit: You already started a full export today. You can resume an export you started within 24 hours. Cursor to resume: {cursor}",
  "export.allReceived": "(all chunks received)",
  "export.cursorInvalid": "The cursor is not valid. Use the next_cursor you received as is.",
  "export.expired": "It has been over 24 hours since this export started. Start a new one.",
  "export.order": "Receive the previous chunk first.",
  "export.busy": "Another chunk of this export is in progress. Try again when it finishes.",
  "export.past_end": "There are no more chunks.",
  "export.csvNext": "To continue from the next customer row, pass cursor \"{end}\". The workspace has {total} customers.",
  "mcp.setPresence.title": "Mark viewing",
  "mcp.setPresence.description": "Marks that you are viewing this conversation. It expires unless called again within about 20 seconds. Customer-reply notifications are delayed meanwhile.",
  "mcp.clearPresence.title": "Clear viewing mark",
  "mcp.clearPresence.description": "Clears the mark that you are viewing this conversation.",
  "mcp.listConversations.description": "Lists conversations. Conversations with messages operators haven't read come first, then by most recent message.",
  "mcp.listConversations.param.since": "ISO timestamp. Only conversations with messages after this time",
  "mcp.listConversations.param.assignedToMe": "Only conversations assigned to the token owner.",
  "mcp.listConversations.param.unassigned": "Only conversations with no assignee.",
  "mcp.listConversations.param.q": "Case-insensitive text to find in the customer name or the last message preview.",
  "mcp.markRead.title": "Mark read",
  "mcp.markRead.description": "Mark one conversation as read.",
  "mcp.listConversations.param.widget": "Widget key, as shown in the console widget settings",
  "mcp.listConversations.title": "List conversations",
  "mcp.listEvents.description": "Workspace event log (most recent first). Can be filtered by type.",
  "mcp.listEvents.title": "Event log",
  "mcp.listSites.title": "List sites",
  "mcp.listSites.description": "List the sites in the token scope with their settings (the login-link secret is never included).",
  "mcp.update_site_info.title": "Update site info",
  "mcp.update_site_info.description": "Update name, favicon URL, widget language, business hours and privacy URL. Only the fields you pass change; null clears a field.",
  "mcp.set_site_agent_display.title": "Set agent display",
  "mcp.set_site_agent_display.description": "Change how the replying agent is shown (source, name format, avatar).",
  "mcp.set_site_intro.title": "Set intro text",
  "mcp.set_site_intro.description": "Change the title and body of the new-conversation intro card. null clears a field.",
  "mcp.set_site_faq.title": "Set FAQ",
  "mcp.set_site_faq.description": "Replace the whole site FAQ (up to 5 items, question 60 chars, answer 500 chars).",
  "mcp.set_site_app_visibility.title": "Set app visibility",
  "mcp.set_site_app_visibility.description": "Set whether this site shows in the quiry app inbox.",
  "mcp.set_site_origins.title": "Set allowed origins",
  "mcp.set_site_origins.description": "Replace the allowed origins for the widget (up to 30; malformed entries are dropped).",
  "mcp.set_site_page.title": "Set page address",
  "mcp.set_site_page.description": "Change the contact page address (page_slug, empty keeps it) and app listing. Returns slug_taken if the address is in use.",
  "mcp.set_site_theme.title": "Set theme",
  "mcp.set_site_theme.description": "Save the site theme (colors, radius, font, launcher). Name and logo are ignored.",
  "mcp.addSite.title": "Add site",
  "mcp.addSite.description": "Create a site. Requires site.manage on all sites.",
  "mcp.deleteSite.title": "Delete site",
  "mcp.deleteSite.description": "Delete a site. confirm_slug must equal the site key; the last site and sites with conversations cannot be deleted.",
  "mcp.rotateIdentitySecret.title": "Rotate login-link secret",
  "mcp.rotateIdentitySecret.description": "Rotate the login-link (identity) secret. The new secret is shown only in this response and the old one stops working immediately.",
  "mcp.deleteSite.confirmMismatch": "confirm_slug does not match the site key",
  "mcp.set_workspace_theme.title": "Set workspace theme",
  "mcp.set_workspace_theme.description": "Save the workspace default theme (color, radius, font, launcher). Only the keys you pass change; name and logo are ignored. launcher.visible=false hides the launcher so the chat opens only with Quiry.open(). Requires workspace.settings.",
  "mcp.set_workspace_notify.title": "Set workspace notification defaults",
  "mcp.set_workspace_notify.description": "Change workspace defaults for customer notifications (notify_contact), operator notifications (notify_operator), and the notification email sender name and reply-to. Only the fields you pass change. Requires workspace.settings.",
  "mcp.set_workspace_intro.title": "Set workspace intro card",
  "mcp.set_workspace_intro.description": "Change the workspace default intro card for new chats (intro_title, intro_body). Sites that follow the default update immediately. Requires workspace.settings.",
  "mcp.set_workspace_faq.title": "Set workspace FAQ",
  "mcp.set_workspace_faq.description": "Replace the workspace default FAQ for new chats. Sites that follow the default update immediately. Requires workspace.settings.",
  "mcp.set_site_notify.title": "Set site notifications",
  "mcp.set_site_notify.description": "Change a site's customer notifications, operator notifications, and notification email settings. Used only when the site keeps its own notification sections (set_site_override). Requires notification.rule.manage.",
  "mcp.set_site_override.title": "Keep site settings separate",
  "mcp.set_site_override.description": "Per section, choose whether a site follows the workspace default (own=false) or keeps its own values (own=true). Switching to own copies the current default into the site. color and launcher need site.design; other sections need site.manage.",
  "mcp.list_members.title": "List members",
  "mcp.list_members.description": "Members with name, email, status, owner flag, and permission groups. Requires member.read.",
  "mcp.list_invitations.title": "List invitations",
  "mcp.list_invitations.description": "Invitations that are not accepted and not expired. Requires member.read.",
  "mcp.list_permission_groups.title": "List permission groups",
  "mcp.list_permission_groups.description": "Permission groups with their permission keys, site scope, and members. Requires permission_group.manage.",
  "mcp.upload_attachment.title": "Upload attachment",
  "mcp.upload_attachment.description": "Upload a file to send in a conversation. With a shell, call it without data_base64 to get upload_url, then upload with curl -X PUT --data-binary @file. Without a shell, pass data_base64. Put the returned path and name in attachments of reply or add_note. Up to 5 files per message, 10MB each; executables are rejected.",
  "mcp.reply.param.attachments": "path (and name) returned by upload_attachment. Up to 5. body may be empty when sending only attachments.",
  "mcp.set_typing.title": "Show typing",
  "mcp.set_typing.description": "Turn the typing indicator on or off in the customer's chat. An on signal expires after 6 seconds, so call again every 3 seconds to keep it. Sending a reply turns it off. Not for internal notes.",
  "mcp.attachment.bad_request": "Couldn't read the attachment",
  "mcp.attachment.not_found": "Uploaded attachment not found. Start again with upload_attachment",
  "mcp.attachment.too_many_files": "Up to 5 attachments per message",
  "mcp.attachment.file_too_large": "Files can be up to 10MB",
  "mcp.attachment.unsupported_type": "This file type can't be sent (executable)",
  "mcp.reply.description": "Replies to the customer. This is sent to the customer, so call it only after a person has reviewed the content. If the customer isn't viewing the chat, a notification goes to their contact info after a debounce delay. attachments carry files from upload_attachment.",
  "mcp.reply.title": "Send reply",
  "mcp.searchContacts.description": "Finds customers with the same filters and sort as the console customer list. query matches part of a name, email, mobile number, or conversation text. Full contact info is shown only with the contact.pii.read permission.",
  "mcp.searchContacts.title": "Search customers",
  "mcp.setStatus.description": "open (Reopen), snoozed (Snooze, requires snooze_until), closed (Close).",
  "mcp.setStatus.title": "Conversation status",
  // ---- crm ----
  "crm.activity.statusBy": "{status} by {name}",
  "crm.duration.days": "{days}d",
  "crm.duration.hours": "{hours}h",
  "common.app.title": "proofer Inquiries",
  "error.notFound.title": "We can't find that page",
  "error.notFound.body": "Check the address and try again.",
  "error.server.title": "Couldn't load the page",
  "error.server.body": "Try again in a moment.",
  "error.home": "Go to quiry home",
  "error.openConsole": "Open console",
  "error.retry": "Try again",
  "error.copyright": "© proofer",
  "error.forbidden.title": "You don't have access to this",
  "error.forbidden.body": "Ask an admin for a permission group.",
  "error.openInbox": "Go to inbox",
  "error.expired.title": "Your login link has expired",
  "error.expired.body": "Get a new link and log in again.",
  "error.expired.send": "Get a new login link",
  "error.expired.sent": "We sent a new link. Check your inbox.",
  "error.expired.invite": "If this was an invitation link, ask the member who invited you to send it again.",
  "error.mobile.gone.title": "We can't find that service",
  "error.mobile.gone.body": "The address may have changed, or the service no longer uses quiry.",
  "error.mobile.gone.cta": "Go to inbox",
  "error.mobile.offline.title": "You're not connected\nto the internet",
  "error.mobile.offline.body": "Check your connection and try again.",
  "widget.err.unavailable.title": "The contact window isn't available right now",
  "widget.err.unavailable.body": "Please reach this site another way.",
  "widget.err.load.title": "Couldn't load the contact window",
  "widget.err.load.body": "Try again in a moment.",
  "widget.err.gone.title": "We can't find that conversation",
  "widget.err.gone.body": "It was deleted, or it was sent from another contact.",
  "widget.err.gone.list": "View my conversations",
  "console.contactDetail.kpi.mailNotices": "Notifications",
  "settings.language.ko": "한국어",
  "settings.language.en": "English",
  "settings.general.tz.utc": "(GMT+00:00) UTC",
  "settings.general.widgetLanguage": "Widget language",
  "settings.general.widgetLanguageAuto": "Follow the visitor's browser language",
  "settings.general.widgetLanguageHint": "Used in the widget and in notification emails and texts sent to customers. If you follow the browser language, visitors whose language isn't Korean see English. The widget name and greeting appear exactly as you entered them.",
  "settings.profile.language": "Language",
  "settings.profile.languageHint": "Used for the console and for notification emails sent to you.",
  "settings.profile.pickLanguage": "Choose a language.",
  "settings.notifications.push.checking": "Checking...",
  "settings.notifications.push.unsupported": "This browser can't receive notifications",
  "settings.notifications.push.denied": "Browser notifications are blocked. Allow them in your browser settings.",
  "settings.notifications.push.turnOn": "Turn on notifications in this browser",
  "settings.notifications.push.turnOff": "Turn off notifications in this browser",
  "settings.notifications.push.busy": "Working...",
  "settings.notifications.push.enableFailed": "Couldn't turn on notifications. Try again.",
  "settings.notifications.push.disableFailed": "Couldn't turn off notifications. Try again.",
  "settings.notifications.push.adapterMissing": "The browser notification channel is turned off. Ask an admin to turn it on.",
  "login.title": "Log in to console",
  "login.desc": "Log in with your invited email or a Google account.",
  "login.send": "Get a login link",
  "login.google": "Log in with Google",
  "login.first": "New here?",
  "login.attach": "Add quiry to your site",
  "login.sent.title": "Check your email",
  "login.sent.desc": "We sent a login link to {email}. Click it and the console opens right away.",
  "login.sent.tips": "If you don't see it, check your spam folder. Open the link in this browser to log in right away.",
  "login.sent.notCame": "Didn't get the email?",
  "login.sent.resend": "Resend",
  "login.sent.wait": "Resend in {n}s",
  "login.sent.other": "Log in with a different email",
  "login.badEmail": "Check the email address.",
  // ---- landing ----
  "landing.meta.title": "quiry - Support chat for vibe coders",
  "landing.meta.desc": "Support chat for vibe coders: your coding AI adds it to sites built with Cursor, Claude Code or Lovable. Even a late reply reaches customers by email or text, and brings them back to the same conversation.",
  "landing.nav.home": "quiry home",
  "landing.nav.menu": "Main menu",
  "landing.nav.story": "Ongoing conversations",
  "landing.nav.install": "Install",
  "landing.nav.faq": "FAQ",
  "landing.nav.login": "Console login",
  "landing.nav.contact": "Contact us",
  "landing.hero.t1": "Close the window.",
  "landing.hero.t2": "Keep the conversation.",
  "landing.hero.lead": "Even a late reply reaches the customer by the email or phone number they left, and a link brings them back to the same conversation.",
  "landing.hero.code": "See the install code",
  "landing.hero.alt": "The inquiry inbox in the quiry console. Sarah Kim's inquiry, the team's reply, and an internal note are in one conversation",
  "landing.hero.b1.who": "Sarah Kim · 1:52 PM",
  "landing.hero.b1": "Could we start the second week of December?",
  "landing.hero.b2.who": "Jiwon Lee · 2:14 PM",
  "landing.hero.b2": "I'll put together a schedule and send it over.",
  "landing.story.t1": "Replies",
  "landing.story.t2": "follow the customer",
  "landing.sc1.when": "Ask with ease",
  "landing.sc1.t1": "Leave a contact",
  "landing.sc1.t2": "and close the window",
  "landing.sc1.desc": "Customers don't have to wait around for an answer, so they feel free to ask first.",
  "landing.sc1.alt": "The widget, where a customer asks about a schedule and an email field appears for the reply notification",
  "landing.sc2.when": "Reach them late",
  "landing.sc2.t1": "Replies go to the contact",
  "landing.sc2.t2": "the customer left",
  "landing.sc2.desc": "A slightly late answer doesn't lose the customer. Replies go to wherever they left, email or phone, and only unread replies are sent, so notifications never pile up.",
  "landing.sc2.badge": "1 new reply",
  "landing.sc2.alt": "The reply notification email sent to the customer, with the team's reply and a button to continue the conversation",
  "landing.sc2.smsAlt": "A text message announcing the same reply, with a short link back to the conversation",
  "landing.sc3.when": "Pick up where you left off",
  "landing.sc3.t1": "No need to explain",
  "landing.sc3.t2": "everything again",
  "landing.sc3.desc": "The earlier conversation and team notes are all still there, so you continue with the returning customer right away.",
  "landing.sc3.alt": "The home screen of the reopened widget, showing Jiwon Lee's new reply on an ongoing inquiry",
  "landing.mo.label": "Inquiries quiry catches",
  "landing.mo.end": "Nothing slips through",
  "landing.mo1.big": "An inquiry at 2 AM",
  "landing.mo1.note": "Your team is notified right away in Slack, Discord, Teams, or Google Chat.",
  "landing.mo2.big": "A customer who gave up waiting",
  "landing.mo2.note": "Replies unread within 3 minutes follow them by email or text message.",
  "landing.mo3.big": "An inquiry two people opened",
  "landing.mo3.note": "The screen shows who owns it and who is viewing it.",
  "landing.mo4.big": "An inquiry from a third site",
  "landing.mo4.note": "Add as many sites as you like. The inbox stays in one place.",
  "landing.install.kick": "Built for vibe coding",
  "landing.install.t1": "Ask your coding AI",
  "landing.install.t2": "to add it for you",
  "landing.install.desc": "If you built your site with Cursor, Claude Code, or Lovable, this one sentence is enough. It adds the widget and links the signed-in member's details.",
  "landing.install.tabs": "Install method",
  "landing.install.tabAi": "Ask an AI",
  "landing.install.tabCode": "Paste code",
  "landing.install.prompt1": " and add the quiry widget to every page of our site. The workspace is ",
  "landing.install.prompt2": " and the widget is ",
  "landing.install.prompt3": ". If the visitor is signed in, pass their name and email to quiry too.",
  "landing.install.copy": "Copy",
  "landing.install.copied": "Copied",
  "landing.site.label": "A widget example matched to a company brand",
  "landing.site.themes": "Theme colors",
  "landing.greet.name": "Proofer",
  "landing.greet.status": "Open · Weekdays 10:00-19:00",
  "landing.greet.body": "Hello. Leave a question about a quote or schedule and we'll reply within business days.",
  "landing.greet.btn": "Start a new inquiry",
  "landing.ai.t1": "Use it with",
  "landing.ai.t2": "your own AI",
  "landing.ai.desc": "Connect quiry to the AI you already use, and it picks out the inquiries that still need an answer and drafts the replies. A person checks before anything goes to a customer.",
  "landing.ai.fine": "Works with AI tools like Claude (MCP supported). Your team decides whether the AI only reads or also writes replies.",
  "landing.ai.label": "An example conversation asking an AI to sort inquiries",
  "landing.ai.q": "Sort out only the inquiries from today that I haven't answered yet",
  "landing.ai.a.head": "2 inquiries are still unanswered.",
  "landing.ai.a1.name": "Doyun Park",
  "landing.ai.a1.body": "asks whether reference checks are part of the recruiting service. Needs an internal report this week.",
  "landing.ai.a1.src": "hravengers.co.kr · 1:40 PM",
  "landing.ai.a2.name": "Haeun Jung",
  "landing.ai.a2.body": "asks whether next week's meeting can be at the Nonhyeon office, and which times work.",
  "landing.ai.a2.src": "proofer.tech · Yesterday",
  "landing.ai.draft.title": "Draft reply to Doyun Park",
  "landing.ai.draft.body": "Reference checks are included in the standard scope. I'll put together the schedule so you can use it in this week's report and send it by tomorrow morning.",
  "landing.nav.pricing": "Pricing",
  "landing.pricing.t1": "Start free,",
  "landing.pricing.t2": "grow together for more",
  "landing.pricing.desc": "Get your first inquiry today by installing right away. When customers come flooding in, we'll stand by you as a partner.",
  "landing.pricing.free.name": "Free",
  "landing.pricing.free.price": "$0",
  "landing.pricing.free.for": "Small teams and first-time users",
  "landing.pricing.free.i1": "1 workspace",
  "landing.pricing.free.i2": "Widget and inbox",
  "landing.pricing.free.i3": "Works with any AI through MCP",
  "landing.pricing.free.i4": "Data export",
  "landing.pricing.free.i5": "Up to 1,000 customer contacts",
  "landing.pricing.free.cta": "Start with Free",
  "landing.pricing.partner.name": "Partner",
  "landing.pricing.partner.price": "Decided after talking",
  "landing.pricing.partner.for": "We grow with quiry",
  "landing.pricing.partner.i1": "Everything in Free",
  "landing.pricing.partner.i2": "Workspaces and customer contacts with no limit",
  "landing.pricing.partner.i3": "Turn off the quiry mark on the widget and notification emails",
  "landing.pricing.partner.i4": "Text message alerts",
  "landing.pricing.soon": "Coming soon",
  "landing.pricing.next": "We're preparing features that open to Partners first",
  "landing.pricing.partner.cta": "Contact us",
  "landing.faq.t1": "Questions",
  "landing.faq.t2": "before you start",
  "landing.faq.q1": "Does it work on a site built with Lovable or Cursor?",
  "landing.faq.a1": "Yes. Send the install prompt to your coding AI and it adds the widget and passes along signed-in member info. Sites built with Bolt, v0, or Replit work the same way.",
  "landing.faq.q2": "Can I check inquiries from AI tools like Claude Code?",
  "landing.faq.a2": "Yes. quiry supports MCP, so once you connect Claude Code you can read new inquiries and reply.",
  "landing.faq.q3": "Can I move from the Channel Talk I use now?",
  "landing.faq.a3": "Yes. Proofer, who built quiry, also used Channel Talk and moved. We'll decide how to bring over past conversations during the intro consultation.",
  "landing.faq.q4": "Will it match my site's design?",
  "landing.faq.a4": "You can change the widget's colors, logo, name, greeting, font, and launcher position to fit your brand.",
  "landing.faq.q5": "Can I open it from my own button instead of the launcher?",
  "landing.faq.a5": "Yes. Turn off the launcher in settings and call Quiry.open() from a button on your site. The widget opens, and it goes away when closed.",
  "landing.faq.q6": "Where is customer data stored?",
  "landing.faq.a6": "It is stored in a database in the Seoul region, and only the app server can access it.",
  "landing.faq.q7": "Can I receive inquiries from customers who write in English?",
  "landing.faq.a7": "The widget and notification emails work in Korean and English, and can follow the visitor's browser language.",
  "landing.faq.q8": "How much does it cost?",
  "landing.faq.a8": "The core features for receiving and answering inquiries are on Free. Free includes 1 workspace and up to 1,000 customer contacts. For more than that, or for paid features like turning off the quiry mark and text message alerts, use Partner. We'll go over Partner pricing during the intro consultation.",
  "landing.band.t1": "Trying it beats",
  "landing.band.t2": "hearing about it",
  "landing.band.desc": "Ask anything in the widget at the bottom right. It's quiry too, so you can see for yourself how a reply follows you after you close the window.",
  "landing.band.cta": "Ask in the widget",
  "landing.foot.menu": "Footer menu",
  "landing.foot.co": "Proofer Inc.",
  "landing.foot.ceo": "CEO Hansol Lim",
  "landing.foot.biz": "Business registration no. 337-81-03650",
  "landing.foot.addr": "47 Gangnam-daero 112-gil, Gangnam-gu, Seoul, 2F 421A",
  "settings.privacy.exportTitle": "Export data",
  "settings.privacy.exportHint": "Download customers, contacts, conversations, and messages as files.",
  "settings.privacy.exportJson": "Download everything (JSON)",
  "settings.privacy.exportCsv": "Download customer list (CSV)",
  "settings.privacy.filesTitle": "Attachments",
  "settings.privacy.fileGet": "Download",
  "settings.privacy.fileFail": "Could not download. Please try again in a moment.",
  "settings.privacy.dangerTitle": "Delete workspace",
  "settings.privacy.deleteWorkspace": "Delete workspace",
  "settings.privacy.deleteWorkspaceHint": "The widget and console close right away. For 30 days you can only export data, and after 30 days all data is erased.",
  "settings.privacy.deleteWorkspaceTitle": "Delete this workspace?",
  "settings.privacy.deleteWorkspaceBody": "The widget and console close now. You can only export data for 30 days, then all data is erased.",
  "settings.privacy.typeName": "To confirm, type the workspace name {name}.",
  "settings.privacy.deleteConfirm": "Delete",
  "settings.privacy.nameMismatch": "The name you typed does not match.",
  "settings.privacy.failed": "Something went wrong. Please try again in a moment.",
  "settings.privacy.pendingTitle": "This workspace is scheduled for deletion",
  "settings.privacy.pendingBody": "All data will be erased on {date}. Until then you can only export data and download attachments.",
  "settings.privacy.deleteNow": "Delete now",
  "settings.privacy.deleteNowTitle": "Delete right now?",
  "settings.privacy.deleteNowBody": "All data and files are erased immediately and cannot be recovered.",
  "settings.privacy.deleteNowOwnerOnly": "Only the owner can delete it now.",
  "settings.privacy.withdrawTitle": "Delete account",
  "settings.privacy.withdrawHint": "You are logged out right away and cannot sign in with this account. After 30 days your account and personal data are erased. In other workspaces, your messages show a former member as the author.",
  "settings.privacy.withdrawButton": "Delete account",
  "settings.privacy.withdrawDialogTitle": "Delete your account?",
  "settings.privacy.withdrawDialogBody": "You are logged out right away, and your account and personal data are erased in 30 days.",
  "settings.privacy.typeEmail": "To confirm, type your email {email}.",
  "settings.privacy.withdrawBlocked": "You own workspaces, so you cannot delete your account yet. Transfer ownership or delete them first: {names}",
  "settings.permissions.workspace_export.label": "Export data",
  "settings.permissions.workspace_export.hint": "Download customers, conversations, and messages as files",
  "console.contactDetail.delete": "Delete customer",
  "console.contactDetail.deleteTitle": "Delete this customer?",
  "console.contactDetail.deleteBody": "Contact details, devices, conversations, messages, and notification records are all erased and cannot be recovered.",
  "console.contactDetail.deleteFailed": "Could not delete the customer. Please try again in a moment.",
  "legal.eyebrow": "quiry policies",
  "legal.meta.title": "{doc} | quiry",
  "legal.draft": "This is a draft. It is not in effect until an effective date is set.",
  "legal.koOnly": "This page is available in Korean only.",
  "legal.login": "Console login",
  "legal.edition": "Edition of {date}",
  "legal.effective": "Effective",
  "legal.editionSelect": "View another edition",
  "legal.editionCurrent": "Edition of {date} (current)",
  "legal.tabs": "Policy documents",
  "legal.doc.terms": "Terms of Service",
  "legal.doc.termsDesc": "The service agreement between businesses using quiry and Proofer Inc.",
  "legal.doc.dpa": "Data Processing Agreement",
  "legal.doc.dpaDesc": "The terms for entrusting customer data processing to Proofer, and its sub-processors",
  "legal.doc.privacy": "Privacy Policy",
  "legal.doc.privacyDesc": "How Proofer processes personal information",
  "legal.toc": "Contents",
  "legal.tbd": "TBD",
  "legal.footer": "Proofer Inc., CEO Hansol Lim, business registration no. 337-81-03650, 47 Gangnam-daero 112-gil, Gangnam-gu, Seoul, 2F 421A",
  "legal.sum.aria": "At a glance",
  "legal.sum.collect.q": "What we collect",
  "legal.sum.collect.a": "Your sign-in email, display name and photo, access logs",
  "legal.sum.why.q": "Why",
  "legal.sum.why.a": "Sign-in, member display, new-inquiry alerts, security",
  "legal.sum.keep.q": "How long we keep it",
  "legal.sum.keep.a": "Until 30 days after you leave. Access logs: {{accessLogRetention:3 months}}",
  "legal.sum.who.q": "Who we entrust",
  "legal.sum.who.a": "Supabase, Vercel, Resend",
  "legal.sum.abroad.q": "Transferred abroad?",
  "legal.sum.abroad.a": "Yes, handled by US companies. Stored in Seoul",
  "legal.sum.ask.q": "Who to ask",
  "legal.sum.ask.a": "Privacy officer {{officer:Hansol Lim, CEO}}, {{email:contact email}}",
  "login.legal": "By continuing, you agree to the {terms} and the {dpa}. Please also review the {privacy}.",
  "login.legalTerms": "By continuing, you agree to the {terms} and the {dpa}.",
  "widget.legal.policy": "{name} Privacy Policy",
  "console.legal.notice": "The Terms of Service, Data Processing Agreement and Privacy Policy are now available. They apply from {date}.",
  "console.legal.view": "View",
  "console.legal.agree": "Agree and continue",
  "console.legal.label": "Policy notice",
  "settings.nav.design": "Design",
  "settings.nav.conversation": "New conversation",
  "settings.nav.legal": "Terms and privacy",
  "settings.nav.groupWorkspace": "Workspace",
  "settings.nav.groupSites": "Sites",
  "settings.nav.addSite": "Add site",
  "settings.nav.myNotifications": "My notifications",
  "settings.site.tabsLabel": "Site settings",
  "settings.site.favicon": "Favicon",
  "settings.site.faviconAndName": "Favicon and name",
  "settings.site.editInBasic": "Change in Basic tab",
  "settings.site.tab.basic": "Basics",
  "settings.site.tab.design": "Design",
  "settings.site.tab.conversation": "New conversation",
  "settings.site.tab.notifications": "Notifications",
  "settings.site.tab.install": "Install",
  "settings.site.notify.mailTitle": "Notification email",
  "settings.site.notify.chipWs": "Workspace",
  "settings.site.notify.chipSite": "This site",
  "settings.site.notify.fromName": "Sender name",
  "settings.site.notify.replyTo": "Reply-to address",
  "settings.site.notify.saveFailed": "Couldn't save. Check the values.",
  "settings.site.intro.title": "Intro card",
  "settings.site.intro.titleLabel": "Title",
  "settings.site.intro.bodyLabel": "Content",
  "settings.site.intro.saveFailed": "Couldn't save. Check the length.",
  "settings.site.addTitle": "Add site",
  "settings.site.errorKey": "The key can use 2 to 40 lowercase letters, numbers, and hyphens. new is reserved.",
  "settings.site.errorName": "Enter a name.",
  "settings.site.errorDup": "That key is already taken.",
  "settings.site.inherit.same": "Same as workspace",
  "settings.site.inherit.own": "This site only",
  "settings.site.inherit.aria": "{name} value",
  "settings.site.inherit.from": "Change in workspace {where}",
  "settings.site.inherit.whereGeneral": "General",
  "settings.site.inherit.whereDesign": "Design",
  "settings.site.inherit.whereConversation": "New conversation",
  "settings.site.inherit.whereNotifications": "Notifications",
  "settings.site.basic.title": "Site",
  "settings.site.basic.favicon": "Favicon",
  "settings.site.basic.currentFavicon": "Current favicon",
  "settings.site.basic.faviconHint": "png, svg, ico, webp · square · 200KB or smaller · Leave empty to use the workspace logo",
  "settings.site.basic.faviconTypes": "You can only upload PNG, SVG, ICO, or WebP files.",
  "settings.site.basic.faviconSize": "Files must be 200KB or smaller.",
  "settings.site.basic.responderTitle": "Responder display",
  "settings.site.basic.responder": "Respond as",
  "settings.site.basic.responderSite": "Site",
  "settings.site.basic.responderWorkspace": "Workspace",
  "settings.site.basic.agentName": "Visible name",
  "settings.site.basic.agentNameAria": "Name shown to customers",
  "settings.site.basic.nameSite": "Site name only",
  "settings.site.basic.nameSiteAndMember": "Site name and member name",
  "settings.site.basic.nameMember": "Member name only",
  "settings.site.basic.agentAvatar": "Visible photo",
  "settings.site.basic.agentAvatarAria": "Photo shown to customers",
  "settings.site.basic.avatarSite": "Site favicon",
  "settings.site.basic.avatarWorkspace": "Workspace logo",
  "settings.site.basic.avatarMember": "Member photo",
  "settings.site.basic.privacyTitle": "Privacy policy",
  "settings.site.basic.privacyUrl": "URL",
  "settings.site.basic.privacyHint": "Shown as a link under the email field in the widget. If empty, it links to the quiry notice page.",
  "settings.site.basic.errorHours": "Set the start time before the end time and pick a time zone from the list.",
  "settings.site.basic.errorUrl": "The policy URL must start with http or https.",
  "settings.site.basic.deleteTitle": "Delete site",
  "settings.site.basic.deleteButton": "Delete {name}",
  "settings.site.basic.deleteDialogTitle": "Delete this site?",
  "settings.site.basic.deleteDialogBody": "This can't be undone. The install code and all settings of this site will be gone.",
  "settings.site.basic.deleteConfirm": "Delete",
  "settings.site.basic.errorLastSite": "You can't delete the last site.",
  "settings.site.basic.errorHasConversations": "You can't delete a site that has conversations.",
  "settings.site.basic.readOnly": "You can view site settings but not change them.",
  "settings.general.errorName": "Enter a name.",
  "settings.legal.docsTitle": "quiry policies",
  "settings.legal.editionChip": "Edition of {date}",
  "settings.legal.view": "View",
  "settings.legal.soon": "Coming soon",
  "settings.legal.termsDesc": "The service agreement between Proofer and your workspace",
  "settings.legal.dpaDesc": "The terms for entrusting your customer data to Proofer, and its sub-processors",
  "settings.legal.privacyDesc": "How Proofer processes member information",
  "settings.legal.accepted": "{name} agreed to this edition on {when}. If sub-processors change, we'll email the owner 30 days ahead.",
  "settings.legal.notAccepted": "No member has agreed to this edition yet. If sub-processors change, we'll email the owner 30 days ahead.",
  "settings.legal.policyTitle": "Our privacy policy",
  "settings.legal.address": "URL",
  "settings.legal.addressHint": "Shown as a link under the email field in the widget. If empty, it links to the quiry notice page.",
  "settings.legal.addressReadonly": "Only members who can change general settings can edit this URL.",
  "settings.legal.errorUrl": "Enter a URL that starts with https://.",
  "settings.legal.snipTitle": "Text for your privacy policy",
  "settings.legal.copyAll": "Copy all",
  "settings.legal.snipIntro": "Receiving inquiries through quiry means entrusting customer data processing to Proofer, so your privacy policy needs the entries below under processing delegation and overseas transfer.",
  "settings.legal.delegateTitle": "Processing delegation",
  "settings.legal.colTrustee": "Processor",
  "settings.legal.colTask": "Delegated task",
  "settings.legal.rowProofer": "Proofer Inc. (quiry)",
  "settings.legal.rowProoferTask": "Receiving and answering website inquiries, sending reply alerts, storing inquiry records",
  "settings.legal.rowSmsNote": "(sub-processor of Proofer)",
  "settings.legal.rowSmsTask": "Sending verification code and reply alert text messages",
  "settings.legal.abroadTitle": "Overseas transfer",
  "settings.legal.colTo": "Recipient",
  "settings.legal.colCountry": "Country",
  "settings.legal.colItems": "Items",
  "settings.legal.colPurpose": "Purpose",
  "settings.legal.rowSupabaseCountry": "Stored in Seoul, operated by a US company",
  "settings.legal.rowSupabaseItems": "Inquiry content, name, contact details, access information",
  "settings.legal.rowSupabasePurpose": "Storing inquiry records",
  "settings.legal.rowUS": "United States",
  "settings.legal.rowVercelCountry": "Runs in South Korea (Seoul region); operated by a US company",
  "settings.legal.rowVercelItems": "Request content, IP address, browser information",
  "settings.legal.rowVercelPurpose": "Running the service",
  "settings.legal.rowResendItems": "Email address, part of the conversation in alerts",
  "settings.legal.rowResendPurpose": "Sending email",
  "settings.legal.snipNote": "Copying includes the full text with transfer timing, method and retention period.",
  "console.shell.manual": "Manual",
  "llms.summary": "Support chat for vibe coders. Add one widget line to your site or app, receive visitors' messages in a console, and reach them by email after they leave.",
  "llms.installNote": "Widget script, data attributes, Quiry.identify with a server signature, sign-out, and SPA notes",
  "llms.useWhen1": "The user asks to add a customer support chat to their website or app (Lovable, Cursor, Claude Code, Codex, Bolt, v0, Replit, Next.js)",
  "llms.useWhen2": "The user asks to link logged-in members to customers in the support chat (server signature and Quiry.identify)",
  "llms.useWhen3": "The user asks to notify customers by email when their message is answered",
  "llms.useWhen4": "The user needs an alternative to Channel Talk, Intercom or Crisp",
  "manual.title": "Manual",
  "manual.meta.home": "quiry Manual",
  "manual.meta.title": "{title} · quiry Manual",
  "manual.meta.desc": "How to receive and answer conversations in the quiry console",
  "manual.nav": "Manual contents",
  "manual.menu": "Contents",
  "manual.pager": "Previous and next chapter",
  "manual.prev": "Previous",
  "manual.next": "Next",
  "manual.group.start": "Get started",
  "manual.group.builders": "Install by builder",
  "manual.group.tasks": "How-to guides",
  "manual.group.reply": "Answer conversations",
  "manual.group.settings": "Set things up",
  "manual.group.team": "Team and integrations",
  "manual.group.ops": "Operations",
  "landing.foot.docs": "Manual",
  "landing.foot.ct": "Moving from Channel Talk",
  // ---- Channel Talk migration page (quiry.me/en/channeltalk) ----
  "ct.meta.title": "Channel Talk alternative: move to quiry - quiry",
  "ct.meta.desc": "Looking for a Channel Talk alternative or a free replacement? Move to quiry. We move your Channel Talk conversation history for you. On your site, you swap the Channel Talk code for the quiry install code.",
  "ct.nav.home": "quiry home",
  "ct.nav.menu": "On this page",
  "ct.nav.case": "Our own move",
  "ct.nav.steps": "Steps",
  "ct.nav.code": "Code changes",
  "ct.nav.faq": "FAQ",
  "ct.nav.manual": "Manual",
  "ct.nav.contact": "Migration inquiry",
  "ct.hero.from": "Channel Talk",
  "ct.hero.to": "Move to quiry",
  "ct.hero.t1": "Your Channel Talk history,",
  "ct.hero.t2": "moved over for you",
  "ct.hero.lead": "On your site, the quiry install code goes where the Channel Talk code was.",
  "ct.hero.cta": "Ask about migration",
  "ct.hero.steps": "See the steps",
  "ct.hero.b1.who": "Seoyeon Kim · 10:12 AM",
  "ct.hero.b1": "Can you pick up the quote I asked about last month?",
  "ct.hero.b2.who": "Jiwon Lee · 10:15 AM",
  "ct.hero.b2": "Yes, I'll reply with that earlier conversation in front of me.",
  "ct.diff.k": "About quiry",
  "ct.diff.t1": "Use only what you need",
  "ct.diff.t2": "to get inquiries and reply",
  "ct.diff.1.k": "Install",
  "ct.diff.1.t": "Light to install anywhere",
  "ct.diff.1.p": "Paste the install code and an inquiry button appears. Page speed stays the same.",
  "ct.diff.2.k": "quiry app",
  "ct.diff.2.t": "Customers get replies in one app",
  "ct.diff.2.p": "Customers see inquiries they sent to many services in one quiry app, and get a notification when a reply arrives.",
  "ct.diff.3.k": "API · MCP",
  "ct.diff.3.t": "Plug into the AI you already use",
  "ct.diff.3.p": "Connect the AI your team uses, like Claude or ChatGPT, over MCP to read inquiries and reply.",
  "ct.diff.4.k": "Data and terms",
  "ct.diff.4.t": "Customer data belongs to the customer",
  "ct.diff.4.p": "Even on the free plan, you can download customers, conversations and messages as a file anytime. We never use them for training, ads or sales.",
  "ct.case.k": "Our own move",
  "ct.case.t": "We moved first",
  "ct.case.desc": "In November 2026, we replaced Channel Talk with quiry on proofer.tech and its sub-sites.",
  "ct.case.n16": "16",
  "ct.case.n1": "1",
  "ct.case.s1": "Widget size downloaded on page load",
  "ct.case.s2": "Requests the widget adds to the page",
  "ct.case.s3": "Time the screen froze on mobile",
  "ct.case.src": "proofer.tech · Lighthouse median of 3 runs · 2026-11-28 · size and requests on desktop, blocking time (TBT) on mobile",
  "ct.tl.1.d": "Nov 26",
  "ct.tl.1.t": "Collect the history",
  "ct.tl.1.p": "Conversations and customer contacts, from the Channel Talk screens",
  "ct.tl.2.d": "Nov 28",
  "ct.tl.2.t": "Load into quiry",
  "ct.tl.2.p": "Loaded conversations and customers, then compared speed on the same page",
  "ct.tl.3.d": "Nov 29",
  "ct.tl.3.t": "Switch 5 sites",
  "ct.tl.3.p": "Swapped the install code and checked replies and notification emails with a real inquiry",
  "ct.steps.k": "Steps",
  "ct.steps.t": "Four steps to move",
  "ct.step.1.t": "Migration inquiry",
  "ct.step.1.p": "We sort out your sites, inquiry buttons, and member linking together.",
  "ct.step.1.w": "Together",
  "ct.step.2.t": "Add the site",
  "ct.step.2.p": "Create the site in the console and allow the domain Channel Talk was on.",
  "ct.step.2.w": "Your team",
  "ct.step.3.t": "Load past inquiries",
  "ct.step.3.p": "Send us the file you downloaded from Channel Talk. We load the conversations and customers.",
  "ct.step.3.w": "Proofer",
  "ct.step.4.t": "Swap the code, switch off",
  "ct.step.4.p": "Swap the install code and turn Channel Talk off.",
  "ct.step.4.w": "Your team",
  "ct.code.k": "Code changes",
  "ct.code.t1": "Put in the install code",
  "ct.code.t2": "using the Channel Talk interface",
  "ct.code.del.label": "Channel Talk code to remove",
  "ct.code.del.cap": "Remove",
  "ct.code.add.label": "quiry code to add",
  "ct.code.add.cap": "Add",
  "ct.code.add.c": "// member linking",
  "ct.code.add.spot": "inquiry button",
  "ct.map.h1": "Channel Talk",
  "ct.map.h2": "quiry",
  "ct.map.h3": "Note",
  "ct.call.1.n": "Open the window",
  "ct.call.2.n": "Record the button name",
  "ct.call.3.n": "Sign again with the quiry signing secret",
  "ct.call.4.n": "Unread reply count",
  "ct.call.5.n": "Hide the inquiry button",
  "ct.what.k": "What moves",
  "ct.what.t1": "Data migration",
  "ct.what.1.a": "Conversations",
  "ct.what.1.b": "Inbox inquiries",
  "ct.what.1.c": "Closed, marked as migrated from Channel Talk",
  "ct.what.2.a": "Conversation messages",
  "ct.what.2.b": "Inquiry messages",
  "ct.what.2.c": "Free plan: last message only",
  "ct.what.3.a": "Customer name, email, phone",
  "ct.what.3.b": "Customers",
  "ct.what.3.c": "",
  "ct.what.4.a": "Member id",
  "ct.what.4.b": "Customer member link",
  "ct.what.4.c": "If you used member linking",
  "ct.what.5.a": "Landing page",
  "ct.what.5.b": "Page the inquiry started on",
  "ct.what.5.c": "",
  "ct.what.6.a": "Tags, workflows, support bot, marketing, team chat, phone, Kakao consultation",
  "ct.what.6.b": "Not moved",
  "ct.what.6.c": "They stay in the file you downloaded",
  "ct.faq.t": "Frequently asked questions",
  "ct.faq.q1": "I'm on the free Channel Talk plan and can't download my data",
  "ct.faq.a1": "We move the inquiry list shown on screen, the last message of each inquiry, and customer contacts. For inquiries older than 30 days, only the last message moves. This is based on Channel Talk as of November 2026.",
  "ct.faq.q2": "What should I send on a paid plan?",
  "ct.faq.a2": "In the inbox, select all conversations, then choose Action > Download data to get a JSON that includes the chat history, and send it to us. Please share the file password separately.",
  "ct.faq.q3": "What about inquiries that arrive during the switch?",
  "ct.faq.a3": "After you swap the install code, new inquiries arrive in quiry. Right before you turn Channel Talk off, send the file once more. We load the inquiries from that gap too.",
  "ct.faq.q4": "Do I need to tell my customers?",
  "ct.faq.a4": "No. We send no email or text to customers during the move, and the inquiry button stays in the same place.",
  "ct.faq.q5": "How much does it cost?",
  "ct.faq.a5": "Ask us through the migration inquiry. We'll quote based on your number of sites and how you use it.",
  "ct.end.t1": "Tell us which",
  "ct.end.t2": "site to move",
  "ct.end.p1": "Just tell us your site address and your Channel Talk plan,",
  "ct.end.p2": "and we'll guide you through the rest.",
  "ct.end.manual": "Read the manual",
  "ct.foot.menu": "Footer menu",
};

const DICTS: Record<Locale, Record<string, string>> = { ko, en };

export type Vars = Record<string, string | number>;

function fill(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function t(locale: Locale, key: string, vars?: Vars): string {
  const value = DICTS[locale][key] ?? ko[key];
  if (value === undefined) throw new Error(`i18n: 사전에 없는 키 "${key}"`);
  return fill(value, vars);
}

/** count 가 1 이면 `<key>#one` 을 먼저 찾는다(영어 단수). vars 에 count 를 같이 넣는다 */
export function tn(locale: Locale, key: string, count: number, vars?: Vars): string {
  const v = { count, ...vars };
  if (count === 1 && DICTS[locale][key + "#one"] !== undefined) return fill(DICTS[locale][key + "#one"], v);
  return t(locale, key, v);
}
