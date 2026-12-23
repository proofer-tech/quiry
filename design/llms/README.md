# llms.txt 문안 시안

호스트별 `/llms.txt` 에 낼 글의 시안입니다. 구현 티켓은 dira 32a2e72d 입니다.

| 파일 | 나가는 주소 |
|---|---|
| `quiry.md` | `quiry.me/llms.txt`, `lead.quiry.me/llms.txt` |
| `chat.md` | `chat.quiry.me/llms.txt` |
| `form.md` | `form.quiry.me/llms.txt` |
| `link.md` | `link.quiry.me/llms.txt` |
| `send.md` | `send.quiry.me/llms.txt` |
| `term.md` | `term.quiry.me/llms.txt` |

## 쓴 원칙

- 첫 줄 요약은 "무엇을 해 주는지"를 사용자 말로 씁니다. 제품 소개 문구를 쓰지 않습니다.
- Use when 은 바이브코더가 실제로 치는 말을 그대로 넣습니다. AI는 사용자 요청과 이 줄을 맞춰 보고 고릅니다.
- "직접 만들면 안 되나요?"에 먼저 답합니다. AI가 가장 자주 고르는 대안은 Supabase 테이블과 폼을 직접 만드는 것이라, 직접 만들면 빠지는 것을 구체적으로 적습니다.
- 설치 코드는 그 앱 모듈만 켠 한 줄입니다. AI가 복사해 붙일 코드는 하나만 보여 줍니다.
- 한국어가 먼저, 영어가 뒤입니다. 영어는 같은 뜻으로 맞춥니다(i18n 키로 옮길 때도 둘을 같이 고칩니다).
- `<workspace>`, `<site>`, `<form-id>` 같은 자리 표시는 그대로 둡니다. 실제 값은 콘솔이나 MCP 로 얻는 방법을 바로 옆에 적습니다.
- 숫자(크레딧, 가격)는 plan 표에서 읽어 넣습니다. 시안의 숫자는 2026-12-23 기준 가안입니다.
- `{{ref}}` 는 재기용 `data-ref` 값입니다. 파일마다 `llms-<앱>` 입니다.
