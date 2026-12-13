# Supabase Auth 이메일 보내기 hook

로그인 링크, 가입 확인, 이메일 변경 메일을 Supabase SMTP(Resend) 대신 quiry 가 SES quiry-system tenant 로 보낸다. 보내는 사람은 `quiry <noreply@send.quiry.me>` 이다.

- 엔드포인트: `POST /api/auth/email-hook` (`src/app/api/auth/email-hook/route.ts`)
- 서명: Standard Webhooks. `webhook-id`, `webhook-timestamp`, `webhook-signature` 를 `SEND_EMAIL_HOOK_SECRET` 으로 검증하고 5분이 지난 요청은 401 이다.
- 메일 틀과 문구: `src/lib/auth-mail.ts`, i18n 키 `mail.auth.*` (한국어, 영어. 사용자 `user_metadata.locale` 을 따르고 없으면 한국어)
- 종류: magiclink, signup, recovery(로그인 링크 문구), invite, reauthentication, email_change. 그 밖은 로그만 남기고 200 이다.
- 실패: SES 오류는 502 와 `{ "error": { "http_code", "message" } }` 로 돌려준다.

## 설정 절차 (사람이 한다)

1. Supabase 대시보드 Auth > Hooks > Send Email 에서 HTTPS 를 고르고 URL 에 `https://quiry.me/api/auth/email-hook` 을 넣는다. 만든 뒤 나오는 비밀 값(`v1,whsec_...`)을 복사한다. 아직 켜지 않는다.
2. Vercel 프로젝트 환경 변수에 `SEND_EMAIL_HOOK_SECRET` 을 sensitive 로 넣는다(Production). 값은 1번의 `v1,whsec_...` 전체이다.
3. 이 변경이 배포된 뒤 Supabase 에서 hook 을 켠다.

## 확인

- 로그인 화면에서 메일을 요청해 받은 메일의 보낸 사람이 `no-reply@send.quiry.me` 인지, 링크를 눌러 콘솔이 열리는지 본다.
- Vercel 로그에서 `auth-email-hook` 을 검색한다. `rejected=signature` 가 보이면 비밀 값이 다르다. `failed` 는 SES 오류이다.

## 되돌리기

Supabase 대시보드에서 hook 을 끈다. 그러면 기존 SMTP 와 `supabase/templates` 로 돌아간다. 코드를 되돌릴 필요는 없다.
