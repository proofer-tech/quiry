<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 설치 코드 하위 호환 (2026-12-13 임한솔, 반드시 지킴)

고객 사이트에 심긴 설치 코드는 우리가 바꿀 수 없다. 그래서 로더와 모듈을 고칠 때는 이전 코어를 공식으로 없애기 전까지 이전 코어와 새 코어가 모두 동작해야 한다.

- 이전 코어: `quiry.me/w.js`, `chat.quiry.me/w.js`, `quiry.vercel.app/w.js`, `/m.js`, 코어 없이 넣은 `/m/<이름>.js`. 새 코어: `quiry.me/core.js` + `data-modules`.
- 코어, 모듈, 수집 API, 위젯 iframe, 설정 응답을 바꾸는 변경은 두 설치 방식 모두에서 시험한다. 한쪽만 되는 변경은 합치지 않는다.
- 이전 코어는 계속 열고, 페이지마다 한 번 콘솔(`console.warn`, `[quiry]`)로 새 코어로 옮기라고 안내한다. 이전 코어를 막거나 동작을 줄이는 일은 사람의 명시적인 제거 결정 없이 하지 않는다.
- 이전 코어 제거는 별도 요청으로만 한다. 레거시 표의 설치 경로 줄 트래픽이 0이 된 뒤 사람이 정한다.
