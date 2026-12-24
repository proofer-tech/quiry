# 운영사 전용 발신 도메인 (send.quiry.me)

## 동작
- 환경변수 `SEND_OPERATOR_DOMAINS="<워크스페이스 id>=send.quiry.me"` (쉼표로 여러 쌍)에 적힌 워크스페이스만 해당 도메인을 보내는 사람 도메인으로 등록할 수 있다. 정확히 그 도메인만 허용하고, quiry.me, proofer.tech, 하위 도메인은 여전히 domain_reserved 이다.
- 이 값을 바꾸는 고객 콘솔, API, MCP 경로는 없다. 배포 환경변수로만 정한다.
- 운영사 도메인에서 addDomain 은 CreateEmailIdentity, PutEmailIdentityMailFromAttributes 를 부르지 않고 행과 tenant 연결만 만든다. checkDomain 은 GetEmailIdentity 로 상태만 읽고 MAIL FROM 을 재시작하지 않으며, 확인이 실패해도 send_paused 를 켜지 않는다. removeDomain 은 연결과 행만 지우고 DeleteEmailIdentity 를 부르지 않는다.
- 플랜 도메인 한도: 세지 않도록 바꾸려면 DB 트리거 마이그레이션이 필요해 이번에는 그대로 센다. 프루퍼 워크스페이스는 한도에 여유가 있어야 한다(없으면 plan_override 로 올린다).

## SES 확인 결론
한 리소스를 여러 tenant 에 연결할 수 있다. 근거: https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_CreateTenantResourceAssociation.html ("A single resource can be associated with multiple tenants"). 따라서 quiry-system tenant 에 연결된 send.quiry.me identity 를 ws-* tenant 에도 연결해 쓴다. 우리 코드는 연결만 만들고 지운다.

## 배포 뒤 순서
1. 배포 환경변수에 `SEND_OPERATOR_DOMAINS=<프루퍼 워크스페이스 id>=send.quiry.me` 를 넣고 재배포한다.
2. send.quiry.me identity 가 us 가 아닌 SES_REGION 에 있고 DKIM 이 success 인지 확인한다.
3. 프루퍼 워크스페이스에서 도메인 추가 -> 확인을 누른다(연결 생성, 상태 읽기). 필요하면 수동으로 `aws sesv2 create-tenant-resource-association --tenant-name ws-<id> --resource-arn arn:aws:ses:<region>:<acct>:identity/send.quiry.me`.
4. 48b9c40a 할 일 6 값을 넣는다(직접 넣지 않았다): 보내는 사람 이름 quiry, 주소 noreply@send.quiry.me, 사이트 quiry d268354f-5fb2-4f28-afcd-6f163fbc2d57, 답장 주소 hsol@quiry.me(수신 확인 뒤 확정), 꼬리말 회사 프루퍼 주식회사, 주소 https://quiry.me.
