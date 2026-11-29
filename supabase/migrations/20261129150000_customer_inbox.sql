-- 고객 앱(/c/) 문의함. 사이트 설정 "quiry 앱 문의함에 표시"(기본 켜짐)와 마지막으로 본 문의.
-- 끄면 앱의 문의함과 서비스 서랍에서만 빠지고 /c/:site 와 위젯에서는 그대로 보인다.
alter table public.widgets add column if not exists show_in_app boolean not null default true;
-- 계정별로 마지막에 본 문의 하나(앱을 다시 열 때 /c/last 가 이동한다). 문의가 지워지면 비운다
create table if not exists public.customer_last_seen (
  account_id uuid primary key references public.customer_accounts (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.customer_last_seen enable row level security;
