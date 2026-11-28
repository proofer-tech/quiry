# quiry

프루퍼 사이트의 문의 채팅. 채널톡을 대체한다. 스펙과 결정 이력은 팀 프루퍼 워크스페이스 `프로젝트/quiry/` 에 있다.
화면 시안은 Claude Design 캔버스가 정본이고, 레포에는 떠 온 사본이 `design/snapshot/` 에 있다. 규칙은 [design/README.md](design/README.md).

- 운영: https://quiry.vercel.app (Vercel `proofer/quiry`, 리전 icn1)
- DB: Supabase `quiry` (byusdweoiukgmlopvcrw, 서울). 테이블은 RLS 정책 없이 막혀 있고 앱 서버만 secret key 로 접근한다
- 관리 페이지: `/admin` (비밀번호 로그인, 비밀번호는 `ADMIN_PASSWORD`)
- MCP: `/api/mcp` (Streamable HTTP, `Authorization: Bearer $MCP_TOKEN`)

## 사이트에 붙이기

```html
<script>
  window.Quiry = window.Quiry || { q: [] };
  ["open", "close", "identify", "onReady", "onError"].forEach(function (m) {
    Quiry[m] = Quiry[m] || function () { Quiry.q.push([m, arguments]); };
  });
</script>
<script src="https://quiry.vercel.app/widget.js" data-site="proofer" async></script>
```

| 호출 | 하는 일 |
|---|---|
| `Quiry.open({ spot })` | 상담창 열기. spot 은 누른 자리 이름으로 대화에 남는다 |
| `Quiry.close()` | 닫기 |
| `Quiry.identify({ id, email, name })` | 로그인 사용자 연결 |
| `Quiry.onReady(cb)`, `Quiry.onError(cb)` | 위젯 준비와 실패(10초 안에 준비 신호가 없을 때) |

`data-site`: proofer, ax, blog, sism, hravengers, pofol, withcto (`sites` 테이블).
`data-launcher="false"` 면 우하단 버튼을 숨기고 코드로만 연다. `data-color` 로 버튼 색을 바꾼다.
위젯 iframe 을 띄울 수 있는 도메인은 `next.config.ts` 의 `FRAME_ANCESTORS` 다. 새 도메인은 여기에 더한다.
시험 페이지: `/demo.html`

## 동작

- 방문자는 첫 메시지 때 이메일을 남긴다. 방문자 토큰은 iframe 의 localStorage 에 둔다
- 위젯이 열려 있으면 4초마다 새 메시지를 읽는다(실시간 채널 대신 폴링)
- 운영자 외부 알림은 없다(MVP 결정). 관리 페이지 목록과 탭 제목의 안 읽은 수, 또는 MCP `list_conversations` 로 확인한다
- 운영자 답장 때 방문자가 60초 넘게 위젯을 안 보고 있으면 Resend 로 메일을 보낸다. 메일의 링크(`/c/<token>`)로 같은 대화를 이어 간다
- Vercel Cron 이 하루 한 번 `/api/cron/keepalive` 를 불러 Supabase 무료 프로젝트 일시정지를 막는다

## MCP 도구

`list_conversations`, `get_conversation`, `reply`(고객에게 발송되므로 사람 확인 뒤), `close_conversation`, `search_contacts`

Claude Code 연결 예:

```bash
claude mcp add --transport http quiry https://quiry.vercel.app/api/mcp --header "Authorization: Bearer $MCP_TOKEN"
```

## 개발

```bash
pnpm i
vercel env pull .env.local   # 또는 .env.example 을 채운다
pnpm dev                     # http://localhost:3030
```

## 채널톡 이관

```bash
node --env-file=.env.local scripts/import-channeltalk.mjs <chats.json> <contacts.json>
```

2026-11-26 수집본(워크스페이스 `프로젝트/quiry/이관/`)을 2026-11-28 에 넣었다. 대화 25건, 메시지 27건.
(source, source_id) upsert 라 다시 돌려도 중복이 생기지 않는다. 전문이 있던 3건은 원문을 system 메시지 하나로, 나머지 22건은 마지막 메시지 하나만 들어 있다.
