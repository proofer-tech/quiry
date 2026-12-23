# Lovable 앱에 대기자 명단 폼 붙이기

Lovable 앱에 대기자 명단이나 신청서를 받으려면 quiry form 모듈 한 줄과 버튼 하나면 돼요. 계정 없이 AI에게 먼저 붙이게 하고, 마음에 들면 그때 계정에 연결해요. 들어온 응답은 form.quiry.me **응답** 탭에 표로 모여요.

## 가입 없이 붙이기

아래 프롬프트를 Lovable에 붙여 넣어요. AI가 임시 워크스페이스를 받아 form 모듈을 앱에 넣어요.

```
claimable 로 임시 워크스페이스를 받아서 이 앱에 quiry 대기자 명단 폼(form 모듈)을 붙여 줘.
1. POST https://quiry.me/api/v1/claimable 에 {"origin": "<앱 주소>", "modules": ["form"], "ref": "docs-lovable-form"} 를 보내.
2. 응답의 install_code 를 모든 페이지가 함께 쓰는 파일(레이아웃이나 `index.html`)의 `</body>` 앞에 한 번만 넣어 줘. 라우트가 바뀔 때마다 다시 넣으면 안 돼.
3. 응답의 tell_user 와 claim_url_handling 을 그대로 따라 줘. claim_url 은 나에게만 알려 주고 파일이나 커밋에 쓰지 마.
4. 어느 파일을 고쳤는지 알려 줘.
```

설치 코드는 이런 모양이에요. `data-workspace`와 `data-widget` 값은 응답에 들어 있어요.

```
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-modules="form" data-widget="<site>" data-ref="docs-lovable-form" async></script>
```

임시 워크스페이스는 7일 동안 남고, 사이트 1개와 설문 응답 100건까지 받아요. 연결 전에는 메일과 문자를 보내지 않아요. 미리보기 주소(`*.lovable.app`)를 열면 위젯 위에 6자리 **연결 코드**가 있는 띠가 떠요. AI가 알려 준 링크를 열고 이 코드를 넣으면 **계정에 연결**돼요. 설문을 만들고 응답을 보는 화면은 계정에 연결한 뒤에 열려요.

## 계정이 있다면

계정이 있으면 임시 워크스페이스를 건너뛰어도 돼요.

1. quiry 콘솔 **설정**에서 **사이트 추가**를 눌러 사이트를 만들고 **허용 도메인**에 앱 주소를 넣어요. 순서는 [위젯 설치하기](/docs/install)에 있어요.
2. **설치** 탭에서 **코드 복사**를 눌러요. 설문만 받으려면 `data-modules`를 `form`으로 해요.
3. 복사한 코드를 모든 페이지가 함께 쓰는 파일(레이아웃이나 `index.html`)의 `</body>` 앞에 넣어요.

## 버튼에 설문 달기

설문은 form.quiry.me에서 만들어요. 질문 만드는 법은 [설문 만들기](/docs/forms)에 있어요. 만든 설문의 **공유** 창에서 설문 id를 복사해요. 아래 `7Kp2xQ`는 예시예요.

```
<button data-quiry-form="7Kp2xQ">대기자 명단 등록</button>
```

Lovable에 이렇게 말하면 돼요: `대기자 명단 등록 버튼을 누르면 quiry 설문 7Kp2xQ 가 열리게 data-quiry-form 속성을 달아 줘`. 스크립트로 열거나 페이지 안에 끼우는 방법은 [사이트에 설문 띄우기](/docs/form-install)에 있어요.

## 들어온 응답 확인하기

1. 앱을 열고 버튼을 눌러 설문을 직접 한 번 제출해요.
2. form.quiry.me에서 설문을 열고 **응답** 탭을 눌러요.
3. 방금 낸 응답이 한 줄로 보이면 끝이에요.

응답마다 받은 문의에 대화가 하나씩 열려서 답장도 할 수 있어요. 응답을 거르고 CSV로 내려받는 방법은 [응답과 받은 문의](/docs/form-responses)에 있어요.

버튼을 눌러도 설문이 열리지 않으면 설치 코드의 `data-modules`에 `form`이 있는지 봐요. 나머지는 [문제가 생겼을 때](/docs/troubleshooting)에 있어요.

다음은 [v0 앱에 대기자 명단 폼 붙이기](/docs/v0-form)예요.
