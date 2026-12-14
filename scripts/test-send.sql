-- 센드(20261207010000) 시험: 받는 사람 확정, 예약 취소, 수신 거부(고객 값), 반송, 답장, 센드 끄기. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}');
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, merged_into uuid);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, status text default 'open');
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p) $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261213000000_send_deliveries.sql
\i supabase/migrations/20261214090000_send_purpose.sql
\i supabase/migrations/20261214110000_send_ad_ack.sql
\i supabase/migrations/20261214120000_send_unsub_consent.sql
\i supabase/migrations/20261214120100_send_unsub_cmd.sql

do $$
declare w uuid; a jsonb := '{"type":"system"}'; s uuid; r jsonb; c1 uuid; c2 uuid; n int; ens jsonb;
begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id) values (w);
  s := cmd_send_create(w, a, '안내', '[]');
  ens := cmd_send_contacts_ensure(w, a, '[{"email":"A@x.co","name":"가"},{"email":"b@x.co"}]');
  c1 := (ens->0->>'contact_id')::uuid; c2 := (ens->1->>'contact_id')::uuid;
  assert (ens->0->>'created')::boolean, 'new contact';
  assert not (cmd_send_contacts_ensure(w, a, '[{"email":"a@x.co"}]')->0->>'created')::boolean, 'existing by lower email';
  -- 센드가 꺼져 있으면 예약할 수 없다
  begin
    perform cmd_send_schedule(w, a, s, null, jsonb_build_array(jsonb_build_object('id', 'AAAAAAAAAAAAAAAA', 'contact_id', c1, 'email', 'a@x.co')), '{}');
    assert false, 'must fail while disabled';
  exception when sqlstate 'P0001' then null; end;
  update workspaces set settings = '{"services":{"send":true}}' where id = w;
  r := cmd_send_schedule(w, a, s, now() + interval '1 day', jsonb_build_array(
    jsonb_build_object('id', 'AAAAAAAAAAAAAAAA', 'contact_id', c1, 'email', 'a@x.co'), jsonb_build_object('id', 'BBBBBBBBBBBBBBBB', 'contact_id', c2, 'email', 'b@x.co')), '{"off":1}');
  assert (r->>'recipient_count')::int = 2, 'A4';
  assert not cmd_send_begin(s), 'not due yet';
  assert cmd_send_cancel_all(w, a) = 1, 'cancel all';
  assert (select status from sends where id = s) = 'draft' and (select count(*) from send_recipients) = 0, 'A7';
  -- 다시 예약해 지금 보내기
  perform cmd_send_schedule(w, a, s, null, jsonb_build_array(
    jsonb_build_object('id', 'AAAAAAAAAAAAAAAA', 'contact_id', c1, 'email', 'a@x.co'), jsonb_build_object('id', 'BBBBBBBBBBBBBBBB', 'contact_id', c2, 'email', 'b@x.co')), '{}');
  assert cmd_send_begin(s), 'due';
  update send_recipients set status = 'sent', provider_id = 'pa' where id = 'AAAAAAAAAAAAAAAA';
  assert not cmd_send_finish(s), 'one still queued';
  update send_recipients set status = 'sent', provider_id = 'pb' where id = 'BBBBBBBBBBBBBBBB';
  assert cmd_send_finish(s), 'A10';
  assert (select status from sends where id = s) = 'sent', 'A10b';
  assert (select count(*) from events where type = 'send.sent') = 1, 'A11';
  -- 반응
  perform cmd_send_track('pa', 'opened', now()); perform cmd_send_track('pa', 'clicked', now(), 'https://link.quiry.me/x');
  assert (select open_count from send_recipients where id = 'AAAAAAAAAAAAAAAA') = 1 and (select count(*) from send_clicks) = 1, 'A12';
  perform cmd_send_track('pb', 'bounced', now());
  assert (select bounced_at from contact_identities where contact_id = c2) is not null, 'bounce marks identity';
  -- 수신 거부는 고객 값이고, 다시 받기로 돌린다. 두 번째 호출은 이벤트가 없다
  perform cmd_send_unsub('AAAAAAAAAAAAAAAA', true); perform cmd_send_unsub('AAAAAAAAAAAAAAAA', true);
  assert (select send_mail_off_at from contacts where id = c1) is not null and (select send_mail_off_via from contacts where id = c1) = 'link', 'A14';
  assert (select count(*) from events where type = 'contact.send_pref_changed') = 1, 'A15';
  perform cmd_send_unsub('AAAAAAAAAAAAAAAA', false);
  assert (select send_mail_off_at from contacts where id = c1) is null, 'A16';
  -- 답장은 받은 문의 대화가 되고 같은 사람의 두 번째 답장은 그 대화에 이어 붙는다
  r := cmd_send_reply('AAAAAAAAAAAAAAAA', '자료 잘 받았어요');
  perform cmd_send_reply('AAAAAAAAAAAAAAAA', '하나 더요');
  assert (select count(*) from conversations) = 1 and (select count(*) from messages) = 2, 'A17';
  assert (select replied_at from send_recipients where id = 'AAAAAAAAAAAAAAAA') is not null, 'A18';
  declare d uuid;
  begin
    d := cmd_send_delivery_open(w, 'mail', 'z@x.co', '답변', 'notify', null);
    update workspaces set settings = '{"services":{"send":false}}' where id = w;
    assert not send_is_on(w), 'send off';
    perform cmd_send_delivery_mark(d, 'sent', 'pz');
    perform cmd_send_track('pz', 'opened', now()); perform cmd_send_track('pz', 'clicked', now(), 'https://x'); perform cmd_send_track('pz', 'bounced', now());
    assert (select open_count = 1 and click_count = 1 and bounced_at is not null and status = 'sent' from send_deliveries where id = d), 'D1';
    d := cmd_send_delivery_open(w, 'sms', '01012345678', '', 'notify', null);
    perform cmd_send_delivery_mark(d, 'skipped', null, 'sms_not_configured');
    assert (select count(*) from send_deliveries where workspace_id = w) = 2, 'D2';
  end;
  raise notice 'send ok';
end $$;

-- 첫 광고 책임 확인: 광고 발송에만 남고, 한 번 남으면 그대로다
do $$
declare w uuid; a jsonb := '{"type":"user","id":"u1"}'; s uuid; g uuid;
begin
  insert into workspaces default values returning id into w;
  s := cmd_send_create(w, a, '광고', '[]'); g := cmd_send_create(w, a, '일반', '[]');
  perform cmd_send_update(w, s, '{"purpose":"ad"}'); perform cmd_send_update(w, g, '{"purpose":"general"}');
  perform cmd_send_ad_ack(w, a, g);
  assert (select ad_ack is null from sends where id = g), 'ack: 일반에는 남지 않는다';
  perform cmd_send_ad_ack(w, a, s);
  assert (select ad_ack->'by'->>'id' = 'u1' and ad_ack->>'at' is not null from sends where id = s), 'ack: 광고에 사람과 시각';
  perform cmd_send_ad_ack(w, a, s);
  assert (select count(*) from sends where workspace_id = w and ad_ack is not null) = 1, 'ack: 한 번만';
  raise notice 'ad ack ok';
end $$;
