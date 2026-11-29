-- 문의 페이지 주소(quiry.me/c/<주소>)와 quiry 앱 문의함 표시.
-- page_slug 는 전체에서 유일하고, 바꾸기 전 주소는 widget_page_aliases 에 남아 기한 없이 새 주소로 넘어간다.
alter table public.widgets add column if not exists page_slug text;
alter table public.widgets add column if not exists app_listed boolean not null default true;
alter table public.widgets drop constraint if exists widgets_page_slug_valid;
alter table public.widgets add constraint widgets_page_slug_valid check (page_slug is null or page_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');
create unique index if not exists widgets_page_slug_key on public.widgets (page_slug) where page_slug is not null;

create table if not exists public.widget_page_aliases (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  widget_id uuid not null references public.widgets (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists widget_page_aliases_widget_idx on public.widget_page_aliases (widget_id);
alter table public.widget_page_aliases enable row level security; -- 서버(service role)만 읽고 쓴다

-- 기존 사이트: key 를 주소로 쓴다. 겹치거나 형식이 안 맞으면 비워 둔다(콘솔에서 정한다).
update public.widgets w set page_slug = w.key
where w.page_slug is null and w.key ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
  and w.id = (select x.id from public.widgets x where x.key = w.key order by x.created_at, x.id limit 1);

-- 주소 바꾸기. 'ok' | 'taken' | 'not_found'. 같은 주소로는 아무 일도 없다.
-- 이미 어느 사이트의 주소거나 별칭이면 거절한다(자기 사이트의 예전 별칭으로 되돌리는 것만 허용).
create or replace function public.set_page_slug(p_ws uuid, p_widget uuid, p_slug text) returns text
language plpgsql security definer set search_path = public as $$
declare cur text; owner uuid;
begin
  perform pg_advisory_xact_lock(hashtext('page_slug:' || p_slug));
  select page_slug into cur from widgets where id = p_widget and workspace_id = p_ws for update;
  if not found then return 'not_found'; end if;
  if cur is not distinct from p_slug then return 'ok'; end if;
  if exists (select 1 from widgets where page_slug = p_slug) then return 'taken'; end if;
  select widget_id into owner from widget_page_aliases where slug = p_slug;
  if owner is not null and owner <> p_widget then return 'taken'; end if;
  delete from widget_page_aliases where slug = p_slug;
  if cur is not null then insert into widget_page_aliases (slug, widget_id) values (cur, p_widget) on conflict do nothing; end if;
  update widgets set page_slug = p_slug where id = p_widget;
  return 'ok';
end $$;
revoke all on function public.set_page_slug(uuid, uuid, text) from public, anon, authenticated;
