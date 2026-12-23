# Next.js 앱에 고객 문의 채팅 붙이기

Next.js 앱에는 가입하지 않고도 고객 문의 채팅을 붙일 수 있어요. 에이전트가 임시 워크스페이스를 만들고 `app/layout.tsx`의 `</body>` 앞에 설치 코드를 한 번 넣어 주면, 나중에 연결 링크로 내 계정에 연결해요. 방문자가 남긴 문의는 연결한 뒤 콘솔 **받은 문의**에 들어오고, 방문자가 창을 닫아도 답변이 오면 이메일로 알려 줘요.

## 계정 없이 붙이기

Cursor, Claude Code, Codex 같은 에이전트에 이 프롬프트를 붙여 넣어요. quiry 스킬 설치는 [Cursor, Claude Code, Codex로 고객 문의 채팅 붙이기](/docs/cursor)에 있어요.

```
이 Next.js 앱에 quiry 고객 문의 채팅을 붙여 줘.
1. quiry 스킬이 있으면 그대로 따르고, 없으면 https://quiry.me/llms.txt 를 읽어 줘.
2. quiry 계정이 아직 없으니 POST https://quiry.me/api/v1/claimable 로 임시 워크스페이스를 만들어 줘. 본문은 JSON이고 origin(이 앱의 주소), modules(["chat"]), ref("docs-add-chat-nextjs")를 보내.
3. 응답에 있는 설치 코드를 app/layout.tsx 의 </body> 앞에 한 번만 넣어 줘. 페이지나 컴포넌트마다 넣으면 안 돼.
4. 응답의 tell_user 와 claim_url_handling 을 그대로 따라 줘. 연결 링크는 나한테만 말하고, 파일, 커밋, 이슈, 로그에는 적지 마.
```

에이전트가 끝나면 연결 링크를 알려 줘요. 이제 내가 할 일이 남아 있어요.

1. 연결 링크를 열어요.
2. 앱을 localhost나 미리보기 주소에서 열어요. 위젯 위 띠에 **연결 코드** 6자리가 보여요. 코드는 이 띠에만 있어요.
3. 링크 페이지에 연결 코드를 넣고, 로그인해서 **계정에 연결**을 마쳐요.
4. 오른쪽 아래 문의 버튼을 눌러 시험 문의를 보내요. 연결한 뒤 콘솔 **받은 문의**에 들어오면 끝이에요.

연결하기 전에는 새 문의 50건까지만 받아 두고 발송은 꺼져 있어요. 7일 안에 연결하지 않으면 위젯이 꺼지고 받은 문의는 지워져요. 임시 워크스페이스에는 앱 주소와 미리보기 주소가 이미 허용되어 있어서 **허용 도메인**을 넣지 않아도 돼요.

## 이미 계정이 있다면

1. quiry 콘솔 **설정**에서 **사이트 추가**를 눌러 사이트를 만들고, **허용 도메인**에 앱 주소를 넣어요. 자세한 순서는 [위젯 설치하기](/docs/install)에 있어요.
2. **설치** 탭에서 **코드 복사**를 눌러요.
3. 앱의 루트 레이아웃 `app/layout.tsx`에서 `</body>` 바로 앞에 붙여 넣어요.
4. 앱을 열어 오른쪽 아래 문의 버튼을 누르고 시험 문의를 보내요. 콘솔 **받은 문의**에 들어오면 끝이에요.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat" data-widget="my-site" data-ref="docs-add-chat-nextjs" async></script>
```

`data-workspace`와 `data-widget` 값은 **설치 코드**에 있는 값을 그대로 써요. 위의 `my-team`, `my-site`는 예시예요. 에이전트에게 맡기려면 `https://quiry.me/docs/install.md`를 읽고 `app/layout.tsx`에 한 번만 넣어 달라고 하면 돼요.

## 한 번만 넣는 이유

Next.js처럼 페이지를 옮겨 다니는 앱에서 설치 코드를 라우트마다 넣으면 위젯이 겹쳐 뜰 수 있어요. 루트 레이아웃에 한 번만 넣어 주세요. 회원 정보가 바뀌었을 때만 `Quiry.identify`를 다시 불러요. 로그인한 회원을 연결하는 방법은 [고객 문의 채팅에서 로그인한 회원 알아보기](/docs/identify-users)에 있어요.

## 설문도 띄우기

설문을 사이트 안에 띄우려면 설치 코드의 `data-modules`를 `chat,form`으로 바꿔요. 방법은 [사이트에 설문 띄우기](/docs/form-install)에 있어요. 프롬프트에는 `quiry.me/docs/form-install 을 읽고 설문 모듈도 켜 줘`를 더하면 돼요.

대기자 명단 폼은 [Next.js 앱에 대기자 명단 폼 붙이기](/docs/nextjs-form)에, 뉴스레터 구독 폼을 받으려면 [뉴스레터 구독 받기](/docs/newsletter-signup)를 봐요.

다음은 [고객 문의 채팅에서 로그인한 회원 알아보기](/docs/identify-users)예요.
