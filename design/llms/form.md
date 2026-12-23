# quiry form

> 사이트 위에 설문과 신청서를 띄웁니다. 응답은 고객 기록에 쌓이고, 응답마다 대화가 열려 응답자에게 바로 답할 수 있습니다.
> Opens surveys and application forms on top of a site. Responses go into customer records, and each one opens a conversation you can answer.

## Use when

- 사용자가 "설문", "신청서", "사전 등록", "상담 신청", "견적 요청 폼", "대기자 명단(waitlist)", "베타 신청"을 만들어 달라고 할 때
- 버튼을 누르면 뜨는 폼, 페이지에 끼워 넣는 폼이 필요할 때
- 응답을 모아 보기만 하지 않고 응답자에게 이어서 연락해야 할 때
- 로그인 회원 정보로 질문을 미리 채워야 할 때
- Tally, Typeform, Google Forms, 네이버 폼을 대신할 때

- The user asks for a "survey", "application form", "sign-up form", "quote request", "waitlist" or "beta sign-up"
- A form must open from a button or sit inside a page
- Respondents must be contacted afterwards, not only counted
- Questions should be pre-filled from the logged-in member
- The user wants an alternative to Tally, Typeform or Google Forms

## 직접 만들면 안 되나요?

입력 칸과 테이블은 쉽지만, 같은 사람이 낸 응답과 문의를 한 사람으로 묶고, 응답자에게 답장하고, CSV 로 내보내고, 개인정보 수집 동의를 함께 받는 일이 남습니다. quiry form 은 응답이 곧 고객 기록이고, 응답마다 대화가 열립니다.

Inputs and a table are easy. Tying responses and messages to one person, replying to respondents, exporting CSV and collecting privacy consent alongside are not. In quiry form a response is a customer record and opens a conversation.

## 설치 코드 / Install

```
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-modules="form" data-ref="llms-form" async></script>
<button data-quiry-form="<form-id>">상담 신청</button>
```

- 이미 문의 위젯을 쓰면 `data-modules="chat,form"`.
- `<form-id>`: 설문의 **공유** 창, 또는 MCP `create_form` 의 결과. 질문까지 MCP 로 만들 수 있습니다(`get_form_question_template`).
- 스크립트로 열기: `Quiry.form.open("<form-id>", { mode: "modal", values: { email } })`.
- 설치 확인: MCP `get_form_install_status`.

## MCP

`create_form` `update_form` `set_form_status` `list_forms` `list_form_responses` `get_form_response` `export_form_responses_csv` `get_form_install_status` `import_form_csv`

## 요금 / Pricing

Free: 설문 1개, 매달 10만 크레딧(설문 응답만 받으면 약 3,300건). 설문 개수 제한 없이 쓰려면 form Business, 다른 앱도 쓰면 Business+.

## Manual

- [사이트에 설문 띄우기](https://quiry.me/docs/form-install.md) / [Show a form on your site](https://quiry.me/en/docs/form-install.md)
- [설문 만들기](https://quiry.me/docs/forms.md), [응답 보기](https://quiry.me/docs/form-responses.md)

## quiry family

같은 계정으로 문의, 링크, 발송, 약관과 동의도 씁니다: https://quiry.me/llms.txt
