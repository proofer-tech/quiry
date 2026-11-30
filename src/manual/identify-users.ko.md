# 고객 문의 채팅에서 로그인한 회원 알아보기

회원제 앱이라면 로그인한 회원을 quiry 고객과 이어 둘 수 있어요. 고객이 이메일을 다시 넣지 않아도 되고, 콘솔 고객 상세에 **회원**으로 표시돼요. 서버에서 회원 id에 서명을 만들어 브라우저의 `Quiry.identify`에 함께 넘기면 돼요.

## 준비

1. 사이트의 **설치** 탭 **로그인 사이트 연결**에서 **서명 비밀값**을 복사해요.
2. 앱 서버의 환경 변수에 넣어요. 이름은 `QUIRY_IDENTITY_SECRET`처럼 마음대로 정해도 돼요.
3. 위젯이 먼저 붙어 있어야 해요. 아직이라면 [위젯 설치하기](/docs/install)부터 해요.

## 서버에서 서명 만들기

서명은 회원 id를 서명 비밀값으로 HMAC SHA-256 한 값이에요. 서버에서만 만들어요.

```
import { createHmac } from "node:crypto";
const hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");
// 브라우저: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })
```

## 코딩 AI에게 맡길 프롬프트

```
이 앱의 로그인한 회원을 quiry 고객 문의 채팅과 연결해 줘. https://quiry.me/docs/install.md 의 "로그인 사이트 연결"을 따라 줘.
1. 서버에서 회원 id를 서명 비밀값(환경 변수 QUIRY_IDENTITY_SECRET)으로 HMAC SHA-256 하여 hash를 만들어 줘.
2. 로그인이 끝난 뒤 브라우저에서 Quiry.identify({ id, email, name, hash })를 불러 줘.
3. 서명 비밀값은 브라우저 코드, 저장소, 클라이언트 번들에 넣지 마.
```

## 지켜야 할 것

- `hash`는 필수예요. 없거나 틀리면 회원 연결이 무시되고 익명 고객으로 남아요.
- 서명은 회원 id에 대해서만 만들어요. 이름과 이메일은 서명으로 보호되지 않아요.
- 로그아웃을 알리는 호출은 없어요. 로그아웃하면 페이지를 새로 불러 위젯이 회원 정보 없이 다시 시작하게 해 주세요.
- 비밀값이 새어 나갔다면 **비밀값 재발급**을 누르고 서버의 값도 바꿔요. 재발급하면 기존 서명은 바로 무효가 돼요.

## 확인하기

로그인한 상태에서 시험 문의를 보내고, 콘솔 **고객**에서 그 고객이 **회원**으로 보이는지 확인해요. 익명으로 보이면 `hash`가 서버에서 제대로 만들어졌는지 먼저 봐요.

Lovable처럼 Supabase Auth를 쓰는 앱은 [Lovable 앱에 고객 문의 채팅 붙이기](/docs/lovable)를 같이 봐 주세요.

다음은 [고객이 떠난 뒤 이메일로 답장하기](/docs/email-reply)예요.
