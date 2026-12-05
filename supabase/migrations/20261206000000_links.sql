-- quiry link(link.quiry.me) 바탕 테이블. 운영 DB 에는 사람이 적용한다(멱등).
-- 링크는 워크스페이스에 속한다. 짧은 주소는 link.quiry.me/<hash>, 도착 주소에 붙일 키·값(UTM 등)은 params 에 순서대로 둔다.
-- 클릭은 한 건이 한 줄(link_clicks)이고 id 가 도착 주소에 붙는 qlk 값이다. IP 원문은 저장하지 않는다(visitor 는 하루 단위 해시).
-- 쓰기는 앱 서버(서비스 키)가 cmd_link_* 로만 한다. 이벤트가 함께 남는다: link.created, link.updated, link.deleted, link.clicked(내부), contact.attributed.

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  hash text not null unique check (hash ~ '^[A-Za-z0-9]{6,12}$'),
  name text not null check (length(name) between 1 and 200),
  target_url text not null check (target_url ~ '^https?://' and length(target_url) <= 2000),
  params jsonb not null default '[]'::jsonb check (jsonb_typeof(params) = 'array'),   -- [[키, 값], ...] 순서 유지
  qr_logo text not null default 'workspace' check (qr_logo in ('workspace', 'none')),
  status text not null default 'active' check (status in ('active', 'paused')),
  form_id uuid references public.forms(id) on delete set null,                          -- 설문 공유에서 만든 링크
  site_name text,                                                                       -- 도착 페이지 og:site_name 캐시(없으면 null)
  favicon text,                                                                         -- 도착 도메인 파비콘 data URL 캐시
  meta_fetched_at timestamptz,
  created_by uuid references public.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz                                                                -- 지운 링크: 기록은 남기고 이동은 막는다
);
create index if not exists links_ws_idx on public.links (workspace_id, created_at desc);
create unique index if not exists links_form_idx on public.links (form_id) where form_id is not null and deleted_at is null;

create table if not exists public.link_clicks (
  id text primary key check (id ~ '^[A-Za-z0-9]{10,16}$'),                              -- qlk
  link_id uuid not null references public.links(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  at timestamptz not null default now(),
  utm jsonb not null default '{}'::jsonb,        -- utm_source, utm_medium, utm_campaign, utm_term, utm_content 와 GA4 확장(utm_id 등)
  click_ids jsonb not null default '{}'::jsonb,  -- gclid, fbclid, n_* 등 광고 클릭 ID
  referrer_domain text,
  device text check (device in ('mobile', 'desktop', 'tablet', 'bot')),
  os text,                                       -- iPhone, Android, Mac, Windows ...
  browser text,                                  -- Safari, Chrome, 삼성 인터넷, 인앱 ...
  country text,
  region text,
  qr boolean not null default false,
  visitor text not null,                         -- 하루 단위 해시(그날 같은 기기는 같은 값)
  contact_id uuid references public.contacts(id) on delete set null,
  attributed_at timestamptz,
  attributed_via text check (attributed_via in ('form_submit', 'conversation_start', 'identify'))
);
alter table public.link_clicks add column if not exists os text;
alter table public.link_clicks add column if not exists attributed_via text;
create index if not exists link_clicks_link_idx on public.link_clicks (link_id, at desc);
create index if not exists link_clicks_contact_idx on public.link_clicks (contact_id) where contact_id is not null;

alter table public.links enable row level security;
alter table public.link_clicks enable row level security;
revoke all on public.links, public.link_clicks from anon, authenticated;

-- 권한 2개(워크스페이스): 링크 보기, 링크 관리. 기존 '전체 권한' 그룹과 토큰에만 새 키를 넣는다(form 권한과 같은 방식)
insert into public.permissions (key, area, description, scope) values
  ('link.read', 'link', '링크 보기', 'workspace'),
  ('link.manage', 'link', '링크 관리', 'workspace')
on conflict (key) do update set area = excluded.area, description = excluded.description, scope = excluded.scope;

insert into public.permission_group_items (group_id, permission_key)
select g.id, f.key
from public.permission_groups g
cross join (select key from public.permissions where key like 'link.%') f
where not exists (
  select 1 from public.permissions p
  where p.key not like 'link.%'
    and not exists (select 1 from public.permission_group_items i where i.group_id = g.id and i.permission_key = p.key))
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['api_tokens', 'oauth_tokens'] loop
    execute format($f$
      update public.%I set permission_keys = (select array_agg(distinct x) from unnest(permission_keys || array['link.read','link.manage']) x)
      where permission_keys is not null and not exists (select 1 from public.permissions p where p.key not like 'link.%%' and not (p.key = any (permission_keys)))
    $f$, t);
  end loop;
end $$;

-- 만들기: hash 는 앱이 만들어 넘긴다(겹치면 unique 위반, 앱이 다시 시도)
create or replace function public.cmd_link_create(p_ws uuid, p_actor jsonb, p_hash text, p_name text, p_target text, p_params jsonb, p_qr_logo text, p_form uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into links (workspace_id, hash, name, target_url, params, qr_logo, form_id, created_by)
  values (p_ws, p_hash, p_name, p_target, coalesce(p_params, '[]'), coalesce(p_qr_logo, 'workspace'), p_form,
    case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
  returning id into v_id;
  perform emit_event(p_ws, 'link.created', 'link', v_id, p_actor,
    jsonb_build_object('link_id', v_id, 'hash', p_hash, 'name', p_name, 'target_url', p_target, 'params', coalesce(p_params, '[]'), 'form_id', p_form));
  return v_id;
end $$;

-- 고치기: p_patch 에 있는 키만 바꾼다(name, target_url, params, qr_logo, status). 바뀐 키 목록을 이벤트에 남긴다
create or replace function public.cmd_link_update(p_ws uuid, p_actor jsonb, p_link uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v links; v_changed text[] := '{}';
begin
  select * into v from links where id = p_link and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'link_not_found' using errcode = 'P0002'; end if;
  if p_patch ? 'name' and p_patch->>'name' is distinct from v.name then v_changed := v_changed || 'name'::text; end if;
  if p_patch ? 'target_url' and p_patch->>'target_url' is distinct from v.target_url then v_changed := v_changed || 'target_url'::text; end if;
  if p_patch ? 'params' and p_patch->'params' is distinct from v.params then v_changed := v_changed || 'params'::text; end if;
  if p_patch ? 'qr_logo' and p_patch->>'qr_logo' is distinct from v.qr_logo then v_changed := v_changed || 'qr_logo'::text; end if;
  if p_patch ? 'status' and p_patch->>'status' is distinct from v.status then v_changed := v_changed || 'status'::text; end if;
  if cardinality(v_changed) = 0 then return; end if;
  update links set
    name = coalesce(p_patch->>'name', name),
    target_url = coalesce(p_patch->>'target_url', target_url),
    params = coalesce(p_patch->'params', params),
    qr_logo = coalesce(p_patch->>'qr_logo', qr_logo),
    status = coalesce(p_patch->>'status', status),
    -- 도착 주소가 바뀌면 사이트 이름과 파비콘을 다시 받는다
    meta_fetched_at = case when 'target_url' = any (v_changed) then null else meta_fetched_at end,
    site_name = case when 'target_url' = any (v_changed) then null else site_name end,
    favicon = case when 'target_url' = any (v_changed) then null else favicon end,
    updated_at = now()
  where id = p_link;
  perform emit_event(p_ws, 'link.updated', 'link', p_link, p_actor,
    jsonb_build_object('link_id', p_link, 'changed', to_jsonb(v_changed)));
end $$;

-- 지우기: 표시만 한다. 클릭 기록과 고객 활동은 남는다
create or replace function public.cmd_link_delete(p_ws uuid, p_actor jsonb, p_link uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update links set deleted_at = now(), updated_at = now() where id = p_link and workspace_id = p_ws and deleted_at is null;
  if not found then raise exception 'link_not_found' using errcode = 'P0002'; end if;
  perform emit_event(p_ws, 'link.deleted', 'link', p_link, p_actor, jsonb_build_object('link_id', p_link));
end $$;

-- 클릭 한 건. 이벤트 link.clicked 는 내부용(웹훅으로 나가지 않는다)
create or replace function public.cmd_link_click(p_link uuid, p_id text, p_row jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from links where id = p_link and deleted_at is null and status = 'active';
  if v_ws is null then return; end if;
  insert into link_clicks (id, link_id, workspace_id, utm, click_ids, referrer_domain, device, os, browser, country, region, qr, visitor)
  values (p_id, p_link, v_ws, coalesce(p_row->'utm', '{}'), coalesce(p_row->'click_ids', '{}'), p_row->>'referrer_domain',
    p_row->>'device', p_row->>'os', p_row->>'browser', p_row->>'country', p_row->>'region', coalesce((p_row->>'qr')::boolean, false), p_row->>'visitor');
  perform emit_event(v_ws, 'link.clicked', 'link', p_link, jsonb_build_object('type', 'system'),
    jsonb_build_object('link_id', p_link, 'click_id', p_id, 'qr', coalesce((p_row->>'qr')::boolean, false), 'visibility', 'internal'));
end $$;

-- 고객 연결: 같은 워크스페이스의 클릭만 붙인다. 이미 다른 고객에 붙은 클릭은 그대로 둔다. 붙인 클릭마다 contact.attributed(웹훅 공개)
-- p_via: form_submit | conversation_start | identify. p_clicks 는 [처음, 마지막] 클릭 id(겹치면 하나)
create or replace function public.cmd_link_attribute(p_ws uuid, p_contact uuid, p_clicks text[], p_via text, p_ref jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; v_first text := p_clicks[1];
begin
  if p_contact is null or p_clicks is null then return 0; end if;
  if not exists (select 1 from contacts where id = p_contact and workspace_id = p_ws) then return 0; end if;
  for r in
    update link_clicks c set contact_id = p_contact, attributed_at = now(), attributed_via = p_via
    from links l
    where c.id = any (p_clicks) and c.workspace_id = p_ws and c.contact_id is null and l.id = c.link_id
    returning c.id, c.link_id, c.utm, c.at, c.referrer_domain, c.qr
  loop
    n := n + 1;
    perform emit_event(p_ws, 'contact.attributed', 'contact', p_contact, jsonb_build_object('type', 'contact', 'contact_id', p_contact),
      jsonb_build_object('contact_id', p_contact, 'link_id', r.link_id, 'click_id', r.id, 'clicked_at', r.at, 'utm', r.utm,
        'referrer_domain', r.referrer_domain, 'qr', r.qr, 'touch', case when r.id = v_first then 'first' else 'last' end, 'via', p_via)
        || coalesce(p_ref, '{}'));
  end loop;
  return n;
end $$;

revoke all on function public.cmd_link_create(uuid, jsonb, text, text, text, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.cmd_link_update(uuid, jsonb, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.cmd_link_delete(uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.cmd_link_click(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.cmd_link_attribute(uuid, uuid, text[], text, jsonb) from public, anon, authenticated;

-- 목록 숫자: 링크마다 클릭, 방문자(하루 단위 해시의 개수), 이어진 고객. p_since 가 null 이면 전체 기간
create or replace function public.link_stats(p_ws uuid, p_since timestamptz)
returns table (link_id uuid, clicks bigint, visitors bigint, contacts bigint)
language sql stable security definer set search_path = public as $$
  select c.link_id, count(*), count(distinct c.visitor), count(distinct c.contact_id)
  from link_clicks c where c.workspace_id = p_ws and (p_since is null or c.at >= p_since)
  group by c.link_id
$$;

-- 상세 숫자: 합계, 최근 7일, 날짜별 클릭(p_tz 기준 14일), 들어온 곳, UTM, 기기, 브라우저, 도시, 나라, 접수(문의, 설문)
create or replace function public.link_detail_stats(p_link uuid, p_tz text)
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select * from link_clicks where link_id = p_link),
  top as (select k, v, n from (
      select 'ref' k, coalesce(referrer_domain, '') v, count(*) n from c group by 2
      union all select 'utm', concat_ws(' · ', utm->>'utm_source', utm->>'utm_medium', utm->>'utm_campaign'), count(*) from c group by 2
      union all select 'device', coalesce(device, ''), count(*) from c group by 2
      union all select 'browser', coalesce(browser, ''), count(*) from c group by 2
      union all select 'city', coalesce(region, ''), count(*) from c group by 2
      union all select 'country', coalesce(country, ''), count(*) from c group by 2) t)
  select jsonb_build_object(
    'clicks', (select count(*) from c),
    'clicks_7d', (select count(*) from c where at >= now() - interval '7 days'),
    'visitors', (select count(distinct visitor) from c),
    'contacts', (select count(distinct contact_id) from c),
    'conversations', (select count(*) from c where attributed_via = 'conversation_start'),
    'forms', (select count(*) from c where attributed_via = 'form_submit'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n', (select count(*) from c where (c.at at time zone p_tz)::date = d::date)) order by d), '[]')
              from generate_series((now() at time zone p_tz)::date - 13, (now() at time zone p_tz)::date, interval '1 day') d),
    'top', (select coalesce(jsonb_object_agg(k, rows), '{}') from (
              select k, jsonb_agg(jsonb_build_object('v', v, 'n', n) order by n desc, v) rows from top group by k) x)
  )
$$;
revoke all on function public.link_stats(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.link_detail_stats(uuid, text) from public, anon, authenticated;

-- 고객이 합쳐지면(merged_into) 그 고객에 붙은 클릭도 합친 고객으로 옮긴다(링크 상세의 이어진 고객 수와 접속 기록 이름이 맞게)
create or replace function public.link_clicks_follow_merge() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update link_clicks set contact_id = new.merged_into where contact_id = new.id;
  return new;
end $$;
drop trigger if exists link_clicks_follow_merge on public.contacts;
create trigger link_clicks_follow_merge after update of merged_into on public.contacts
  for each row when (new.merged_into is not null and new.merged_into is distinct from old.merged_into)
  execute function public.link_clicks_follow_merge();
revoke all on function public.link_clicks_follow_merge() from public, anon, authenticated;

-- 리퍼러 도메인의 파비콘 캐시(링크 상세 '들어온 곳'의 아이콘, 시안 메모 n-link: 리퍼러 아이콘도 실제 파비콘). 7일 지나면 다시 받는다
create table if not exists public.link_ref_icons (
  domain text primary key check (domain ~ '^[a-z0-9.-]{1,200}$'),
  icon text,
  fetched_at timestamptz not null default now()
);
alter table public.link_ref_icons enable row level security;
revoke all on public.link_ref_icons from anon, authenticated;
