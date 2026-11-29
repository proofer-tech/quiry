-- 고객 계정(/c/ 앱). 확인한 이메일로 로그인하고, 한 계정이 이메일 여럿과 여러 워크스페이스의 연락처를 가진다.
-- 서버(service role)만 읽고 쓴다. 정책이 없으면 authenticated 는 막힌다.
create table if not exists public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
-- 이메일은 소문자로 저장하고 전체에서 하나뿐이다(한 이메일은 한 계정)
create table if not exists public.customer_emails (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  email text not null unique check (email = lower(email)),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists customer_emails_account on public.customer_emails (account_id);
-- 확인 코드. 해시만 저장한다. 10분 유효, 시도 5회. purpose: login(로그인), add(이메일 추가, account_id 필수)
create table if not exists public.customer_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('login', 'add')),
  account_id uuid references public.customer_accounts (id) on delete cascade,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null default now() + interval '10 minutes',
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists customer_codes_email on public.customer_codes (email, created_at desc);
-- 세션. 쿠키 값의 sha256 만 저장한다
create table if not exists public.customer_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- 계정에 합친 연락처(로그인 이메일과 같은 연락처 이메일을 남긴 문의만)
create table if not exists public.customer_contacts (
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, contact_id)
);
create index if not exists customer_contacts_contact on public.customer_contacts (contact_id);
-- 기기(세션)별 앱 알림 구독. 로그아웃하면 세션과 함께 지운다. 구독을 쓰는 쪽은 별도 티켓
create table if not exists public.customer_push_subs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  session_id uuid not null references public.customer_sessions (id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.customer_accounts enable row level security;
alter table public.customer_emails enable row level security;
alter table public.customer_codes enable row level security;
alter table public.customer_sessions enable row level security;
alter table public.customer_contacts enable row level security;
alter table public.customer_push_subs enable row level security;
