<p align="center">
  <img src="docs/readme/og.png" alt="quiry" width="100%">
</p>

# quiry

사이트에 붙이는 문의 채팅 위젯과, 그 문의를 받아 답하는 운영 콘솔입니다. 프루퍼가 채널톡을 대신해 직접 운영합니다.

- 운영: https://quiry.me (Vercel `proofer/quiry`, 리전 icn1)
- DB: Supabase `quiry` (byusdweoiukgmlopvcrw, 서울). 테이블은 RLS 정책 없이 막혀 있고 앱 서버만 secret key 로 접근합니다
- 스펙과 결정 이력: 팀 프루퍼 워크스페이스 `프로젝트/quiry/`
- 화면 시안: Claude Design 캔버스가 정본이고, 레포에는 떠 온 사본이 [`design/snapshot/`](design/snapshot) 에 있습니다. 규칙은 [design/README.md](design/README.md)

## 무엇을 하나

| 영역 | 내용 |
|---|---|
| 위젯 | 홈, 내 문의 목록, 대화, 이메일 확인 코드. 테마(색, 로고, 이름, 인사말, 글꼴, 런처 위치)는 워크스페이스마다 정합니다 |
| 받은 문의 | 내 담당, 담당자 없음, 안 읽음 같은 보기와 위젯별 필터. 답장과 내부 메모, 담당자 지정, 보류, 종료. 다른 멤버가 같은 문의를 보고 있으면 표시됩니다 |
| 고객 | 고객 목록(검색, 필터, 저장한 검색)과 고객 상세(연락처, 기기, 문의 기록, 활동) |
| 알림 | 고객에게는 답변 알림 메일, 멤버에게는 새 문의 메일과 브라우저 푸시. 웹훅은 Slack, Discord, Microsoft Teams, Google Chat 프리셋과 직접 설정(method, query, headers, body)을 지원합니다. 문자는 준비 중입니다 |
| 멤버와 권한 | 역할 없이 권한 그룹으로 묶어 줍니다. 초대 메일, API 토큰 |
| 다국어 | 한국어, 영어. 콘솔은 사람마다, 위젯은 워크스페이스마다 고릅니다 |
| MCP | Claude 같은 MCP 클라이언트에서 문의를 읽고 답하고 고객을 찾습니다 |

## 사이트에 붙이기

설정 > 위젯과 설치에서 위젯을 만들고, 나오는 코드를 사이트 `<body>` 끝에 붙입니다.

```html
<script src="https://quiry.me/w.js" data-workspace="proofer" data-widget="proofer" async></script>
```

| 속성 | 하는 일 |
|---|---|
| `data-workspace`, `data-widget` | 워크스페이스와 위젯 키(필수) |
| `data-launcher="false"` | 오른쪽 아래 런처를 숨기고 코드로만 엽니다 |
| `data-position="left"` | 런처를 왼쪽에 둡니다. 기본은 테마 설정을 따릅니다 |
| `data-color="#344FE0"` | 위젯이 뜨기 전 런처 색. 기본은 테마 설정을 따릅니다 |
| `data-page-query="false"` | quiry 로 보내는 페이지 주소에서 쿼리(`?` 뒤)와 해시(`#` 뒤)를 뺍니다. 사이트의 referrer 정책이 `unsafe-url` 이나 `no-referrer-when-downgrade` 면 이 태그에 `referrerpolicy="strict-origin"` 도 넣습니다 |

위젯은 그 위젯에 등록한 도메인(허용 도메인)에서만 뜹니다.

### 코드로 다루기

로더가 뜨기 전에 부를 수 있도록 큐를 먼저 둡니다.

```html
<script>
  window.Quiry = window.Quiry || { q: [] };
  ["open", "close", "identify", "onReady", "onError", "onUnread"].forEach(function (m) {
    Quiry[m] = Quiry[m] || function () { Quiry.q.push([m, arguments]); };
  });
</script>
```

| 호출 | 하는 일 |
|---|---|
| `Quiry.open({ spot })` | 상담창을 엽니다. `spot` 은 누른 자리 이름으로 대화에 남습니다 |
| `Quiry.close()` | 닫습니다 |
| `Quiry.isOpen()` | 열려 있는지 |
| `Quiry.identify({ id, email, name, hash })` | 로그인한 사용자를 고객과 연결합니다(아래) |
| `Quiry.onReady(cb)`, `Quiry.onError(cb)` | 위젯 준비, 실패(15초 안에 준비 신호가 없을 때) |
| `Quiry.onUnread(cb)` | 안 읽은 답변 수가 바뀔 때 |
| `Quiry.destroy()` | 위젯을 걷어 냅니다 |

알림 메일의 "대화 이어가기" 링크는 사이트 주소에 `quiry_open`, `quiry_key` 를 붙여 보냅니다. 로더가 이 값을 읽어 그 대화를 열고 주소에서 지웁니다.

### 로그인 사용자 연결

설정 > 위젯과 설치의 "로그인 사이트 연결"에 있는 비밀 키로 서버에서 hash 를 만들어 넘기면, 같은 사용자의 문의가 기기와 상관없이 한 고객으로 모입니다.

```js
import { createHmac } from "node:crypto";
const hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");
// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })
```

## MCP

설정 > API 토큰에서 토큰을 만들고 연결합니다. 토큰마다 권한을 고릅니다.

```bash
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <토큰>"
```

Claude 커스텀 커넥터(설정 > 커넥터 추가)는 인증 방식을 셋 중 하나로 고릅니다.

- 지금 로그인: 커넥터 URL 만 넣습니다. Claude 가 OAuth 로 워크스페이스와 권한을 묻습니다
- 필요할 때 로그인: 같은 URL 을 넣습니다. 연결과 도구 목록은 로그인 없이 되고, 도구를 처음 부르는 시점에 로그인을 안내합니다
- 로그인 없음: 요청 헤더에 `Authorization: Bearer <토큰>` 을 넣습니다. OAuth 없이 토큰의 권한만큼 모든 도구가 동작하고, 잘못된 토큰은 401 입니다

도구: `list_conversations`, `get_conversation`, `reply`, `add_note`, `set_status`, `assign`, `search_contacts`, `get_contact`, `list_events`.
`reply` 는 고객에게 바로 나가므로 사람이 확인한 뒤 부릅니다.

## 코딩 AI 스킬

`skills/quiry/SKILL.md` 는 코딩 AI가 사용자의 요청(문의 폼, 설문, 단축 링크, 뉴스레터, 동의 칸)에 맞는 quiry 앱을 고르고 설치하게 하는 스킬입니다. 이 레포가 Claude Code 플러그인 마켓플레이스이기도 해서 스킬과 MCP 서버를 함께 설치합니다.

```
/plugin install quiry --marketplace proofer-tech/quiry
```

다른 코딩 AI(Codex, Cursor 등)는 skills CLI 로 스킬만 받습니다.

```bash
npx skills add proofer-tech/quiry
```

## 구조

- Next.js 16(App Router), React 19, TypeScript. 외부 UI 라이브러리 없이 `src/styles`, `src/components/console/console.css` 로 그립니다
- `loader/core.js`(코어), `loader/chat.js`(chat 모듈): 사이트에 붙는 로더. `pnpm build` 앞에서 `scripts/build-loader.mjs` 가 줄여 `public/core.js`, `public/m/chat.js` 로 냅니다. 옛 `public/w.js` 는 core.js 의 복사본입니다
- `src/app/w/[ws]/[widget]`: 로더가 띄우는 위젯 iframe
- `src/app/console/[ws]`: 운영 콘솔(받은 문의, 고객, 설정)
- `src/app/api`: 위젯 API, 콘솔 API, MCP, 알림 처리(`worker`), 파비콘과 아바타
- `src/lib/notify`: 알림 규칙과 채널(메일 Resend, 웹훅, 브라우저 푸시, 문자). 이벤트는 Postgres 큐(pgmq)에 쌓이고 `/api/worker` 가 꺼내 보냅니다
- `src/lib/i18n.ts`: 한국어, 영어 문구 사전. 화면 문구는 모두 여기서 꺼내 씁니다(`t(locale, key)`)
- `supabase/migrations`: DB 변경. 운영 적용은 사람이 승인합니다

## 플랜
워크스페이스는 기본 `free`(고객 연락처 1,000명, DB 트리거가 강제, 도달하면 소유자에게 메일과 콘솔 배너). Partner 는 협의 뒤 운영이 `psql "$POSTGRES_URL_NON_POOLING" -v slug=<슬러그> -v plan=partner -f scripts/set-plan.sql` 로 켭니다(서비스 키 접속, 서버 전용). 시험은 로컬 QA DB 에서 `sh scripts/test-plan-limit.sh`.

## 로컬 QA DB

`.env.local` 의 Supabase 는 운영 DB 라서 아직 적용하지 않은 마이그레이션을 QA 에 쓸 수 없습니다. docker 로 로컬 DB 를 띄워 씁니다(docker 와 `supabase login` 필요).

```bash
scripts/qa-local.sh up     # 운영 스키마(읽기 전용 덤프)를 적재하고 pgmq 큐(events, jobs)를 만든 뒤 시드(/c/proofer)
scripts/qa-local.sh dev    # 로컬 DB 에 붙여 http://localhost:3031 에서 실행
scripts/qa-local.sh down
```

기초 스키마가 저장소에 없어서 첫 `up` 에서 운영 스키마만 덤프해 `/tmp/quiry-qa/schema.sql` 에 둡니다(데이터는 가져오지 않습니다). 로컬 DB 는 `postgresql://postgres:postgres@127.0.0.1:54322/postgres` 입니다. 메일은 `.env.local` 의 키를 그대로 쓰므로 로그인 메일 발송은 실제 발송이 될 수 있습니다. 운영에 아직 적용되지 않은 마이그레이션(현재 20261204100000, 20261204150000)은 `up` 이 로컬 DB 에 적용합니다. 운영에 적용되면 `scripts/qa-local.sh` 의 목록에서 지웁니다. 포트는 `supabase status` 가 정한 값을 `dev` 와 `up` 이 읽어 쓰므로 다른 로컬 스택과 겹쳐도 됩니다.

## 개발

```bash
pnpm i
vercel env pull .env.local   # 또는 .env.example 을 채웁니다
pnpm dev                     # http://localhost:3030 (quiry 설문: http://form.localhost:3030, 호스트별로 따로 로그인)
```

| 명령 | 하는 일 |
|---|---|
| `pnpm typecheck` | 타입 검사 |
| `pnpm build` | 로더를 줄이고 앱을 빌드합니다 |
| `pnpm i18n:check` | 사전 밖 한글 리터럴 줄이 기준값보다 늘거나 제외 파일의 허용 줄 수를 넘으면 실패합니다(주석과 랜딩 본문은 세지 않음) |
| `pnpm test:locale` | 언어 고르기 규칙 시험 |

구현은 dira 티켓으로 하고, 화면은 `design/snapshot/` 의 보드와 같아야 합니다. main 에 합치면 운영으로 배포됩니다.

## 채널톡 이관

```bash
node --env-file=.env.local scripts/import-channeltalk.mjs <chats.json> <contacts.json>
```

유료 플랜 공식 내보내기(JSON 또는 비밀번호 zip)는 파일 하나만 넘긴다. zip 비밀번호는 환경변수 `CHANNELTALK_ZIP_PASSWORD` 로 준다.

2026-11-26 수집본(워크스페이스 `프로젝트/quiry/이관/`)을 2026-11-28 에 넣었습니다. 대화 25건, 메시지 27건.
(source, source_id) upsert 라 다시 돌려도 중복이 생기지 않습니다.
