-- 고객 태그, 추가 필드, 고객-사이트 연결(docs/contact-tags.md 1절, 요구 38d2f150). 저장소만 만든다. RPC 와 화면은 다른 티켓이다.
-- 선행 마이그레이션: 20261129110000_site_settings_scope.sql(widgets (id, workspace_id) 키), 20261201070000_data_import.sql(imports),
--   20261206000000_links.sql 까지 모두 적용된 상태.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다(src/lib/privacy.ts 의 runPurge 가 purge_contact_fields 를 부른다). 운영 적용은 사람 승인 뒤에 한다.
--   테이블 다섯 개와 memberships.contact_columns 를 만들고, contact_sites 를 지금 대화에서 한 번 채운 뒤 트리거를 건다.
-- 되돌리기: drop trigger conversations_contact_site on public.conversations; drop function public.conversations_contact_site(); drop function public.purge_contact_fields();
--   alter table public.memberships drop column contact_columns; drop table public.contact_sites, public.contact_field_values, public.contact_field_defs, public.contact_tag_links, public.contact_tags;

create table if not exists public.contact_tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  color text not null check (color in ('sky','teal','violet','yellow','pink','orange','green','red','blue','gray')),
  created_at timestamptz not null default now(),
  import_id uuid references public.imports(id) on delete set null,
  unique (id, workspace_id)
);
create unique index if not exists contact_tags_name_uq on public.contact_tags (workspace_id, lower(name));
alter table public.contact_tags enable row level security;

create table if not exists public.contact_tag_links (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  tag_id uuid not null references public.contact_tags(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  import_id uuid references public.imports(id) on delete set null,
  primary key (contact_id, tag_id)
);
create index if not exists contact_tag_links_tag_idx on public.contact_tag_links (tag_id);
create index if not exists contact_tag_links_ws_idx on public.contact_tag_links (workspace_id);
alter table public.contact_tag_links enable row level security;

create table if not exists public.contact_field_defs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null check (kind in ('text','number','date','select','link')),
  options text[],
  position int not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  import_id uuid references public.imports(id) on delete set null,
  check (kind = 'select' or options is null)
);
create unique index if not exists contact_field_defs_name_uq on public.contact_field_defs (workspace_id, lower(name)) where deleted_at is null;
create index if not exists contact_field_defs_deleted_idx on public.contact_field_defs (deleted_at) where deleted_at is not null;
alter table public.contact_field_defs enable row level security;

create table if not exists public.contact_field_values (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  field_id uuid not null references public.contact_field_defs(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  value text not null,
  updated_at timestamptz not null default now(),
  import_id uuid references public.imports(id) on delete set null,
  primary key (contact_id, field_id)
);
create index if not exists contact_field_values_field_idx on public.contact_field_values (field_id);
alter table public.contact_field_values enable row level security;

create table if not exists public.contact_sites (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  widget_id uuid not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  import_id uuid references public.imports(id) on delete set null,
  primary key (contact_id, widget_id),
  constraint contact_sites_widget_fk foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade
);
create index if not exists contact_sites_widget_idx on public.contact_sites (widget_id);
alter table public.contact_sites enable row level security;

alter table public.memberships add column if not exists contact_columns text[] not null default '{}';

-- 지금 대화에서 한 번 채운다
insert into public.contact_sites (contact_id, widget_id, workspace_id, created_at)
select contact_id, widget_id, workspace_id, min(created_at) from public.conversations
where widget_id is not null and contact_id is not null
group by contact_id, widget_id, workspace_id
on conflict do nothing;

-- 새 대화가 생기면 그 고객-사이트 행을 만든다(같은 쌍이면 건너뛴다)
create or replace function public.conversations_contact_site() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.widget_id is not null and new.contact_id is not null then
    insert into contact_sites (contact_id, widget_id, workspace_id) values (new.contact_id, new.widget_id, new.workspace_id)
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists conversations_contact_site on public.conversations;
create trigger conversations_contact_site after insert on public.conversations
  for each row execute function public.conversations_contact_site();

-- 지운 지 24시간이 지난 필드 정의와 값(값은 정의 삭제의 cascade). /api/cron/purge 가 부른다.
create or replace function public.purge_contact_fields() returns int
language sql security definer set search_path = public as $$
  with d as (delete from contact_field_defs where deleted_at < now() - interval '24 hours' returning 1)
  select count(*)::int from d
$$;
revoke all on function public.purge_contact_fields() from public, anon, authenticated;
grant execute on function public.purge_contact_fields() to service_role;
