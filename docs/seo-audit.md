# 공개 페이지 SEO 감사

2026-11-30 기준이다. 표의 "전"은 감사 시점의 상태이고 "후"는 이 변경 뒤의 상태다. 화면 본문과 스타일은 바꾸지 않았다.

공통 처리: `src/app/layout.tsx`에 `metadataBase`(https://quiry.me)를 두어 상대 경로 이미지가 절대 주소로 출력된다. 공유 미리보기는 `src/lib/seo.ts`의 `shareMeta`가 만든다(og:title, description, url, type, siteName, locale, image와 twitter 카드).

| 경로 | title | description | canonical | og 전/후 | twitter 전/후 | og:locale | hreflang ko/en |
|---|---|---|---|---|---|---|---|
| / | 있음 | 있음 | 있음 | 일부 -> 전부 | 일부 -> 전부 | 후: 접속 언어 | 해당 없음(주소 하나, 쿠키와 Accept-Language로 언어 결정) |
| /channeltalk | 있음 | 있음 | 있음 | 일부 -> 전부 | 일부 -> 전부 | ko_KR | 있음 |
| /en/channeltalk | 있음 | 있음 | 있음 | 일부 -> 전부 | 일부 -> 전부 | en_US | 있음 |
| /privacy | 있음 | 있음 | 없음 -> 추가 | 없음 -> 추가 | 없음 -> 추가 | 접속 언어 | 해당 없음(본문 한국어 하나) |
| /terms | 있음 | 있음 | 없음 -> 추가 | 없음 -> 추가 | 없음 -> 추가 | 접속 언어 | 해당 없음 |
| /terms/dpa | 있음 | 있음 | 없음 -> 추가 | 없음 -> 추가 | 없음 -> 추가 | 접속 언어 | 해당 없음 |
| /docs, /docs/* | 있음 | 있음 | 있음 | 없음 -> 추가 | 없음 -> 추가 | ko_KR | 있음 |
| /en/docs, /en/docs/* | 있음 | 있음 | 있음 | 없음 -> 추가 | 없음 -> 추가 | en_US | 있음 |

og:image는 모두 https://quiry.me/og.png(public/og.png)이다.

## 비공개 경로

루트 레이아웃의 `robots: noindex, nofollow`가 기본값이고 공개 페이지만 `index, follow`로 덮어쓴다. 그래서 /login, /c, /w, /console, /auth는 noindex다. /console은 `X-Robots-Tag`도 이미 있다. /api는 HTML이 아니라 메타 태그가 없어서 `next.config.ts`에서 `X-Robots-Tag: noindex` 헤더를 추가했다.

## 남은 사항

- 랜딩과 약관류는 주소 하나에 언어가 둘이라 hreflang을 둘 수 없다. /en 랜딩이 생기면 쌍을 추가한다.
- robots.txt와 sitemap.xml은 아직 없다(이번 범위 밖).
