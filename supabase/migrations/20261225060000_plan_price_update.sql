-- 확정 요금 반영(티켓 0c95aeb4, 요청 f79a205f). 운영 DB 에는 사람이 적용한다. 멱등(여러 번 돌려도 같은 값).
-- app_packs.price_won 은 VAT 별도 월 요금이고 plans.price_won(business)은 VAT 포함 청구액(39,000원 + VAT = 42,900원)이다.
-- 적용 순서: 20261225030000_business_cancel.sql -> 이 파일 -> 앱 배포(운영 DB 는 20261225040000 까지(main 에는 050000 이 이미 있다) 적용돼 있어 그 뒤 버전이다). 앱이 먼저 나가도 화면은 깨지지 않는다(앱은 SEED 와 DB 표를 읽고 값만 다르다).
-- 새로 결제하는 Business 부터 42,900원이고 이미 결제한 건은 바뀌지 않는다.
update public.app_packs set price_won = 19900, monthly_credits = 500000 where code in ('chat', 'send');
update public.app_packs set price_won = 14900, monthly_credits = 400000 where code = 'form';
update public.app_packs set price_won = 9900,  monthly_credits = 250000 where code in ('term', 'link');
update public.plans set price_won = 42900 where code = 'business';
