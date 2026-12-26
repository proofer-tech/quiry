# 사이트에 설문 띄우기

설문은 단독 주소와 QR로 바로 쓸 수 있어요. 사이트 안에서 모달이나 레이어로 띄우려면 quiry 설치 코드의 `data-modules`에 `form`을 더해요.

## 설치 코드와 모듈

quiry 설치 코드는 코어 하나예요. 코어만 넣어도 고객 식별과 링크로 들어온 기록이 남고, 문의 위젯이나 설문은 `data-modules`에 적은 모듈만 코어가 알아서 불러와요.

| 기능 | 넣는 코드 | 부르는 이름 |
|---|---|---|
| 고객 식별, 링크 기록 | 코어(설치 코드) | `Quiry.identify` |
| 문의 위젯 | `data-modules="chat"` | `Quiry.open` 등 |
| 설문 | `data-modules="form"` | `Quiry.form` |

설치 코드가 아직 없다면 [위젯 설치하기](/docs/install)를 먼저 해 주세요.

## 설문 모듈 넣기

1. 사이트의 quiry 설치 코드를 찾아요.
2. `data-modules`에 `form`을 더해요. 문의 위젯도 쓰면 `chat,form`이에요.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat,form" data-widget="my-site" data-ref="docs-form-install" async></script>
```

스크립트 태그를 따로 넣고 싶다면 `https://quiry.me/m/form.js`를 직접 넣어도 돼요. 이미 `m/form.js`를 넣어 둔 사이트는 그대로 동작해요.

넣은 뒤 사이트를 한 번 열고, form.quiry.me **사이트에 설치**에서 **다시 확인**을 눌러요. 설문 모듈 옆에 확인한 시각이 보이면 끝이에요.

## 설문 열기

### 버튼에 달기

코드를 쓰지 않아도 돼요. 누르면 설문을 열 요소에 `data-quiry-form`과 설문 id를 달아요. 설문 id는 설문의 **공유** 창에 있어요.

```
<button data-quiry-form="7Kp2xQ">상담 신청</button>
```

### 스크립트로 열기

```
Quiry.form.open("7Kp2xQ", {
  mode: "modal",
  values: { email: user.email, plan: "partner" },
  onSubmit: (r) => console.log(r.conversationId)
});
```

| 옵션 | 값 | 설명 |
|---|---|---|
| `mode` | `modal` `layer` `page` `embed` | 가운데 모달(휴대폰은 전체 화면), 사이트를 덮는 레이어, 단독 주소로 이동, 페이지 안에 끼우는 임베드. 기본은 `modal` |
| `target` | 선택자 또는 요소 | `embed`일 때 설문을 그릴 자리예요 |
| `values` | 키와 값 | 질문의 키에 맞춰 미리 채워요. 숨긴 질문은 이 값 그대로 제출돼요 |
| `onSubmit` | 함수 | 제출이 끝나면 불려요. 응답 id와 대화 id를 받아요 |

닫을 때는 `Quiry.form.close()`를 불러요.

### 페이지 안에 끼우기

페이지 안 정한 자리에 설문을 넣으려면 `embed`로 열어요. Business+와 Partner 요금제에서만 그려져요. form 개별팩으로는 열리지 않아요.

```
<div id="survey"></div>
Quiry.form.open("7Kp2xQ", { mode: "embed", target: "#survey", values: { email: user.email } });
```

설문 높이는 내용에 맞춰 늘어나요. 코드 없이 `<div data-quiry-form="7Kp2xQ" data-mode="embed">`만 둬도 그 자리에 그려져요. 한 페이지에 모달 버튼과 임베드를 같이 써도 돼요. Free와 개별팩만 쓰는 워크스페이스에서는 아무것도 그려지지 않고 콘솔에 안내만 나와요.

## 고객이 답장을 받는 곳

설문으로 문의한 고객이 답장 메일의 버튼을 누르면, 시작 페이지가 있고 그 사이트에 설치 코드가 확인된 경우 그 페이지의 위젯 창에서 대화가 열려요. 그 밖의 경우에는 quiry 고객용 대화 화면에서 열려요. 설치 코드를 확인해 두면 고객이 사이트로 돌아와요.

## AI에게 부탁하기

Cursor, Claude Code, Lovable 같은 도구로 사이트를 만든다면 이 장의 주소를 함께 알려 주세요.

```
quiry.me/docs/form-install 을 읽고 quiry 설치 코드의 `data-modules`에 `form`을 더해 줘.
'상담 신청' 버튼을 누르면 설문 7Kp2xQ 를 모달로 열고, 로그인한 회원이면 이메일을 미리 채워 줘.
```

## 잘 안 될 때

- **설문이 열리지 않아요**: 브라우저 개발자 도구 콘솔에 quiry 안내가 있는지 봐요. `data-modules`에 `form` 없이 `Quiry.form`을 부르면 모듈을 더하라는 안내가, 코어 없이 모듈 파일만 넣으면 설치 코드가 먼저 필요하다는 안내가 나와요.
- **잠긴 설문이에요**: Free는 설문 1개까지예요. 잠긴 설문을 열면 방문자에게 지금은 받지 않는다는 안내가 보여요.
- **지금은 받지 않는 설문이라고 나와요**: 설문의 **공유** 창에서 제출할 수 있는 사람이 **비공개**인지 봐요. 보관한 설문도 응답을 받지 않아요.

> MCP로 설문을 만들고 응답을 읽을 수도 있어요. 쓸 수 있는 도구는 [API 토큰과 MCP](/docs/tokens)에 있어요.

다음은 [응답과 받은 문의](/docs/form-responses)예요.
