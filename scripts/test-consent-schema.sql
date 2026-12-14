-- 동의 테이블(20261214055000) 시험: 배포 문구 수정과 삭제 거절, 이력 추가만, 해시, 시드, 왕복. 기초 테이블은 뼈대로 만든다.
create role authenticated; create role anon; create role service_role;
create function auth_uid() returns uuid language sql as $$ select null::uuid $$;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
insert into workspaces default values;
\i supabase/migrations/20261214055000_consent_tables.sql

do $$
declare w uuid; i uuid; t uuid; t2 uuid; e bigint; n int; c uuid := gen_random_uuid();
begin
  select id into w from workspaces;
  select count(*) into n from consent_items where workspace_id = w and template_key is not null;
  assert n = 4, '기존 워크스페이스 시드 ' || n;
  insert into workspaces default values returning id into w;
  select count(*) into n from consent_items where workspace_id = w and template_key is not null;
  assert n = 4, '새 워크스페이스 시드 ' || n;
  insert into consent_items (workspace_id, name) values (w, '직접 만든 항목') returning id into i;
  insert into consent_texts (workspace_id, item_id, effective_on, body, body_sha256) values (w, i, '2026-12-20', '안녕', 'x') returning id into t;
  assert (select body_sha256 from consent_texts where id = t) = encode(sha256(convert_to('안녕', 'UTF8')), 'hex'), '해시가 본문과 맞아야 한다';
  update consent_texts set body = '안녕하세요' where id = t;  -- 초안은 고칠 수 있다
  assert (select body_sha256 from consent_texts where id = t) = encode(sha256(convert_to('안녕하세요', 'UTF8')), 'hex'), '수정 뒤 해시';
  update consent_texts set published_at = now() where id = t;
  begin update consent_texts set body = '바꿈' where id = t; assert false, '배포 문구 UPDATE 는 거절돼야 한다';
  exception when sqlstate 'P0001' then null; end;
  begin delete from consent_texts where id = t; assert false, '배포 문구 DELETE 는 거절돼야 한다';
  exception when sqlstate 'P0001' then null; end;
  insert into consent_events (workspace_id, contact_id, item_id, text_id, kind) values (w, c, i, t, 'granted') returning id into e;
  insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id) values (w, c, i, 'granted', t, e);
  begin update consent_events set kind = 'withdrawn' where id = e; assert false, '이력 UPDATE 는 거절돼야 한다';
  exception when sqlstate 'P0001' then null; end;
  begin delete from consent_events where id = e; assert false, '이력 DELETE 는 거절돼야 한다';
  exception when sqlstate 'P0001' then null; end;
  -- 워크스페이스 삭제는 연쇄로 통과한다
  delete from workspaces where id = w;
  assert (select count(*) from consent_events where workspace_id = w) = 0, '연쇄 삭제';
end $$;

-- 왕복: 되돌리고(테이블, 함수, 트리거 제거) 다시 적용한다
drop table consents, consent_events, consent_texts, consent_items;
drop function consent_texts_guard(), consent_events_append_only(), consent_seed_items(uuid);
drop trigger consent_seed on workspaces; drop function consent_seed_on_workspace();
\i supabase/migrations/20261214055000_consent_tables.sql
select 'consent schema ok: ' || count(*) from consent_items;
