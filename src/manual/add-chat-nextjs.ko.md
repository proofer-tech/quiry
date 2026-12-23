# Next.js 앱에 고객 문의 채팅 붙이기

Next.js 앱에 고객 문의 채팅을 붙이려면 `app/layout.tsx`의 `</body>` 앞에 quiry 설치 코드를 한 번 넣으면 돼요. 방문자가 남긴 문의는 콘솔 **받은 문의**에 들어오고, 방문자가 창을 닫아도 답변이 오면 이메일로 알려 줘요.

## 순서

1. quiry 콘솔 **설정**에서 **사이트 추가**를 눌러 사이트를 만들고, **허용 도메인**에 앱 주소를 넣어요. 자세한 순서는 [위젯 설치하기](/docs/install)에 있어요.
2. **설치** 탭에서 **코드 복사**를 눌러요.
3. 앱의 루트 레이아웃 `app/layout.tsx`에서 `</body>` 바로 앞에 붙여 넣어요.
4. 앱을 열어 오른쪽 아래 문의 버튼을 누르고 시험 문의를 보내요. 콘솔 **받은 문의**에 들어오면 끝이에요.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat" data-widget="my-site" data-ref="docs-add-chat-nextjs" async></script>
```

`data-workspace`와 `data-widget` 값은 **설치 코드**에 있는 값을 그대로 써요. 위의 `my-team`, `my-site`는 예시예요.

## 코딩 에이전트에게 시키기

Cursor, Claude Code, Codex 같은 에이전트에게는 이렇게 말하면 돼요. 에이전트가 설치 문서를 읽고 맞는 위치에 넣어요.

- `https://quiry.me/docs/install.md`를 읽고 이 Next.js 앱의 `app/layout.tsx`에 quiry 위젯을 붙여 줘.
- 설치 코드는 레이아웃에 한 번만 넣어 줘. 페이지나 컴포넌트마다 넣으면 안 돼.

빌더나 에이전트별 프롬프트는 [Cursor, Claude Code, Codex로 고객 문의 채팅 붙이기](/docs/cursor)에 있어요.

## 한 번만 넣는 이유

Next.js처럼 페이지를 옮겨 다니는 앱에서 설치 코드를 라우트마다 넣으면 위젯이 겹쳐 뜰 수 있어요. 루트 레이아웃에 한 번만 넣어 주세요. 회원 정보가 바뀌었을 때만 `Quiry.identify`를 다시 불러요. 로그인한 회원을 연결하는 방법은 [고객 문의 채팅에서 로그인한 회원 알아보기](/docs/identify-users)에 있어요.

## 설문도 띄우기

설문을 사이트 안에 띄우려면 설치 코드의 `data-modules`를 `chat,form`으로 바꿔요. 방법은 [사이트에 설문 띄우기](/docs/form-install)에 있어요. 프롬프트에는 `quiry.me/docs/form-install 을 읽고 설문 모듈도 켜 줘`를 더하면 돼요.

다음은 [고객 문의 채팅에서 로그인한 회원 알아보기](/docs/identify-users)예요.
