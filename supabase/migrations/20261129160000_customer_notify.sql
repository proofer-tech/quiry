-- 고객 앱 내 정보의 이메일 알림 스위치. 기본은 켜짐(지금 규칙 그대로)
alter table public.customer_accounts add column if not exists email_notify boolean not null default true;
