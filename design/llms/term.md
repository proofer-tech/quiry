# quiry term

> 약관과 동의 문구를 버전으로 관리하고, 사이트에서 받은 동의를 고객마다 기록합니다. 누가 언제 어느 버전에 동의했는지 증빙이 남습니다.
> Manages terms and consent text as versions and records each customer's consent from your site, with who agreed to which version and when.

## Use when

- 사용자가 "개인정보 수집 동의", "마케팅 수신 동의", "광고성 정보 수신 동의", "이용약관 페이지", "개인정보처리방침 페이지"를 만들어 달라고 할 때
- 가입이나 신청 폼에 동의 체크박스를 넣고 기록을 남겨야 할 때
- 누가 언제 어느 문구에 동의했는지 증빙이 필요할 때
- 광고 메일이나 문자를 보내기 전에 수신 동의를 확인해야 할 때, 2년마다 재확인 안내를 보내야 할 때

- The user asks for "privacy consent", "marketing opt-in", a "terms of service page" or a "privacy policy page"
- A sign-up or application form needs consent checkboxes with a record kept
- Proof of who agreed to which text and when is required
- Opt-in must be checked before marketing email or SMS, with periodic re-confirmation

## 직접 만들면 안 되나요?

체크박스 하나는 쉽지만, 문구가 바뀔 때마다 버전을 남기고, 동의마다 그때의 문구와 시각을 고객에 붙이고, 철회와 재확인을 처리하는 일이 남습니다. quiry term 은 템플릿 초안에서 시작해 확정한 버전마다 공개 주소가 생기고, 동의 기록이 고객 기록과 발송 대상 조건에 바로 쓰입니다.

A checkbox is easy. Versioning the text, attaching the exact version and time to each consent, and handling withdrawal and re-confirmation are not.

## 설치 코드 / Install

```
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-modules="term" data-ref="llms-term" async></script>
<div data-quiry-consent="<item>,<item>"></div>
<a data-quiry-term="<term>">이용약관</a>
```

- 동의 칸: `data-quiry-consent` 에 항목 키를 쉼표로. 스크립트로는 `Quiry.term.consent("<item>", true)`.
- 약관 열기: `data-quiry-term`, 또는 `Quiry.term.open("<term>", { mode: "modal" })`(`layer`, `page`, `embed`).
- 항목 키: MCP `list_consent_items`. 없으면 `create_consent_draft` 로 만들고 `publish_consent_text` 로 확정합니다.

## MCP

`list_consent_items` `get_consent_item` `create_consent_draft` `update_consent_draft` `publish_consent_text` `record_consent` `get_consent_status` `get_term_notice` `update_term_notice`

## 요금 / Pricing

Free: 매달 10만 크레딧(동의 기록만 남기면 10만 건). quiry 표시 끄기와 처리 결과 통지, 2년 재확인 자동 발송은 term Business, 다른 앱도 쓰면 Business+.

## Manual

- [약관과 개인정보](https://quiry.me/docs/legal.md), [MCP 로 약관 쓰고 배포하기](https://quiry.me/docs/mcp-clients.md)
- (새로 만듦) 사이트에 동의 칸 넣기 / Add consent checkboxes to your site

## quiry family

같은 계정으로 문의, 설문, 링크, 발송도 씁니다: https://quiry.me/llms.txt
