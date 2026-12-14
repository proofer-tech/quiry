-- 배포 메모 시험(20261214080000): 메모가 비면 cmd_consent 로도 직접 갱신으로도 배포가 거절되고, 메모와 배포자는 배포할 때 저장된다.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
grant all on workspaces to service_role;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ select $$;
insert into workspaces default values;
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
-- 버전 이름 통일 전 형식(YYYY-MM-DD-N)으로 배포한 행을 먼저 만들어 두고, 마이그레이션이 고치는지 본다
do $$ declare w uuid; a uuid := gen_random_uuid(); i uuid; t uuid; begin
  select id into w from workspaces limit 1;
  i := (cmd_consent(w, a, 'item_create', '{"name":"old"}')->>'id')::uuid;
  t := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-14', 'body', '옛'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t, 'deploy_note', '옛 형식'));
end $$;
\i supabase/migrations/20261214120400_consent_version_name.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); i uuid; t uuid; bad boolean;
begin
  select id into w from workspaces limit 1;
  i := (cmd_consent(w, a, 'item_create', '{"name":"x"}')->>'id')::uuid;
  t := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-15', 'body', '본문'))->>'id')::uuid;
  -- 메모 없이, 공백만으로 배포하면 거절
  foreach bad in array array[false, true] loop
    begin
      perform cmd_consent(w, a, 'text_publish', case when bad then jsonb_build_object('text_id', t, 'deploy_note', '   ') else jsonb_build_object('text_id', t) end);
      raise exception '메모 없는 배포가 통과했다';
    exception when sqlstate 'P0001' then if sqlstate = 'P0001' and sqlerrm like '%통과%' then raise; end if; end;
  end loop;
  assert (select published_at from consent_texts where id = t) is null, '거절하면 배포 표시가 남지 않는다';
  -- 표지를 켠 직접 갱신도 트리거가 거절
  begin
    perform set_config('quiry.consent_cmd', '1', true);
    update consent_texts set published_at = now() where id = t;
    raise exception '직접 갱신이 통과했다';
  exception when sqlstate 'P0001' then if sqlerrm like '%통과%' then raise; end if; end;
  perform set_config('quiry.consent_cmd', '', true);
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t, 'deploy_note', ' 문구를 다듬었어요 '));
  assert (select deploy_note from consent_texts where id = t) = '문구를 다듬었어요' and (select published_by from consent_texts where id = t) = a and (select published_at from consent_texts where id = t) is not null, '메모와 배포자 저장';
  assert (select version from consent_texts where body = '옛') = '20261214-1', '이미 배포한 행의 version 이 새 형식으로 고쳐진다';
  assert (select body from consent_texts where body = '옛') = '옛' and (select published_at from consent_texts where body = '옛') is not null, '배포 행의 다른 열은 그대로';
  begin
    perform set_config('quiry.consent_cmd', '1', true);
    update consent_texts set body = '바꿈' where body = '옛';
    raise exception '배포한 행 수정이 통과했다';
  exception when sqlstate 'P0001' then if sqlerrm like '%통과%' then raise; end if; end;
  perform set_config('quiry.consent_cmd', '', true);
  -- 같은 시행일 두 번째 배포는 -2
  declare t2 uuid; t3 uuid; begin
    t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', (select item_id from consent_texts where body = '옛'), 'effective_on', '2026-12-14', 'body', '둘'))->>'id')::uuid;
    perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'deploy_note', '둘째'));
    assert (select version from consent_texts where id = t2) = '20261214-2', '같은 시행일 두 번째 배포는 20261214-2';
  end;
  raise notice 'consent-publish ok';
end $$;
