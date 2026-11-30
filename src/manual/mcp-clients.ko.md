# Claude, ChatGPT, Cursor에서 문의 확인하고 답하기

quiry는 MCP 서버를 제공해요. AI 도구에 연결하면 그 도구 안에서 문의를 읽고 답장할 수 있어요. 지금 연결 방법을 확인한 도구는 Claude Code 하나예요. 나머지 도구는 확인하는 대로 이 장에 더해요.

## 연결 방법을 확인한 도구

| 도구 | 상태 | 방법 |
|---|---|---|
| Claude Code | 명령어로 연결 | 아래 순서 |
| Claude, ChatGPT, Cursor 앱 | 확인 전 | 직접 연결해 본 결과가 아직 없어요 |

## Claude Code에 연결하기

1. 콘솔 **설정**에서 **API 토큰**을 열고 토큰을 만들어요. 문의를 읽고 답하는 데 필요한 권한만 줘요. 만드는 순서는 [API 토큰과 MCP](/docs/tokens)에 있어요.
2. **MCP 연결**의 **명령 복사**를 눌러요.
3. `<토큰>` 자리에 만든 토큰을 넣어 터미널에서 실행해요.

```
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <토큰>"
```

연결한 뒤 Claude Code에 "quiry의 진행 중인 문의를 보여 줘"처럼 말하면 돼요. 할 수 있는 일은 토큰에 준 권한까지예요.

## 다른 도구

MCP 주소는 `https://quiry.me/api/mcp`이고 토큰은 `Authorization: Bearer` 헤더로 보내요. 토큰 대신 로그인으로 연결하는 앱은 [API 토큰과 MCP](/docs/tokens)의 **연결된 앱**에 보여요. 도구마다 연결 화면이 다르므로, 연결이 확인된 도구만 위 표에 더해 갈게요.

> 토큰은 비밀번호처럼 다뤄요. 저장소나 채팅에 붙여 넣지 마세요.

다음은 [약관과 데이터](/docs/legal)예요.
