-- quiry 폼(form.quiry.me) 바탕 테이블. 운영 DB 에는 사람이 적용한다.
-- 설문은 사이트(widgets)에 속하고, 질문 정의와 설정을 갖는다. 응답은 한 줄씩 쌓고 답은 jsonb 다.
-- 쓰기는 앱 서버(서비스 키)만 한다. 읽기는 그 사이트의 문의를 읽을 수 있는 멤버로 제한한다.
-- 기본 설문(위젯 연락처 받기)은 DB 에 저장하지 않는다.

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  widget_id uuid not null references public.widgets(id) on delete cascade,
  title text not null,
  status text not null default 'open' check (status in ('open', 'closed', 'locked', 'archived')),
  submit_by text not null default 'anyone' check (submit_by in ('anyone', 'verified', 'members', 'private')),
  done_message text not null default '문의가 접수됐어요',
  popup_close_seconds integer check (popup_close_seconds is null or popup_close_seconds between 0 and 60),
  verify_contact boolean not null default false,
  one_per_person boolean not null default false,
  allow_draft boolean not null default false,
  notify_mode text not null default 'site' check (notify_mode in ('site', 'custom')),
  notify_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists forms_site_idx on public.forms (workspace_id, widget_id);

create table if not exists public.form_questions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  position integer not null default 0,
  kind text not null check (kind in ('name', 'email', 'phone', 'short_text', 'long_text', 'single_choice', 'multi_choice')),
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null default '',
  required boolean not null default false,
  placeholder text,
  help_text text,
  hidden boolean not null default false,
  reply_contact boolean not null default false,
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  unique (form_id, key)
);

create table if not exists public.form_responses (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  widget_id uuid not null references public.widgets(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  draft boolean not null default false,
  submitted_at timestamptz,
  conversation_id uuid references public.conversations(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,   -- 확인된 고객만 연결한다
  contact_verified boolean not null default false,
  created_at timestamptz not null default now(),
  check (draft or submitted_at is not null)
);
create index if not exists form_responses_form_idx on public.form_responses (form_id, submitted_at desc);
create index if not exists form_responses_conv_idx on public.form_responses (conversation_id);

-- 대화의 시작점: null 이면 일반 대화, 값이 있으면 그 설문으로 시작한 대화.
-- 구분 SQL: select count(*) filter (where form_id is not null) as from_form, count(*) filter (where form_id is null) as plain from public.conversations;
alter table public.conversations add column if not exists form_id uuid references public.forms(id) on delete set null;
create index if not exists conversations_form_idx on public.conversations (form_id) where form_id is not null;

-- RLS: 정책은 읽기만 연다. 쓰기는 서비스 키가 RLS 를 건너뛰어 한다.
alter table public.forms enable row level security;
alter table public.form_questions enable row level security;
alter table public.form_responses enable row level security;

drop policy if exists member_read on public.forms;
create policy member_read on public.forms for select to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply']));

drop policy if exists member_read on public.form_questions;
create policy member_read on public.form_questions for select to authenticated
  using (exists (select 1 from public.forms f where f.id = form_questions.form_id
    and public.account_has_site_permission(auth.uid(), f.workspace_id, f.widget_id, array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply'])));

drop policy if exists member_read on public.form_responses;
create policy member_read on public.form_responses for select to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply']));

revoke all on public.forms, public.form_questions, public.form_responses from anon;
