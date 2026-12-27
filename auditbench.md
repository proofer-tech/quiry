# Review notes for Audit Bench Ai (quiry)

quiry 는 프루퍼 사이트의 문의 채팅이다. Next.js 16 app router, Supabase(서버 전용 접근), Vercel.

## 보안
- `src/lib/db.ts` 의 `db()` 는 SUPABASE_SECRET_KEY 를 쓴다. 이 모듈이나 `import "server-only"` 가 붙은 모듈을 "use client" 파일에서 import 하면 critical 로 잡는다.
- 브라우저용 Supabase 클라이언트(`supabase-browser.ts`)는 운영자 로그인과 실시간 구독에만 쓴다. 이걸로 테이블을 읽거나 쓰는 코드는 잡는다.
- 테이블은 RLS 정책 없이 막혀 있고 앱 서버만 접근한다. 콘솔 API(`src/app/api/console/[ws]`)의 조회와 쓰기는 모두 `workspace_id` 로 범위를 묶어야 한다. 빠지면 다른 워크스페이스 데이터 노출로 본다.
- 콘솔 쓰기 동작은 `requireAccount` 다음에 `requirePermission` 이나 `assertCan` 으로 권한을 확인한다(`src/lib/console-auth.ts`). 권한 확인 없는 새 쓰기 경로는 잡는다.
- 토큰과 서명 비교는 `timingSafeEqual` 로 한다. `===` 로 비밀값을 비교하면 잡는다.
- 비밀값(키, 토큰, 비밀번호, 방문자 토큰)을 로그나 응답 본문에 넣으면 잡는다.
- 위젯 iframe 의 message 수신은 `e.origin === location.origin` 과 `quiry: true` 를 확인한다. 미리보기 테마는 `sanitizeTheme` 을 거친다. 이 확인이 빠지면 잡는다.
- 위젯을 띄울 도메인은 `next.config.ts` 의 `FRAME_ANCESTORS` 로만 늘린다. `*` 나 너무 넓은 와일드카드는 잡는다.

## 데이터 흐름
- 메시지 발송, 읽음, 상태 변경, 배정, 연락처 식별과 병합은 `cmd_*` RPC 로만 한다(이벤트가 함께 남는다). 이 테이블들(conversations, messages, contacts 병합, contact_identities 추가)을 `db().from(...)` 로 직접 insert/update 하면 잡는다. 동의 기록(consent_items, consent_texts, consent_events, consents)도 `cmd_consent` 로만 쓴다(DB 가 직접 쓰기 권한을 회수했고 트리거도 막는다). 직접 입력(수기 기록)은 경로와 증빙이 모두 있어야 저장한다.
- 직접 쓰기가 허용되는 곳: operator_presence, subscriptions, api_tokens.last_used_at, workspaces 설정, contacts 표시 정보 수정.
- 큐는 pgmq(`q_send`, `q_read`, `q_delete`, `q_archive`). 처리 실패 시 메시지를 지우지 않고 남기는지 본다.
- MCP `reply` 는 고객에게 실제로 발송된다. 확인 없이 자동 발송하는 경로를 만들면 잡는다.

## 위젯 로더
- `loader/w.js` 는 고객 사이트에 실린다. gzip 3072B 예산이 있고 `scripts/build-loader.mjs` 가 넘으면 빌드를 막는다. 큰 의존성 추가나 예산을 늘리는 변경은 잡는다.
- 로더는 호스트 페이지 전역을 더럽히지 않는다(`window.Quiry` 외 전역 금지).

## 자체 문의 위젯
- quiry 자체 위젯(`SiteWidget`)은 누가 그 화면을 쓰다가 오류를 겪고 누구에게 문의해야 하는지로 가른다. 사용자(quiry 에 가입해 쓰는 쪽)의 고객이 겪어 사용자에게 문의해야 하면 사용자의 화면이라 붙이지 않고, 사용자가 겪어 quiry 에 문의해야 하면 콰이어리의 화면이라 붙인다. 오류 화면(`ErrorScreen`, 404 포함)도 같은 기준이다. 사용자의 화면은 설문, 짧은 주소 방문자, 공개 약관, 수신 거부이고, 그 주소를 잘못 옮기거나 잘라 연 404(link 의 한 마디 주소, form 의 `/f`, send 의 `/u`, term 의 `/<ws>`)도 든다. 워크스페이스나 토큰이 없어도 주소 모양으로 가르고, 대소문자를 가리지 않는다. 콰이어리의 화면은 위젯을 열 수 있어야 한다: 떠 있는 버튼을 숨기는 것은 레일에 문의 버튼이 있는 콘솔 화면뿐이다. 콘솔 주소라도 레일 없는 화면(삭제 예약, 잠긴 워크스페이스의 안내 카드)은 화면의 표시(`qc-solo`)를 `ScreenMark` 로 알려 보인다. 판정은 `src/components/embed/widget-mode.ts` 한 곳에 두고, 새 `page.tsx` 는 `scripts/test-widget-mode.ts` 의 `PAGES` 에 분류한다. 사용자의 화면을 `show` 나 `hidden` 으로 분류하면 잡는다.

## 디자인 시스템
- 색, 반경, 글자 크기는 `--q-*` 토큰(`src/lib/theme.ts`, `src/styles/q-base.css`)으로만 쓴다. CSS 와 인라인 스타일의 하드코딩 hex, px 반경은 needs_work 로 잡는다.
- 선은 1px, 강조 2px. 그림자는 떠 있는 요소에만 하나.

## 무시
- `public/brand/**`, `public/fonts/**` 는 생성된 자산이다. 보안 문제만 본다.
- `scripts/import-channeltalk.mjs` 는 1회성 이관 스크립트다. 보안 문제만 본다.
- UI 문구는 사전(src/lib/i18n.ts)에 ko 와 en 을 같이 둔다(키 `<영역>.<화면>.<요소>`, 자리표시자 `{name}`, 영어 단수 `#one`, 사용자가 입력한 내용은 번역하지 않음). 코드에 한글 리터럴을 직접 쓰지 않는다(`pnpm i18n:check` 는 문자열, 템플릿, JSX 글, 정규식에 한글이 있는 줄만 센다. 주석과 랜딩 본문 파일은 세지 않는다. 제외하지 않은 줄이 `scripts/i18n-check.mjs` 의 기준값보다 늘거나 제외 파일이 허용 줄 수를 넘으면 실패하고, 줄면 기준값과 허용 줄 수를 낮춘다. 번역 대상이 아닌 줄은 스크립트의 `EXCLUDE` 에 줄 수와 이유를 적는다).
- polyfill 제안은 하지 않는다(Node 20+, 최신 브라우저 대상).
