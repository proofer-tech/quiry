-- 개인정보 보안 보강(티켓 be0a5e96). 운영 DB 에는 사람이 승인한 뒤 적용한다.

-- 1) 대화 이어가기 링크 토큰: 토큰 원문은 저장하지 않고 SHA-256 해시만 둔다. 만료 7일은 앱이 넣는다.
create table if not exists public.link_tokens (
  token_hash text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null,
  contact_id uuid not null,
  kind text not null,
  value text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists link_tokens_expires_idx on public.link_tokens (expires_at);
create index if not exists link_tokens_contact_idx on public.link_tokens (contact_id);
alter table public.link_tokens enable row level security; -- 정책 없음: 서비스 키로만 읽고 쓴다

-- 2) 개인정보취급자 처리 기록. expires_at 이 지난 줄은 파기 크론이 지운다(legal.ts: 처리 2년, 권한 3년).
create table if not exists public.processing_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid,
  actor_email text,
  action text not null,
  target_type text,
  target_id text,
  meta jsonb not null default '{}'::jsonb,
  kind text not null check (kind in ('processing', 'permission')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists processing_log_ws_idx on public.processing_log (workspace_id, created_at desc);
create index if not exists processing_log_expires_idx on public.processing_log (expires_at);
alter table public.processing_log enable row level security;

-- 3) avatars 버킷 비공개. 앱은 서명 주소(10분)로 보여 준다. 저장된 avatar_url 은 예전 공개 주소와 storage:<경로> 둘 다 읽는다.
update storage.buckets set public = false where id = 'avatars';
update public.accounts set avatar_url = 'storage:' || substring(avatar_url from '/object/public/avatars/(.*)$')
  where avatar_url ~ '/object/public/avatars/.+$';
