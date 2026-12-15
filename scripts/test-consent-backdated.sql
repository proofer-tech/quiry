-- 과거 시행일 배포(20261216010000): 시행일은 과거 그대로, 배포 시각은 지금. 메모가 비면 거절, 같은 시행일은 순번이 이어진다.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
grant all on workspaces to service_role;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language plpgsql as $$
begin insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p); end $$;
insert into workspaces default values;
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); i uuid; t1 uuid; t2 uuid; t3 uuid; r record; bad boolean;
begin
  select id into w from workspaces limit 1;
  i := (cmd_consent(w, a, 'item_create', '{"name":"옛 약관"}')->>'id')::uuid;
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-20', 'body', '새'))->>'id')::uuid;
  -- 메모 없이는 과거 시행일이어도 거절
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'effective_on', '2020-03-01', 'deploy_note', '  ')); exception when others then bad := true; end;
  assert bad, '메모가 비면 거절';
  assert (select published_at is null and effective_on = '2026-12-20' from consent_texts where id = t1), '거절되면 시행일도 그대로';
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'effective_on', '2020-03-01', 'deploy_note', '과거 약관 이관'));
  select * into r from consent_texts where id = t1;
  assert r.effective_on = '2020-03-01' and r.version = '2020-03-01-1', '시행일과 버전 이름이 과거';
  assert r.published_at > now() - interval '1 minute' and r.published_at <= now(), '배포 시각은 지금';
  assert (select count(*) from events where type = 'consent.text_published' and aggregate_id = t1) = 1, '배포 신호 한 건';
  -- 같은 과거 시행일에 또 올리면 순번이 이어진다
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-21', 'body', '또'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'effective_on', '2020-03-01', 'deploy_note', '두 번째'));
  assert (select version from consent_texts where id = t2) = '2020-03-01-2', '같은 시행일 순번';
  -- 시행일을 주지 않으면 초안의 시행일 그대로
  t3 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-22', 'body', '셋'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t3, 'deploy_note', '그대로'));
  assert (select effective_on from consent_texts where id = t3) = '2026-12-22', '시행일 생략 시 그대로';
  -- 배포한 문구의 시행일은 바꿀 수 없다
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'effective_on', '2019-01-01', 'deploy_note', 'x')); exception when others then bad := true; end;
  assert bad and (select effective_on from consent_texts where id = t1) = '2020-03-01', '배포 뒤 시행일 고정';
  -- 동의 이력의 occurred_at 지원(이관용)
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', gen_random_uuid(), 'item_id', i, 'text_id', t1, 'occurred_at', '2020-04-01T00:00:00Z'));
  assert (select occurred_at from consent_events order by id desc limit 1) = '2020-04-01T00:00:00Z', 'occurred_at 반영';
  raise notice 'backdated publish ok';
end $$;
