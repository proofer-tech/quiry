-- 동의 안내 발송 기록(20261216040001) 시험: 기록, 같은 (고객, 항목, 종류, 주기 키) 두 번째 거절, 발송 결과 따라가기, 이벤트 짝.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'partner');
create table accounts (id uuid primary key default gen_random_uuid());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create table send_recipients (id text primary key, workspace_id uuid not null, email text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'skipped', 'failed')), sent_at timestamptz, bounced_at timestamptz);
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261216040001_consent_notices.sql

do $$
declare
  w uuid; a uuid; item uuid; cid uuid := gen_random_uuid(); ev bigint; r jsonb; failed boolean := false;
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  select id into item from consent_items where workspace_id = w and template_key = 'marketing_email';
  insert into consent_events (workspace_id, contact_id, item_id, kind) values (w, cid, item, 'granted') returning id into ev;
  insert into send_recipients (id, workspace_id, email) values ('rcpt0000000000001', w, 'a@x.co');

  -- 1) 기록: 받는 사람, 대상 동의 이벤트, 종류, 이벤트 짝
  r := cmd_consent_notice(w, a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'event_id', ev, 'kind', 'result', 'cycle_key', 'e' || ev, 'email', 'a@x.co', 'recipient_id', 'rcpt0000000000001'));
  assert (select count(*) from consent_notices where contact_id = cid and email = 'a@x.co' and event_id = ev and kind = 'result') = 1, '기록 한 건';
  assert (select status from consent_notices where contact_id = cid) = 'queued', '처음 결과는 발송 상태를 따른다';
  assert (select count(*) from events where type = 'consent.notice_recorded' and aggregate_id = (r->>'id')::uuid) = 1, '쓰기와 짝인 이벤트';

  -- 2) 같은 (고객, 항목, 종류, 주기 키)는 두 번째가 거절된다. 종류나 주기가 다르면 된다
  begin perform cmd_consent_notice(w, a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'kind', 'result', 'cycle_key', 'e' || ev, 'email', 'a@x.co')); exception when unique_violation then failed := true; end;
  assert failed, '두 번째 기록은 거절';
  assert (select count(*) from events where type = 'consent.notice_recorded') = 1, '거절된 기록은 이벤트를 남기지 않는다';
  perform cmd_consent_notice(w, a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'kind', 'reconfirm', 'cycle_key', '2026', 'email', 'a@x.co'));
  perform cmd_consent_notice(w, a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'kind', 'reconfirm', 'cycle_key', '2027', 'email', 'a@x.co'));
  assert (select count(*) from consent_notices where contact_id = cid) = 3, '종류와 주기가 다르면 기록된다';
  failed := false;
  begin perform cmd_consent_notice(w, a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'kind', 'bad', 'cycle_key', 'x', 'email', 'a@x.co')); exception when others then failed := true; end;
  assert failed, '모르는 종류는 거절';

  -- 3) 발송 결과가 바뀌면 기록이 따라 바뀐다
  update send_recipients set status = 'sent', sent_at = now() where id = 'rcpt0000000000001';
  assert (select status from consent_notices where recipient_id = 'rcpt0000000000001') = 'sent' and (select sent_at from consent_notices where recipient_id = 'rcpt0000000000001') is not null, 'sent 로 바뀐다';
  update send_recipients set bounced_at = now() where id = 'rcpt0000000000001';
  assert (select status from consent_notices where recipient_id = 'rcpt0000000000001') = 'bounced', '반송은 bounced';
  update send_recipients set status = 'failed', bounced_at = null where id = 'rcpt0000000000001';
  assert (select status from consent_notices where recipient_id = 'rcpt0000000000001') = 'failed', 'failed 로 바뀐다';

  -- 4) 다른 워크스페이스의 발송 대상은 연결하지 못한다
  failed := false;
  begin perform cmd_consent_notice(gen_random_uuid(), a, 'record', jsonb_build_object('contact_id', cid, 'item_id', item, 'kind', 'change', 'cycle_key', 'x', 'email', 'a@x.co', 'recipient_id', 'rcpt0000000000001')); exception when others then failed := true; end;
  assert failed, '남의 워크스페이스 발송 대상은 거절';
  raise notice 'ok consent notice';
end $$;
