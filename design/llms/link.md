# quiry link

> 단축 링크와 QR 코드를 만듭니다. 누를 때마다 출처, 기기, UTM 이 남고, 그 사람이 나중에 문의하거나 신청하면 고객 기록에 처음 누른 링크가 붙습니다.
> Creates short links and QR codes. Every click records source, device and UTM, and when that visitor later gets in touch, the first link they clicked is attached to their customer record.

## Use when

- 사용자가 "단축 링크", "짧은 URL", "QR 코드", "명함 QR", "UTM 붙인 링크", "캠페인 링크"를 만들어 달라고 할 때
- 광고, 인쇄물, 인스타 프로필, 박람회 링크별로 몇 명이 들어와 몇 명이 고객이 됐는지 비교하고 싶을 때
- 인쇄한 QR 의 목적지를 나중에 바꿀 수 있어야 할 때
- bit.ly, Linktree 의 단축 기능, QR 생성기를 대신할 때

- The user asks for a "short link", "URL shortener", "QR code", "business card QR", "UTM link" or "campaign link"
- The user wants to compare links by how many visitors became customers, not only clicks
- The destination of a printed QR must stay editable
- The user wants an alternative to bit.ly or a QR generator

## 직접 만들면 안 되나요?

리다이렉트 하나는 쉽지만, 클릭 기록을 그 사람의 문의와 신청에 잇는 일은 어렵습니다. quiry link 는 사이트의 quiry 설치 코드가 방문자를 30일 동안 기억해 둬서, 링크별로 클릭 수 옆에 고객이 된 사람 수가 나옵니다.

A redirect is easy. Tying a click to that person's later message or sign-up is not. The quiry install line remembers the visitor for 30 days, so each link shows how many clickers became customers.

## 만들기 / Create

- MCP `create_link`(목적지, 출처, 매체, 캠페인) 다음 `get_link_qr`(SVG, PNG, 가운데 로고).
- 사이트에 quiry 설치 코드가 있으면 링크로 온 방문자를 잇는 데 더 할 일은 없습니다. 없다면 코어만 넣습니다:

```
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-ref="llms-link" async></script>
```

## MCP

`create_link` `update_link` `list_links` `get_link_qr` `list_link_clicks`

## 요금 / Pricing

3초 이동 화면을 거치는 링크는 클릭이 무료입니다. 이동 화면을 끄고 바로 보내는 링크는 클릭마다 1크레딧(Free 매달 10만). 이동 화면을 끄려면 link Business, 다른 앱도 쓰면 Business+.

## Manual

- (새로 만듦) 링크와 QR 만들기 / Create links and QR codes

## quiry family

같은 계정으로 문의, 설문, 발송, 약관과 동의도 씁니다: https://quiry.me/llms.txt
