-- send_pref -> 동의 이력 이관(scripts/migrate-send-pref-consent.sql) 시험: 건수 일치, 두 번 돌려도 중복 없음, 시각과 경로 보존.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, send_mail_off_at timestamptz, send_mail_off_via text, send_sms_off_at timestamptz, send_sms_off_via text);
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p) $$;
insert into workspaces default values; insert into workspaces default values;
\i supabase/migrations/20261214050000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
insert into contacts (workspace_id, send_mail_off_at, send_mail_off_via, send_sms_off_at, send_sms_off_via)
  select w.id, v.m, v.mv, v.s, v.sv from workspaces w, (values
    ('2026-01-05 10:00+00'::timestamptz, 'link', null::timestamptz, null::text),
    ('2026-02-01 09:00+00', 'console', '2026-02-02 09:00+00', 'ars'),
    (null, null, '2026-03-01 00:00+00', 'inbox'),
    (null, null, null, null)) as v(m, mv, s, sv);
\i scripts/migrate-send-pref-consent.sql
do $$ declare n int; m int; ev int; begin
  select count(*) into n from contacts where send_mail_off_at is not null;
  select count(*) into m from consents k join consent_items i on i.id = k.item_id where i.template_key = 'marketing_email' and k.status = 'withdrawn';
  assert n = 4 and m = n, '메일 건수 ' || n || '/' || m;
  select count(*) into n from contacts where send_sms_off_at is not null;
  select count(*) into m from consents k join consent_items i on i.id = k.item_id where i.template_key = 'marketing_sms' and k.status = 'withdrawn';
  assert n = 4 and m = n, '문자 건수 ' || n || '/' || m;
  assert (select occurred_at from consent_events where source = 'migrated_send_pref' and meta->>'via' = 'ars' limit 1) = '2026-02-02 09:00+00', '철회 시각 보존';
  select count(*) into ev from consent_events;
end $$;
-- 두 번째 실행은 아무것도 더하지 않는다
select count(*) as before_rerun from consent_events \gset
\i scripts/migrate-send-pref-consent.sql
select count(*) as after_rerun from consent_events \gset
select (:before_rerun = :after_rerun and :before_rerun = 8) as idempotent \gset
\if :idempotent
  select 'consent migrate ok: ' || :after_rerun;
\else
  do $$ begin raise exception '재실행 중복'; end $$;
\endif
