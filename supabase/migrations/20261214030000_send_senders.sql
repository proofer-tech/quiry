-- 보내는 사람: 사이트마다 하나, 묶음(사이트 둘 이상)은 Partner 만. 주소는 인증된 도메인(send_mail_domains)에서만 만든다.
-- 사이트 키는 widgets(id, workspace_id) 이고, send_sender_sites.widget_id 가 기본키라 사이트당 하나가 보장된다.
-- 옛 workspaces.send_sender, send_from_local 은 그대로 두고 읽기 폴백으로 쓴다.
create table if not exists public.send_senders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  local_part text not null,
  domain_id uuid not null,
  created_at timestamptz not null default now(),
  constraint send_senders_ws_id_key unique (workspace_id, id),
  constraint send_senders_domain_fk foreign key (workspace_id, domain_id) references public.send_mail_domains (workspace_id, id) on delete restrict
);
create table if not exists public.send_sender_sites (
  widget_id uuid primary key,
  workspace_id uuid not null,
  sender_id uuid not null,
  constraint send_sender_sites_sender_fk foreign key (workspace_id, sender_id) references public.send_senders (workspace_id, id) on delete cascade,
  constraint send_sender_sites_widget_fk foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade
);
create index if not exists send_sender_sites_sender_idx on public.send_sender_sites (sender_id);
alter table public.send_senders enable row level security;
alter table public.send_sender_sites enable row level security;
