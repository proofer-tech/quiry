# Domain Connect 템플릿 초안 (센드 메일 도메인)

DNS 업체가 Domain Connect 를 지원하면 SendDomains 화면에 "자동으로 넣기" 버튼이 보인다. 버튼의 적용 URL 은 업체에 템플릿이 등록된 뒤에만 켠다.
환경변수 `DOMAIN_CONNECT_TEMPLATE_READY=1` 이 없으면 지원 여부만 감지하고 버튼은 숨긴다(`src/lib/domain-connect.ts`).

## 감지
1. `_domainconnect.<도메인>` TXT 값(업체 호스트)을 읽는다.
2. 호스트가 허용 목록(cloudflare.com, vercel.com, godaddy.com, ionos.com)이면 `https://<호스트>/v2/<도메인>/settings` 를 읽는다.
3. 응답의 `urlSyncUX` 로 적용 URL 을 만든다. 템플릿은 도메인 상태에 따라 고른다.
   - 소유 확인 TXT 확인 전(DKIM 값이 아직 없음): `<urlSyncUX>/v2/domainTemplates/providers/quiry.me/services/send-verify/apply?domain=..&verify=..&redirect_uri=..`
   - TXT 확인 뒤(DKIM 값이 있음): `<urlSyncUX>/v2/domainTemplates/providers/quiry.me/services/send-dkim/apply?domain=..&verify=..&dkim1=..&dkim2=..&dkim3=..&redirect_uri=..`
   - `verify` 는 `_quiry.<도메인>` TXT 값에서 `quiry-verify=` 를 뺀 키다. 소유 확인 TXT 가 없는 행은 URL 을 내지 않는다.

## 소유 확인 템플릿 JSON 초안 (`quiry.me.send-verify.json`)
도메인을 추가하면 먼저 `_quiry.<도메인>` TXT 한 줄만 안내한다. 키는 워크스페이스와 도메인 쌍마다 달라 변수(`verify`)로 받는다.
```json
{
  "providerId": "quiry.me",
  "providerName": "quiry",
  "serviceId": "send-verify",
  "serviceName": "quiry 센드 메일 도메인 소유 확인",
  "version": 1,
  "logoUrl": "https://quiry.me/icon.png",
  "description": "quiry 센드가 이 도메인의 소유를 확인하도록 TXT 한 줄을 넣어요.",
  "syncPubKeyDomain": "quiry.me",
  "syncRedirectDomain": "quiry.me",
  "hostRequired": false,
  "records": [
    { "type": "TXT", "host": "_quiry", "data": "quiry-verify=%verify%", "ttl": 3600, "txtConflictMatchingMode": "Prefix", "txtConflictMatchingPrefix": "quiry-verify=" }
  ]
}
```
충돌 규칙은 같은 이름의 옛 `quiry-verify=` 값만 바꾸고 다른 TXT 는 남긴다.

## DKIM 템플릿 JSON 초안 (`quiry.me.send-dkim.json`)
DKIM 토큰은 도메인마다 달라 변수(`dkim1`~`dkim3`)로 받는다. 소유 확인 TXT 도 함께 넣어 한 번 적용으로 값이 모두 맞게 한다. MAIL FROM(MX, SPF)은 고급 선택이라 템플릿에 넣지 않는다.
```json
{
  "providerId": "quiry.me",
  "providerName": "quiry",
  "serviceId": "send-dkim",
  "serviceName": "quiry 센드 메일 도메인",
  "version": 1,
  "logoUrl": "https://quiry.me/icon.png",
  "description": "quiry 센드가 이 도메인으로 메일을 보내도록 소유 확인 TXT, DKIM, DMARC 를 넣어요.",
  "syncPubKeyDomain": "quiry.me",
  "syncRedirectDomain": "quiry.me",
  "hostRequired": false,
  "records": [
    { "type": "TXT", "host": "_quiry", "data": "quiry-verify=%verify%", "ttl": 3600, "txtConflictMatchingMode": "Prefix", "txtConflictMatchingPrefix": "quiry-verify=" },
    { "type": "CNAME", "host": "%dkim1%._domainkey", "pointsTo": "%dkim1%.dkim.amazonses.com", "ttl": 3600 },
    { "type": "CNAME", "host": "%dkim2%._domainkey", "pointsTo": "%dkim2%.dkim.amazonses.com", "ttl": 3600 },
    { "type": "CNAME", "host": "%dkim3%._domainkey", "pointsTo": "%dkim3%.dkim.amazonses.com", "ttl": 3600 },
    { "type": "TXT", "host": "_dmarc", "data": "v=DMARC1; p=none;", "ttl": 3600, "txtConflictMatchingMode": "Prefix", "txtConflictMatchingPrefix": "v=DMARC1" }
  ]
}
```
선택 DMARC 줄은 이미 DMARC 가 있으면 덮지 않게 충돌 규칙을 둔다. 서명(`syncPubKeyDomain`)을 쓰려면 `quiry.me` 에 `_dck1` 계열 공개키 TXT 도 필요하다(업체 안내를 따른다).

## 업체별 등록 순서 (사람이 한다)
공통: 템플릿 JSON 두 개(send-verify, send-dkim)를 업체 템플릿 저장소 PR 로 함께 제출한다(github.com/Domain-Connect/Templates 에서 시작하는 업체가 많다). 승인되면 `DOMAIN_CONNECT_TEMPLATE_READY=1` 을 켠다.
1. Cloudflare: Domain Connect 템플릿 저장소에 제출하고 Cloudflare 의 승인을 기다린다. 승인 뒤 적용 URL 을 시험 도메인으로 확인한다.
2. Vercel: 같은 저장소 PR 이 승인되면 Vercel 도메인에서 동작한다. 시험 도메인으로 확인한다.
3. GoDaddy: 저장소 PR 과 GoDaddy 의 서비스 공급자 등록 절차(공개키 서명 필요)를 진행한다.
4. IONOS: 저장소 PR 후 IONOS 의 확인을 받는다. 업체마다 지원 호스트 이름이 다르니 감지 허용 목록에 실제 호스트가 맞는지 시험 도메인으로 확인하고 맞지 않으면 `ALLOWED` 를 고친다.
