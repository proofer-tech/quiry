# API 토큰과 MCP

콘솔 밖의 도구에서 quiry의 문의와 고객을 다루려면 토큰을 만들어요. **설정 > API 토큰**에서 해요. 이 메뉴는 API 토큰 관리 권한이 있어야 보여요.

## 토큰 만들기

1. **새 토큰**에 이름을 써요. 어디에 쓰는 토큰인지 알 수 있게 적어요.
2. 이 토큰에 줄 **권한**을 골라요. 쓰는 일에 필요한 권한만 골라 주세요.
3. **토큰 만들기**를 눌러요.

> 토큰은 만든 직후에만 보여요. 지금 복사해 두세요. 이 화면을 벗어나면 다시 볼 수 없어요.

토큰은 비밀번호처럼 다뤄요. 코드 저장소나 메신저에 붙여 넣지 마세요.

## 토큰 수정하기

**토큰 목록**에서 **수정**을 누르면 이름과 권한을 바꿀 수 있어요. 이름은 이 토큰으로 AI 답변을 보낼 때 고객에게 보이는 이름이 돼요. 이름을 바꿔도 이미 보낸 답변은 보낸 때 이름 그대로예요.

## 토큰 폐기하기

**토큰 목록**에서 **마지막 사용**을 보고 쓰지 않거나 새어 나간 토큰은 **폐기**해요. 폐기한 토큰은 바로 쓸 수 없게 돼요.

## MCP로 연결하기

quiry는 MCP 서버를 제공해요. Claude 같은 AI 도구에 연결하면 그 도구에서 문의를 읽고 답장하고 설정까지 바꿀 수 있어요. 단, 토큰에 준 권한 안에서만 해요.

**MCP 연결**의 **명령 복사**를 누르고, `<토큰>` 자리에 만든 토큰을 넣어 터미널에서 실행해요.

```
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <토큰>"
```

Claude, ChatGPT, Cursor별 연결 방법은 [Claude, ChatGPT, Cursor에서 문의 확인하고 답하기](/docs/mcp-clients)에 있어요.

## 설문 도구와 이벤트

설문은 MCP 도구와 웹훅 이벤트로도 다뤄요. 도구는 토큰의 설문 권한 안에서만 돼요.

| 영역 | 이름 |
|---|---|
| 도구 | `list_forms` `get_form` `create_form` `update_form` `set_form_status` `delete_form` `list_form_responses` `get_form_response` `export_form_responses_csv` `get_form_install_status` |
| 문의 거르기 | `list_conversations`의 `started_via`, `form_id` |
| 이벤트 | `conversation.created`(`started_via`, `form_id`, `response_id`가 붙어요) `form.created` `form.updated` `form.status_changed` `form.deleted` `form.locked` `form.unlocked` |

### `update_form`으로 위쪽 표시 바꾸기

설문 맨 위에 보이는 이름과 아이콘([위쪽 표시](/docs/forms))은 `update_form`의 세 입력으로 바꿔요. 넘긴 입력만 바뀌어요.

| 입력 | 값 |
|---|---|
| `header_source` | `workspace`는 워크스페이스 이름과 로고, `site`는 사이트 이름과 파비콘, `form`은 이 설문만 따로예요 |
| `header_name` | `form`일 때 보이는 이름이에요. 40자까지고, `null`이면 지워요 |
| `header_icon` | `{ "content_type": "image/png", "data_base64": "..." }` 모양이에요. 정사각형 PNG, JPG, SVG를 1MB까지 받고, `null`이면 지워요 |

`header_source`가 `form`인데 이름이 비어 있으면 `header_name_required: 이 설문만 따로 표시하려면 이름을 입력해 주세요.` 오류로 거절되고 위쪽 표시는 바뀌지 않아요. 같은 호출에 넣은 `title`, `questions`, `settings`는 그보다 먼저 저장되고 `submit_by`는 저장되지 않아요. 이미 저장된 이름이 있으면 `header_source`만 넘겨도 돼요. 같은 세 값은 `get_form`과 `list_forms` 결과에도 들어 있고, 바꾸면 `form.updated` 이벤트가 나가요.


## 메시지 보내기 API

토큰으로 고객에게 답장을 보낼 수 있어요. 알림 웹훅을 받은 AI 서버가 이 API로 답하는 식으로 써요. 토큰에 **문의에 답장하기** 권한이 있어야 하고, 토큰을 만든 멤버의 사이트 범위 안의 문의에만 보낼 수 있어요.

`POST https://quiry.me/api/v1/conversations/{문의 id}/messages`

헤더에 `Authorization: Bearer <토큰>`을 넣고, 본문은 JSON으로 보내요.

| 항목 | 설명 |
| --- | --- |
| `body` | 답장 내용. 8,000자까지예요. 첨부만 보낼 때는 비워도 돼요 |
| `ai` | 꼭 넣어야 해요. AI가 쓴 글이면 `true`, 사람이 쓴 글을 대신 보내면 `false`예요 |
| `attachments` | 선택. `[{ "path": "...", "name": "..." }]` 모양이고 5개까지예요 |

```
curl -X POST https://quiry.me/api/v1/conversations/<문의 id>/messages \
  -H "Authorization: Bearer <토큰>" -H "Content-Type: application/json" \
  -d '{ "body": "담당자가 일정을 확인한 뒤 알려 드릴게요.", "ai": true }'
```

보내면 `201`과 만들어진 메시지가 돌아와요. 오류는 `{ "error": "...", "message": "..." }` 모양이고 상태 코드는 이래요.

| 코드 | 뜻 |
| --- | --- |
| `400` | `ai`가 없거나 boolean이 아니에요. 내용이 비었거나 글자 수와 첨부 개수가 넘었어요 |
| `401` | 토큰이 없거나 맞지 않아요 |
| `403` | 토큰에 답장 권한이 없거나 이 사이트에 보낼 수 없어요 |
| `404` | 문의를 찾을 수 없어요 |

**`ai`가 `true`인 답장**은 고객에게 이름 옆에 **AI 답변** 표시가 붙어요. 이름은 응대 표시 설정을 따르되 사람 이름 자리에 토큰 이름이 들어가요. 회사와 이름 방식이면 `프루퍼 (상담 봇)`, 회사 방식이나 이름 방식이면 `프루퍼`로 보이고, 사진은 로고예요. 콘솔에서 보낸 답장은 언제나 `ai`가 `false`예요.

API와 MCP로 보낸 답장은 콘솔의 대화에 `API 토큰 '이름'으로 보냄`이 함께 남아요. 이름을 바꿔도 이미 보낸 답장은 보낸 때 이름 그대로예요.

## 약관 시행 판 조회 API

인증 없이 약관 항목의 지금 시행 판과 이전 판 목록을 받을 수 있어요. 고객사 사이트에서 시행일을 표시할 때 써요. 발행한 판만 나오고 본문과 배포 메모는 내려가지 않아요.

`GET https://quiry.me/api/v1/terms/{항목 id}`

```
curl https://quiry.me/api/v1/terms/<항목 id>
```

`current`(지금 시행 판), `upcoming`(시행 예정 판), `previous`(이전 판, 최신 순)가 돌아오고, 각 판은 `text_id`, `version`, `effective_on`(시행일), `posted_on`(게시일)이에요. 발행한 판이 없으면 `404`, 항목 id 모양이 틀리면 `400`이에요.

## 연결된 앱

토큰 대신 로그인으로 연결한 앱은 **연결된 앱**에 보여요. 앱이 연결을 요청하면 quiry가 연결에 쓸 API 토큰을 고르는 화면을 띄우고, 허용한 앱만 여기에 남아요. 목록에서 어느 토큰으로 연결했는지 볼 수 있어요.

**Claude 연결은 API 토큰을 골라서 하고, 토큰 권한을 바꾸면 연결에도 반영돼요.** 고를 수 있는 토큰은 내가 만든 토큰뿐이에요. 토큰이 없으면 그 화면에서 바로 만들러 갈 수 있어요. 토큰의 **수정**으로 권한을 바꾸면 그 토큰으로 연결한 Claude에도 바로 적용되고, 토큰을 폐기하면 연결도 쓸 수 없게 돼요.

**OAuth 클라이언트**는 로그인으로 연결하는 앱을 직접 등록할 때 써요. 만들면 **클라이언트 ID**가 나오고, 필요하면 **클라이언트 시크릿**도 함께 발급해요.

다음은 [Claude, ChatGPT, Cursor에서 문의 확인하고 답하기](/docs/mcp-clients)예요.
