-- 사이트(widgets) 별 설정, 사이트 범위 권한, 사이트 범위 RLS
-- 적용은 사람이 한다(운영 DB 에 직접 적용하지 않는다). 여러 번 돌려도 값이 겹쳐 쓰이지 않는다(멱등).
-- 기존 워크스페이스 값은 widgets.settings_copied_at 이 비어 있는 사이트에만 한 번 복사한다.

-- ============================================================
-- 1. 값 검증 함수
-- ============================================================
create or replace function public.widget_hours_valid(h jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(h) = 'object'
    and jsonb_typeof(h -> 'tz') = 'string' and char_length(h ->> 'tz') between 1 and 64
    and jsonb_typeof(h -> 'days') = 'array'
    and not exists (
      select 1 from jsonb_array_elements(h -> 'days') d
      where jsonb_typeof(d) <> 'number' or (d #>> '{}') !~ '^[0-6]$'
    )
    and jsonb_typeof(h -> 'start') = 'string' and (h ->> 'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and jsonb_typeof(h -> 'end') = 'string' and (h ->> 'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and (h ->> 'start') < (h ->> 'end');
$$;

-- 고객 알림: 보내는 방법과 시간 3가지(초). 콘솔 입력 범위와 같다.
create or replace function public.widget_contact_notify_valid(n jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(n) = 'object'
    and jsonb_typeof(n -> 'channels') = 'array'
    and not exists (select 1 from jsonb_array_elements(n -> 'channels') c where jsonb_typeof(c) <> 'string' or (c #>> '{}') not in ('email', 'sms'))
    and jsonb_typeof(n -> 'delaySec') = 'number' and (n ->> 'delaySec')::numeric between 0 and 86400
    and jsonb_typeof(n -> 'minIntervalSec') = 'number' and (n ->> 'minIntervalSec')::numeric between 0 and 86400
    and jsonb_typeof(n -> 'activeWindowSec') = 'number' and (n ->> 'activeWindowSec')::numeric between 15 and 600;
$$;

-- 멤버 알림 묶음 시간(초)
create or replace function public.widget_operator_notify_valid(n jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(n) = 'object'
    and jsonb_typeof(n -> 'debounceSec') = 'number' and (n ->> 'debounceSec')::numeric between 0 and 3600;
$$;

-- ============================================================
-- 2. widgets: 사이트별 값
-- ============================================================
alter table public.widgets
  add column if not exists display_name text,                                  -- 사이트 이름(비면 name). 위젯과 고객 알림에 보이는 이름
  add column if not exists favicon_url text,                                   -- 사이트 파비콘(업로드한 주소). 비면 favicon/favicon_png(사이트에서 읽은 값)
  add column if not exists agent_source text not null default 'site',          -- 누구로 응대할지: site | workspace
  add column if not exists agent_display text not null default 'name',         -- 보이는 이름: company | company_name | name
  add column if not exists agent_avatar text not null default 'member',        -- 보이는 사진: logo(파비콘 또는 로고) | member
  add column if not exists widget_locale text not null default 'ko',           -- 위젯 언어: ko | en | auto
  add column if not exists business_hours jsonb not null default '{"tz":"Asia/Seoul","days":[1,2,3,4,5],"start":"09:00","end":"18:00"}'::jsonb,
  add column if not exists privacy_url text,                                   -- 우리 처리방침 주소
  add column if not exists intro_title text,                                   -- 새 대화 소개 카드 제목
  add column if not exists intro_body text,                                    -- 새 대화 소개 카드 내용
  add column if not exists notify_operator jsonb not null default '{"debounceSec":60}'::jsonb,   -- 알림 시간 기본값(멤버 알림 묶음)
  add column if not exists notify_contact jsonb not null default '{"channels":["email"],"delaySec":180,"minIntervalSec":1800,"activeWindowSec":45}'::jsonb, -- 고객에게 보내는 방법
  add column if not exists mail_from_name text,                                -- 알림 메일 보내는 이름
  add column if not exists mail_reply_to text,                                 -- 알림 메일 답장 받을 주소
  add column if not exists settings_copied_at timestamptz;                     -- 워크스페이스 값 복사를 마친 시각(이 값이 있으면 다시 복사하지 않는다)

alter table public.widgets drop constraint if exists widgets_display_name_valid;
alter table public.widgets add constraint widgets_display_name_valid check (display_name is null or char_length(btrim(display_name)) between 1 and 60);
alter table public.widgets drop constraint if exists widgets_favicon_url_valid;
alter table public.widgets add constraint widgets_favicon_url_valid check (favicon_url is null or (favicon_url ~ '^https?://' and char_length(favicon_url) <= 2048));
alter table public.widgets drop constraint if exists widgets_agent_source_valid;
alter table public.widgets add constraint widgets_agent_source_valid check (agent_source in ('site', 'workspace'));
alter table public.widgets drop constraint if exists widgets_agent_display_valid;
alter table public.widgets add constraint widgets_agent_display_valid check (agent_display in ('company', 'company_name', 'name'));
alter table public.widgets drop constraint if exists widgets_agent_avatar_valid;
alter table public.widgets add constraint widgets_agent_avatar_valid check (agent_avatar in ('logo', 'member'));
alter table public.widgets drop constraint if exists widgets_widget_locale_valid;
alter table public.widgets add constraint widgets_widget_locale_valid check (widget_locale in ('ko', 'en', 'auto'));
alter table public.widgets drop constraint if exists widgets_business_hours_valid;
alter table public.widgets add constraint widgets_business_hours_valid check (public.widget_hours_valid(business_hours));
alter table public.widgets drop constraint if exists widgets_privacy_url_valid;
alter table public.widgets add constraint widgets_privacy_url_valid check (privacy_url is null or (privacy_url ~ '^https?://' and char_length(privacy_url) <= 2048));
alter table public.widgets drop constraint if exists widgets_intro_title_valid;
alter table public.widgets add constraint widgets_intro_title_valid check (intro_title is null or char_length(intro_title) <= 80);
alter table public.widgets drop constraint if exists widgets_intro_body_valid;
alter table public.widgets add constraint widgets_intro_body_valid check (intro_body is null or char_length(intro_body) <= 500);
alter table public.widgets drop constraint if exists widgets_notify_operator_valid;
alter table public.widgets add constraint widgets_notify_operator_valid check (public.widget_operator_notify_valid(notify_operator));
alter table public.widgets drop constraint if exists widgets_notify_contact_valid;
alter table public.widgets add constraint widgets_notify_contact_valid check (public.widget_contact_notify_valid(notify_contact));
-- 보내는 이름은 메일 헤더에 들어가므로 따옴표, 꺾쇠, 줄바꿈 등을 막는다
alter table public.widgets drop constraint if exists widgets_mail_from_name_valid;
alter table public.widgets add constraint widgets_mail_from_name_valid check (mail_from_name is null or (char_length(mail_from_name) between 1 and 60 and mail_from_name !~ '[<>"\\\r\n,;:@]'));
alter table public.widgets drop constraint if exists widgets_mail_reply_to_valid;
alter table public.widgets add constraint widgets_mail_reply_to_valid check (mail_reply_to is null or (char_length(mail_reply_to) <= 254 and mail_reply_to ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$'));

-- 같은 워크스페이스 안의 사이트만 가리키는 복합 키(permission_group_sites 등이 쓴다)
create unique index if not exists widgets_id_workspace_uq on public.widgets (id, workspace_id);

-- 기존 워크스페이스 값을 모든 사이트에 같은 값으로 복사한다. 한 사이트당 한 번만(settings_copied_at).
--  - 이름 표시, 사진 표시, 위젯 언어, 운영 시간, 처리방침 주소, 알림 설정: workspaces.settings, privacy_url
--  - 지금 테마의 로고와 이름: 사이트 테마 덮어쓰기(theme_override) 값, 없으면 워크스페이스 테마 값 -> 파비콘, 이름
--  잘못된 옛 값은 복사하지 않고 기본값으로 둔다(검증 제약을 깨지 않으려고).
with src as (
  select w.id,
    nullif(btrim(coalesce(w.theme_override ->> 'name', ws.theme ->> 'name')), '') as nm,
    coalesce(w.theme_override #>> '{logo,light}', ws.theme #>> '{logo,light}') as logo,
    ws.settings as s, ws.privacy_url as pu,
    w.notify_operator || coalesce(case when jsonb_typeof(ws.settings -> 'operatorNotify') = 'object' then ws.settings -> 'operatorNotify' end, '{}') as op,
    w.notify_contact || coalesce(case when jsonb_typeof(ws.settings -> 'contactNotify') = 'object' then ws.settings -> 'contactNotify' end, '{}') as ct
  from public.widgets w join public.workspaces ws on ws.id = w.workspace_id
  where w.settings_copied_at is null
)
update public.widgets w set
  display_name = case when src.nm is not null and char_length(src.nm) <= 60 then src.nm end,
  favicon_url = case when src.logo ~ '^https?://' and char_length(src.logo) <= 2048 then src.logo end,
  agent_display = case when src.s ->> 'agent_display' in ('company', 'company_name', 'name') then src.s ->> 'agent_display' else w.agent_display end,
  agent_avatar = case when src.s ->> 'agent_avatar' in ('logo', 'member') then src.s ->> 'agent_avatar' else w.agent_avatar end,
  widget_locale = case when src.s ->> 'widget_locale' in ('ko', 'en', 'auto') then src.s ->> 'widget_locale' else w.widget_locale end,
  business_hours = case when public.widget_hours_valid(src.s -> 'businessHours') then src.s -> 'businessHours' else w.business_hours end,
  privacy_url = case when src.pu ~ '^https?://' and char_length(src.pu) <= 2048 then src.pu end,
  notify_operator = case when public.widget_operator_notify_valid(src.op) then src.op else w.notify_operator end,
  notify_contact = case when public.widget_contact_notify_valid(src.ct) then src.ct else w.notify_contact end,
  settings_copied_at = now()
from src where src.id = w.id;

-- 이 뒤에 만들어지는 사이트는 복사 대상이 아니다(기본값으로 시작)
alter table public.widgets alter column settings_copied_at set default now();

-- ============================================================
-- 3. 알림 규칙, 웹훅, 알림 구독이 사이트를 가리키는 키
--    null 은 "모든 사이트(기존 워크스페이스 공통)"다. 사이트가 하나뿐인 워크스페이스는 그 사이트로 채운다.
--    로그인 사이트 연결(identity_secret)은 이미 widgets 의 열이라 사이트별이다.
-- ============================================================
alter table public.channel_adapters add column if not exists widget_id uuid;
alter table public.subscriptions add column if not exists widget_id uuid;
alter table public.channel_adapters drop constraint if exists channel_adapters_widget_fk;
alter table public.channel_adapters add constraint channel_adapters_widget_fk foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade;
alter table public.subscriptions drop constraint if exists subscriptions_widget_fk;
alter table public.subscriptions add constraint subscriptions_widget_fk foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade;
create index if not exists channel_adapters_widget_idx on public.channel_adapters (widget_id);
create index if not exists subscriptions_widget_idx on public.subscriptions (widget_id);

update public.channel_adapters a set widget_id = o.id
from (select workspace_id, (array_agg(id))[1] as id from public.widgets group by workspace_id having count(*) = 1) o
where a.widget_id is null and o.workspace_id = a.workspace_id;
update public.subscriptions s set widget_id = o.id
from (select workspace_id, (array_agg(id))[1] as id from public.widgets group by workspace_id having count(*) = 1) o
where s.widget_id is null and o.workspace_id = s.workspace_id;

-- ============================================================
-- 4. 권한 키 정리: 사이트 권한과 워크스페이스 권한
--    widget.read -> site.settings.read, widget.manage -> site.manage, theme.manage -> site.design
-- ============================================================
alter table public.permissions add column if not exists scope text not null default 'workspace';
alter table public.permissions drop constraint if exists permissions_scope_valid;
alter table public.permissions add constraint permissions_scope_valid check (scope in ('site', 'workspace'));

insert into public.permissions (key, area, description, scope) values
  ('site.settings.read', 'site', '사이트 설정 보기', 'site'),
  ('site.manage', 'site', '사이트 관리', 'site'),
  ('site.design', 'site', '디자인 수정', 'site')
on conflict (key) do update set area = excluded.area, description = excluded.description, scope = excluded.scope;

insert into public.permission_group_items (group_id, permission_key)
select i.group_id, m.new_key
from public.permission_group_items i
join (values ('widget.read', 'site.settings.read'), ('widget.manage', 'site.manage'), ('theme.manage', 'site.design')) as m(old_key, new_key) on m.old_key = i.permission_key
on conflict do nothing;
delete from public.permission_group_items where permission_key in ('widget.read', 'widget.manage', 'theme.manage');

-- 토큰(API, OAuth)이 가진 키도 같이 옮긴다
create or replace function pg_temp.remap_keys(k text[]) returns text[] language sql immutable as $$
  select coalesce(array_agg(distinct case x when 'widget.read' then 'site.settings.read' when 'widget.manage' then 'site.manage' when 'theme.manage' then 'site.design' else x end), '{}')
  from unnest(k) x;
$$;
update public.api_tokens set permission_keys = pg_temp.remap_keys(permission_keys) where permission_keys && array['widget.read', 'widget.manage', 'theme.manage'];
update public.oauth_tokens set permission_keys = pg_temp.remap_keys(permission_keys) where permission_keys && array['widget.read', 'widget.manage', 'theme.manage'];
update public.oauth_codes set permission_keys = pg_temp.remap_keys(permission_keys) where permission_keys && array['widget.read', 'widget.manage', 'theme.manage'];

delete from public.permissions where key in ('widget.read', 'widget.manage', 'theme.manage');

-- 사이트 권한: 문의, 고객, 사이트 설정, 알림. 나머지(멤버와 권한, 워크스페이스)는 워크스페이스 권한
update public.permissions set scope = case
  when key like 'conversation.%' or key like 'contact.%' or key like 'site.%' or key like 'notification.%' then 'site'
  else 'workspace' end;

-- ============================================================
-- 5. 권한 그룹의 사이트 범위
--    site_scope: all(모든 사이트, 새 사이트 포함) | selected(permission_group_sites 에 있는 사이트만). 기존 그룹은 all.
-- ============================================================
alter table public.permission_groups add column if not exists site_scope text not null default 'all';
alter table public.permission_groups drop constraint if exists permission_groups_site_scope_valid;
alter table public.permission_groups add constraint permission_groups_site_scope_valid check (site_scope in ('all', 'selected'));
create unique index if not exists permission_groups_id_workspace_uq on public.permission_groups (id, workspace_id);

create table if not exists public.permission_group_sites (
  group_id uuid not null,
  widget_id uuid not null,
  workspace_id uuid not null,
  primary key (group_id, widget_id),
  foreign key (group_id, workspace_id) references public.permission_groups (id, workspace_id) on delete cascade,
  foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade
);
create index if not exists permission_group_sites_widget_idx on public.permission_group_sites (widget_id);
alter table public.permission_group_sites enable row level security; -- 다른 테이블처럼 정책 없이 막고 앱 서버만 접근한다
-- ponytail: selected 인데 사이트가 0개인 그룹은 아무 사이트 권한도 주지 않는다(막지 않는다). 저장 때 앱이 1개 이상을 요구한다.

-- ============================================================
-- 6. 사이트 범위 판정 함수
--    소유자는 모든 사이트. 활성 구성원은 자기 그룹 중 그 키를 가진 그룹의 범위 안에서만.
--    p_site 가 null(사이트 없는 옛 문의)이면 모든 사이트 범위 그룹만 통과한다.
--    기존 has_permission, account_permissions 는 워크스페이스 전체 합집합이라 그대로 둔다(워크스페이스 권한 판정).
-- ============================================================
create or replace function public.account_has_site_permission(p_account uuid, p_ws uuid, p_site uuid, p_keys text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspaces w where w.id = p_ws and w.owner_account_id = p_account)
    or exists (
      select 1
      from public.memberships m
      join public.membership_groups mg on mg.workspace_id = m.workspace_id and mg.account_id = m.account_id
      join public.permission_groups g on g.id = mg.group_id and g.workspace_id = m.workspace_id
      join public.permission_group_items i on i.group_id = g.id and i.permission_key = any (p_keys)
      where m.workspace_id = p_ws and m.account_id = p_account and m.status = 'active'
        and (g.site_scope = 'all'
          or (p_site is not null and exists (select 1 from public.permission_group_sites s where s.group_id = g.id and s.widget_id = p_site)))
    );
$$;

-- 그 키로 닿을 수 있는 사이트 id 전부(목록 필터, 사이드바, 내 알림의 받을 사이트)
create or replace function public.account_site_ids(p_account uuid, p_ws uuid, p_keys text[])
returns setof uuid language sql stable security definer set search_path = public as $$
  select w.id from public.widgets w
  where w.workspace_id = p_ws and public.account_has_site_permission(p_account, p_ws, w.id, p_keys);
$$;

revoke all on function public.account_has_site_permission(uuid, uuid, uuid, text[]) from public, anon;
revoke all on function public.account_site_ids(uuid, uuid, text[]) from public, anon;
grant execute on function public.account_has_site_permission(uuid, uuid, uuid, text[]) to authenticated, service_role;
grant execute on function public.account_site_ids(uuid, uuid, text[]) to authenticated, service_role;

-- ============================================================
-- 7. RLS: 사이트 범위 제한 정책
--    기존 정책(있다면)에 AND 로 더해지는 restrictive 정책이다. 서비스 키(앱 서버)는 RLS 를 건너뛰므로
--    앱 서버 쪽 필터는 account_site_ids 로 따로 건다. 정책이 없던 테이블은 계속 막힌 채다.
-- ============================================================
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.contacts enable row level security;
alter table public.contact_identities enable row level security;
alter table public.widgets enable row level security;
alter table public.channel_adapters enable row level security;
alter table public.subscriptions enable row level security;

-- 문의
drop policy if exists site_scope on public.conversations;
create policy site_scope on public.conversations as restrictive for all to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply', 'conversation.note', 'conversation.assign', 'conversation.status', 'conversation.delete']))
  with check (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['conversation.reply', 'conversation.note', 'conversation.assign', 'conversation.status', 'conversation.delete']));

drop policy if exists site_scope on public.messages;
create policy site_scope on public.messages as restrictive for all to authenticated
  using (exists (select 1 from public.conversations c where c.id = messages.conversation_id
    and public.account_has_site_permission(auth.uid(), c.workspace_id, c.widget_id, array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply', 'conversation.note'])))
  with check (exists (select 1 from public.conversations c where c.id = messages.conversation_id
    and public.account_has_site_permission(auth.uid(), c.workspace_id, c.widget_id, array['conversation.reply', 'conversation.note'])));

-- 고객: 모든 사이트 범위 그룹이거나, 범위 안 사이트에서 문의한 적이 있는 고객만
drop policy if exists site_scope on public.contacts;
create policy site_scope on public.contacts as restrictive for all to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, null, array['contact.read', 'contact.edit', 'contact.pii.read', 'contact.merge', 'contact.export', 'contact.delete'])
    or exists (select 1 from public.conversations c where c.contact_id = contacts.id
      and public.account_has_site_permission(auth.uid(), c.workspace_id, c.widget_id, array['contact.read', 'contact.edit', 'contact.pii.read', 'contact.merge', 'contact.export', 'contact.delete'])))
  with check (public.account_has_site_permission(auth.uid(), workspace_id, null, array['contact.edit', 'contact.merge', 'contact.delete'])
    or exists (select 1 from public.conversations c where c.contact_id = contacts.id
      and public.account_has_site_permission(auth.uid(), c.workspace_id, c.widget_id, array['contact.edit', 'contact.merge', 'contact.delete'])));

drop policy if exists site_scope on public.contact_identities;
create policy site_scope on public.contact_identities as restrictive for all to authenticated
  using (exists (select 1 from public.contacts c where c.id = contact_identities.contact_id));

-- 설정: 사이트 행(widgets), 알림 규칙과 웹훅(channel_adapters), 알림 구독(subscriptions)
-- widget_id 가 null 인 알림 행은 "모든 사이트 공통"이라 모든 사이트 범위 그룹만 통과한다
drop policy if exists site_scope on public.widgets;
create policy site_scope on public.widgets as restrictive for all to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, id, array['site.settings.read', 'site.manage', 'site.design', 'notification.rule.manage', 'notification.adapter.manage', 'notification.subscribe.self', 'conversation.read.all', 'conversation.read.assigned', 'contact.read']))
  with check (public.account_has_site_permission(auth.uid(), workspace_id, id, array['site.manage', 'site.design']));

drop policy if exists site_scope on public.channel_adapters;
create policy site_scope on public.channel_adapters as restrictive for all to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['notification.rule.manage', 'notification.adapter.manage', 'site.settings.read']))
  with check (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['notification.rule.manage', 'notification.adapter.manage']));

drop policy if exists site_scope on public.subscriptions;
create policy site_scope on public.subscriptions as restrictive for all to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['notification.rule.manage', 'notification.subscribe.self']))
  with check (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['notification.subscribe.self']));
