-- 발송 템플릿(메일과 문자). 받는 사람, 보낼 때, 받는 사람 파일은 저장하지 않는다(D18).
-- 시스템 템플릿 3종은 워크스페이스 없는 잠긴 행(workspace_id null, system true)으로 모든 워크스페이스가 함께 본다.
create table if not exists public.send_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  channel text not null check (channel in ('mail', 'sms')),
  name text not null,
  subject text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  body text not null default '',
  system boolean not null default false,
  system_key text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint send_templates_scope check ((system and workspace_id is null and system_key is not null) or (not system and workspace_id is not null and system_key is null))
);
create index if not exists send_templates_ws_idx on public.send_templates (workspace_id, created_at);
create unique index if not exists send_templates_system_key_idx on public.send_templates (system_key) where system;
alter table public.send_templates enable row level security;

insert into public.send_templates (channel, name, subject, blocks, system, system_key) values
  ('mail', '처리 결과 통지', '{고객 이름} 님의 요청을 처리했어요',
   '[{"type":"p","runs":[{"text":"요청하신 내용을 처리했어요. 결과는 아래와 같아요."}]}]'::jsonb, true, 'consent_result'),
  ('mail', '재확인 안내', '받아보시는 소식을 다시 확인해 주세요',
   '[{"type":"p","runs":[{"text":"받아보시는 소식이 계속 필요한지 확인하고 있어요. 아래 버튼에서 선택해 주세요."}]}]'::jsonb, true, 'consent_reconfirm'),
  ('mail', '문의 답변 알림', '문의에 답변이 도착했어요',
   '[{"type":"p","runs":[{"text":"남기신 문의에 답변이 도착했어요. 아래 버튼에서 확인해 주세요."}]}]'::jsonb, true, 'inquiry_reply')
on conflict do nothing;
