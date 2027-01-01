# 위젯 설치하기

사이트를 추가하고, 설치 코드를 복사해 웹사이트에 붙여 넣으면 끝이에요. 코드 넣는 칸이 있는 사이트라면 어디든 돼요.

## 코딩 AI에게 맡기기

Cursor, Claude Code, Lovable 같은 코딩 AI에게 `quiry.me/docs`를 읽고 위젯을 붙여 달라고 해도 돼요. 이 문서의 원문은 `quiry.me/docs/install.md`이고, 전체 목록은 [quiry.me/llms.txt](/llms.txt)에 있어요.

1. 모든 페이지에 한 번만 들어가는 자리에 설치 코드를 넣어요. Next.js라면 `app/layout.tsx`의 `</body>` 앞이에요. 코드에는 설정 > 위젯에서 정한 **워크스페이스**와 **키**가 들어가요.
2. `data-workspace`는 꼭 필요하고, 문의 위젯을 쓰려면 `data-modules="chat"`과 `data-widget`도 있어야 해요. 선택 속성은 `data-launcher="false"`(위젯 숨김, `Quiry.open()`으로만 열기), `data-position`(`left` 또는 `right`), `data-color`(위젯 색)예요.
3. 주소의 쿼리(`?` 뒤)에 개인정보나 토큰이 있다면 `core.js` 태그에 `data-page-query="false"`를 넣어요. quiry로 보내는 페이지 주소에서 쿼리와 해시(`#` 뒤)가 빠져요. 대신 방문 기록에 UTM 값과 검색어가 남지 않고, 답변 알림 링크도 쿼리 없는 주소로 열려요. 사이트의 referrer 정책이 `unsafe-url`이나 `no-referrer-when-downgrade`라면 같은 태그에 `referrerpolicy="strict-origin"`도 넣어요.
4. `Quiry.open()`, `Quiry.close()`, `Quiry.identify()`는 스크립트가 로딩되기 전에 불러도 돼요. 아래 두 줄을 설치 코드 앞에 두면 호출이 쌓였다가 로딩된 뒤 실행돼요.

```
<script>window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError","onUnread"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});</script>
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat" data-widget="my-site" data-ref="docs-install" async></script>
```

> 허용 도메인에 사이트 주소가 없으면 위젯이 뜨지 않아요. 새 사이트를 붙일 때 먼저 확인해 주세요.

`https://quiry.me/w.js`로 이미 심은 코드는 그대로 동작해요. 새로 붙일 때만 위 형식을 써요.

## 문의창을 열면서 첫 글 채우기

`Quiry.open({ message: "주문 번호 1234 배송 문의예요" })`처럼 `message`를 넣으면 문의창이 열리면서 입력칸에 그 글이 채워져 있어요. 자동으로 보내지지 않아요. 고객이 고치거나 지우고 직접 보내요. `message`는 선택이라서 쓰지 않으면 지금과 똑같이 열려요.

```html
<button onclick="Quiry.open({ message: '주문 번호 1234 배송 문의예요' })">배송 문의</button>
```

- 글자로만 쓰여요. HTML은 해석하지 않고 500자까지만 들어가요. 문자열이 아니거나 공백뿐이면 무시해요.
- 대화 화면에서 입력칸에 쓰던 글이 있으면 덮어쓰지 않아요. 비어 있을 때만 채워요. 대화 화면이 아니면 새 문의 입력칸에 채워요.
- `spot`과 같이 쓸 수 있어요. 알림 링크로 열린 대화에서는 `message`를 무시해요.

## 코어와 모듈

설치 코드는 코어 `core.js` 한 줄이에요. 코어만 넣어도 고객 식별과 링크로 들어온 기록이 남아요. 문의 위젯과 설문은 `data-modules`에 적은 모듈만 코어가 불러와요. 설문을 더하려면 속성만 `data-modules="chat,form"`으로 바꾸면 돼요. 방법은 [사이트에 설문 띄우기](/docs/form-install)에 있어요.

스크립트 태그를 따로 넣고 싶다면 `https://quiry.me/m/chat.js`를 직접 넣어도 돼요.

## 사이트 추가하기

1. **설정**을 열고 왼쪽 **사이트** 묶음에서 **사이트 추가**를 눌러요.
2. **이름**을 넣어요. 위젯과 알림 메일에 보이는 이름이에요.
3. **키**를 넣어요. 영문 소문자, 숫자, 하이픈으로 2자에서 40자까지 쓸 수 있고, 설치 코드와 콘솔 주소에 들어가요.
4. **허용 도메인**에 위젯을 붙일 사이트 주소를 넣어요.

사이트 추가가 보이지 않으면 사이트 관리 권한이 없는 거예요. 관리자에게 권한 그룹을 요청해 주세요.

## 설치 코드 붙여 넣기

1. 추가한 사이트를 누르고 **설치** 탭을 열어요.
2. **설치 코드**의 **코드 복사**를 눌러요.
3. 웹사이트의 모든 페이지에 들어가는 자리(`</body>` 바로 앞)에 붙여 넣어요.

붙여 넣고 사이트를 새로 고치면 오른쪽 아래에 문의 버튼(위젯)이 보여요. 버튼을 눌러 시험 문의를 보내고, 콘솔 **받은 문의**에 들어오는지 확인해요.

## 허용 도메인

위젯은 **허용 도메인**에 적은 주소에서만 떠요. 비워 두면 어디서든 떠요. 한 줄에 하나씩 `https://`부터 적어요.

```
https://example.com
https://*.example.com
```

`*`를 쓰면 하위 도메인을 한 번에 허용해요. 주소가 바뀌거나 늘면 여기에 더해 주세요. `localhost`와 `127.0.0.1`은 넣지 않아도 항상 열려요.

## 문의 페이지

위젯을 붙일 수 없는 곳(메신저, 명함, 인쇄물)에서도 문의를 받으려면 **문의 페이지**를 켜요.

1. **설치** 탭의 **문의 페이지**에서 **주소**를 정해요. 영문 소문자, 숫자, 하이픈으로 3자에서 40자까지예요.
2. 저장하면 `quiry.me/c/주소`로 문의 화면이 열려요. **QR 코드**로 저장해 인쇄물에 넣을 수 있어요.
3. **quiry 앱 문의함에 표시**를 켜 두면 고객이 quiry 앱에서 우리 서비스를 찾아 문의할 수 있어요.

## 로그인 사이트 연결

회원제 사이트라면 로그인한 회원을 quiry 고객과 이어 둘 수 있어요. 고객이 이메일을 다시 넣지 않아도 되고, 고객 상세에 **회원**으로 표시돼요. 개발자가 한 번 작업해야 해요.

1. **설치** 탭 **로그인 사이트 연결**에서 **서명 비밀값**을 복사해 사이트 서버의 환경 변수에 넣어요.
2. 서버에서 회원 id로 서명을 만들어요.
3. 브라우저에서 그 서명과 함께 `Quiry.identify`를 불러요.

```
import { createHmac } from "node:crypto";
const hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");
// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })
```

> 서명 비밀값은 브라우저 코드에 넣지 마세요. 새어 나갔다면 **비밀값 재발급**을 누르고 서버의 값도 바꿔요. 재발급하면 기존 서명은 바로 무효가 돼요.

회원 연결에서 코딩 AI가 알아 둘 점이에요.

- `hash`는 필수예요. 없거나 틀리면 회원 연결이 무시되고 익명 고객으로 남아요. 서명은 회원 id에 대해서만 만들어서, 이름과 이메일은 서명으로 보호되지 않아요.
- 서명은 서버에서만 만들어요. 서명 비밀값은 서버 환경 변수(이름은 `QUIRY_IDENTITY_SECRET` 처럼 마음대로 정해도 돼요)에만 두고, 브라우저 코드, 저장소, 클라이언트 번들에 넣지 않아요.
- `Quiry.identify`는 로그인이 끝난 뒤에 불러요. 서버가 내려 준 `hash`를 그대로 넘겨요.
- 로그아웃을 알리는 호출은 없어요. 로그아웃하면 페이지를 새로 불러 위젯이 회원 정보 없이 다시 시작하게 해 주세요.
- 페이지를 옮기는 SPA(Next.js, React Router 등)에서는 설치 코드를 레이아웃에 한 번만 넣어요. 라우트가 바뀔 때마다 다시 넣으면 안 돼요. 회원 정보가 바뀌었을 때만 `Quiry.identify`를 다시 불러요.

다음은 [채널톡에서 옮겨 오기](/docs/from-channeltalk)예요.
