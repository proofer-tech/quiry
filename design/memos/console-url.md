# 서비스별 콘솔 주소 표 (family 페이지 메모 문안)

캔버스 family 페이지에 붙여 넣을 메모입니다. 캔버스가 정본이고 design/snapshot 은 고치지 않습니다.
규칙 정본은 next.config.ts 의 rewrites 와 redirects, src/proxy.ts matcher 입니다.

## 메모 제목

서비스별 콘솔 주소: 모두 `<sub>.quiry.me/console/<ws>/...` 아래로 묶습니다

## 표 (콘솔 화면)

| 서비스 | 현재 경로 | 새 경로 (/console 아래) | 301 대상 (현재 -> 새) |
|---|---|---|---|
| chat | quiry.me/console/<ws>/... | 변경 없음 (이미 /console 아래) | 없음 |
| form | form.quiry.me/<ws> | form.quiry.me/console/<ws> | /<ws> -> /console/<ws> |
| form | /<ws>/<site>, /<ws>/<site>/install, /<ws>/<site>/archive | /console/<ws>/<site>, .../install, .../archive | 같은 이름으로 /console 접두 |
| form | /<ws>/f/<id>, /<ws>/f/<id>/responses, /settings | /console/<ws>/f/<id>, .../responses, .../settings | 같은 이름으로 /console 접두 |
| link | link.quiry.me/<ws>/links, /<ws>/links/<id> | link.quiry.me/console/<ws>/links, .../links/<id> | /<ws>/links[/<id>] -> /console/<ws>/links[/<id>] |
| send | send.quiry.me/<ws>, /<ws>/templates, /<ws>/sms | send.quiry.me/console/<ws>, .../templates, .../sms | 같은 이름으로 /console 접두 |
| send | /<ws>/s/<id>[/archive] | /console/<ws>/s/<id>[/archive] | 같은 이름으로 /console 접두 |
| lead | lead.quiry.me/<ws>, /<ws>/contacts/<id>, /<ws>/fields, /<ws>/import | lead.quiry.me/console/<ws>, .../contacts/<id>, .../fields, .../import | 같은 이름으로 /console 접두 |
| term | term.quiry.me/<ws> | term.quiry.me/console/<ws> | /<ws> -> /console/<ws> |
| term | /<ws>/i/<id> | /console/<ws>/i/<id> | /<ws>/i/<id> -> /console/<ws>/i/<id> |

## 표기 규칙

- lead 의 콘솔 입구는 quiry.me/console 이 아니라 `lead.quiry.me/console` 입니다.
- 각 랜딩의 로그인 링크는 `/login?next=/console` 입니다.

## /console 밖에 두는 공개 화면

랜딩(`/`, `/en`), `/docs`, `/privacy`, `/terms`, `/f/<id>`(공개 폼), 짧은 링크 `/<code>`,
수신거부 `/u/<token>`, 공개 약관 `/<ws>/terms` 와 `/<ws>/<항목>[/<버전>]`.
`/w.js`, `/m/form.js`, `/w`, `/api/v1`, `/api/mcp` 도 옮기지 않습니다.
