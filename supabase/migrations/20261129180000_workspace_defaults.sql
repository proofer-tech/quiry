-- 워크스페이스 기본값과 사이트별 덮어쓰기(overrides)
-- 적용은 사람이 한다(운영 DB 에 직접 적용하지 않는다). 멱등: 값 채우기와 overrides 계산은 workspaces.defaults_seeded_at 이 비어 있는 워크스페이스에만 한 번 한다.
-- 섹션 키: responder, locale, hours, privacy, color, launcher, intro, faq, timing, mail
--   widgets.overrides 에 든 섹션만 사이트 값을 쓰고, 나머지는 워크스페이스 값을 쓴다.
--   색과 런처는 workspaces.theme 과 widgets.theme_override 의 키(color, radius, font | launcher)로 나뉜다.

-- 1. 워크스페이스 기본값 컬럼(widgets 의 같은 이름 컬럼과 같은 모양, 같은 검증). privacy_url, theme 은 이미 있다.
alter table public.workspaces
  add column if not exists agent_source text not null default 'site',
  add column if not exists agent_display text not null default 'name',
  add column if not exists agent_avatar text not null default 'member',
  add column if not exists widget_locale text not null default 'ko',
  add column if not exists business_hours jsonb not null default '{"tz":"Asia/Seoul","days":[1,2,3,4,5],"start":"09:00","end":"18:00"}'::jsonb,
  add column if not exists intro_title text,
  add column if not exists intro_body text,
  add column if not exists faq jsonb not null default '[]'::jsonb,
  add column if not exists notify_operator jsonb not null default '{"debounceSec":60}'::jsonb,
  add column if not exists notify_contact jsonb not null default '{"channels":["email"],"delaySec":180,"minIntervalSec":1800,"activeWindowSec":45}'::jsonb,
  add column if not exists mail_from_name text,
  add column if not exists mail_reply_to text,
  add column if not exists defaults_seeded_at timestamptz;

alter table public.workspaces drop constraint if exists workspaces_agent_source_valid;
alter table public.workspaces add constraint workspaces_agent_source_valid check (agent_source in ('site', 'workspace'));
alter table public.workspaces drop constraint if exists workspaces_agent_display_valid;
alter table public.workspaces add constraint workspaces_agent_display_valid check (agent_display in ('company', 'company_name', 'name'));
alter table public.workspaces drop constraint if exists workspaces_agent_avatar_valid;
alter table public.workspaces add constraint workspaces_agent_avatar_valid check (agent_avatar in ('logo', 'member'));
alter table public.workspaces drop constraint if exists workspaces_widget_locale_valid;
alter table public.workspaces add constraint workspaces_widget_locale_valid check (widget_locale in ('ko', 'en', 'auto'));
alter table public.workspaces drop constraint if exists workspaces_business_hours_valid;
alter table public.workspaces add constraint workspaces_business_hours_valid check (public.widget_hours_valid(business_hours));
alter table public.workspaces drop constraint if exists workspaces_privacy_url_valid;
alter table public.workspaces add constraint workspaces_privacy_url_valid check (privacy_url is null or (privacy_url ~ '^https?://' and char_length(privacy_url) <= 2048));
alter table public.workspaces drop constraint if exists workspaces_intro_title_valid;
alter table public.workspaces add constraint workspaces_intro_title_valid check (intro_title is null or char_length(intro_title) <= 80);
alter table public.workspaces drop constraint if exists workspaces_intro_body_valid;
alter table public.workspaces add constraint workspaces_intro_body_valid check (intro_body is null or char_length(intro_body) <= 500);
alter table public.workspaces drop constraint if exists workspaces_faq_valid;
alter table public.workspaces add constraint workspaces_faq_valid check (public.widget_faq_valid(faq));
alter table public.workspaces drop constraint if exists workspaces_notify_operator_valid;
alter table public.workspaces add constraint workspaces_notify_operator_valid check (public.widget_operator_notify_valid(notify_operator));
alter table public.workspaces drop constraint if exists workspaces_notify_contact_valid;
alter table public.workspaces add constraint workspaces_notify_contact_valid check (public.widget_contact_notify_valid(notify_contact));
alter table public.workspaces drop constraint if exists workspaces_mail_from_name_valid;
alter table public.workspaces add constraint workspaces_mail_from_name_valid check (mail_from_name is null or (char_length(mail_from_name) between 1 and 60 and mail_from_name !~ '[<>"\\\r\n,;:@]'));
alter table public.workspaces drop constraint if exists workspaces_mail_reply_to_valid;
alter table public.workspaces add constraint workspaces_mail_reply_to_valid check (mail_reply_to is null or (char_length(mail_reply_to) <= 254 and mail_reply_to ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$'));

-- 2. 사이트: 덮어쓰는 섹션. 기본은 빈 배열(모두 워크스페이스를 따른다)
alter table public.widgets add column if not exists overrides text[] not null default '{}';
-- 한 번이라도 따로 둔 섹션. 같게로 돌아갔다가 다시 따로로 바꾸면 이 섹션은 복사하지 않고 전에 저장한 사이트 값을 보인다
alter table public.widgets add column if not exists overrides_seen text[] not null default '{}';
alter table public.widgets drop constraint if exists widgets_overrides_valid;
alter table public.widgets add constraint widgets_overrides_valid
  check (overrides <@ array['responder', 'locale', 'hours', 'privacy', 'color', 'launcher', 'intro', 'faq', 'timing', 'mail']::text[]);

-- 3. 값 채우기와 overrides 계산(워크스페이스마다 한 번)
--    기본값 = 가장 먼저 만든 사이트(created_at, id)의 값. 사이트마다 섹션 값이 기본값과 다르면 그 섹션을 overrides 에 넣는다.
--    지금 고객에게 보이는 값이 바뀌지 않도록, 색과 런처는 "지금 실제로 쓰는 값"(워크스페이스 테마 위에 사이트 값)을 비교하고
--    따로 두는 사이트에는 그 값을 사이트 값으로 적어 둔다.
create or replace function pg_temp.theme_sec(base jsonb, over jsonb, keys text[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, coalesce(base -> k, '{}'::jsonb) || coalesce(over -> k, '{}'::jsonb)), '{}'::jsonb)
  from unnest(keys) k
  where jsonb_typeof(base -> k) is not null or jsonb_typeof(over -> k) is not null;
$$;

do $$
declare
  ws record; f record; s record;
  old_theme jsonb; new_theme jsonb; ov text[]; fix jsonb; sec jsonb;
  color_keys text[] := array['color', 'radius', 'font'];
  launcher_keys text[] := array['launcher'];
begin
  for ws in select * from public.workspaces where defaults_seeded_at is null for update loop
    select * into f from public.widgets where workspace_id = ws.id order by created_at, id limit 1;
    if found then
      old_theme := coalesce(ws.theme, '{}'::jsonb);
      new_theme := old_theme || pg_temp.theme_sec(old_theme, f.theme_override, color_keys) || pg_temp.theme_sec(old_theme, f.theme_override, launcher_keys);
      update public.workspaces set
        agent_source = f.agent_source, agent_display = f.agent_display, agent_avatar = f.agent_avatar, widget_locale = f.widget_locale,
        business_hours = f.business_hours, privacy_url = f.privacy_url, intro_title = f.intro_title, intro_body = f.intro_body, faq = f.faq,
        notify_operator = f.notify_operator, notify_contact = f.notify_contact, mail_from_name = f.mail_from_name, mail_reply_to = f.mail_reply_to,
        theme = new_theme
      where id = ws.id;
      for s in select * from public.widgets where workspace_id = ws.id loop
        ov := '{}'; fix := coalesce(s.theme_override, '{}'::jsonb);
        if (s.agent_source, s.agent_display, s.agent_avatar) is distinct from (f.agent_source, f.agent_display, f.agent_avatar) then ov := ov || 'responder'; end if;
        if s.widget_locale is distinct from f.widget_locale then ov := ov || 'locale'; end if;
        if s.business_hours is distinct from f.business_hours then ov := ov || 'hours'; end if;
        if s.privacy_url is distinct from f.privacy_url then ov := ov || 'privacy'; end if;
        if (s.intro_title, s.intro_body) is distinct from (f.intro_title, f.intro_body) then ov := ov || 'intro'; end if;
        if s.faq is distinct from f.faq then ov := ov || 'faq'; end if;
        if (s.notify_contact, s.notify_operator) is distinct from (f.notify_contact, f.notify_operator) then ov := ov || 'timing'; end if;
        if (s.mail_from_name, s.mail_reply_to) is distinct from (f.mail_from_name, f.mail_reply_to) then ov := ov || 'mail'; end if;
        -- 지금 쓰는 값(옛 워크스페이스 테마 + 사이트 값)이 새 기본값 + 사이트 값과 다르면 따로
        sec := pg_temp.theme_sec(old_theme, s.theme_override, color_keys);
        if sec is distinct from pg_temp.theme_sec(new_theme, s.theme_override, color_keys) then ov := ov || 'color'; fix := fix || sec; end if;
        sec := pg_temp.theme_sec(old_theme, s.theme_override, launcher_keys);
        if sec is distinct from pg_temp.theme_sec(new_theme, s.theme_override, launcher_keys) then ov := ov || 'launcher'; fix := fix || sec; end if;
        update public.widgets set overrides = ov, overrides_seen = ov, theme_override = fix where id = s.id;
      end loop;
    end if;
    update public.workspaces set defaults_seeded_at = now() where id = ws.id;
  end loop;
end $$;

-- 이 뒤에 만들어지는 워크스페이스는 채울 사이트가 없다
alter table public.workspaces alter column defaults_seeded_at set default now();
