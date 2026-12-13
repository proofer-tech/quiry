-- 센드 발송사 층: 워크스페이스별 발송사(resend | ses)와 SES 테넌트 정보, 발송 일시중지.
-- 전부 기본값이 있거나 null 허용이라 기존 행과 경로는 바뀌지 않는다.
alter table public.workspaces
  add column if not exists send_provider text not null default 'resend',
  add column if not exists ses_tenant_name text,
  add column if not exists ses_tenant_id text,
  add column if not exists ses_tenant_arn text,
  add column if not exists send_paused boolean not null default false,
  add column if not exists send_pause_reason text,
  add column if not exists send_pause_at timestamptz;
alter table public.workspaces drop constraint if exists workspaces_send_provider_check;
alter table public.workspaces add constraint workspaces_send_provider_check check (send_provider in ('resend','ses'));
