-- 지난 발송 가져오기(20261228090000) 시험. 실행: sh scripts/test-import-sends.sh (스키마 스텁은 test-import-undo.sql 의 것)
\i supabase/migrations/20261214090000_send_purpose.sql
\i supabase/migrations/20261214110000_send_ad_ack.sql
\i supabase/migrations/20261228090000_import_sends.sql
\i supabase/migrations/20261228090000_import_sends.sql

create table no_send (account_id uuid);
create or replace function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$
  select not (k = 'send.write' and exists (select 1 from no_send where account_id = a)) $$;

do $$
declare
  w uuid; a uuid; nb uuid; r jsonb; r2 jsonb; imp uuid; imp2 uuid; tok uuid := gen_random_uuid(); bad text; real_id uuid; sid uuid; n int; t0 timestamptz;
  today date := (now() at time zone 'Asia/Seoul')::date;
  rows jsonb;
begin
  insert into accounts default values returning id into a;
  insert into accounts default values returning id into nb;
  insert into no_send values (nb);
  insert into workspaces (settings) values ('{}') returning id into w;
  assert import_perm('sends') = 'send.write' and import_perm('contacts') = 'contact.edit' and import_perm('form_responses') = 'form.manage'
    and import_perm('conversations') = 'workspace.settings', '권한 갈래';
  -- 같은 제목의 진짜 발송은 "이미 있음"에 세지 않는다
  insert into sends (workspace_id, status, subject, sent_at) values (w, 'sent', '소식', '2026-03-01 09:00+09') returning id into real_id;

  rows := jsonb_build_array(
    jsonb_build_object('subject', '소식', 'date', '2026-03-01', 'recipients', 1200, 'open_rate', 44.4, 'click_rate', 0.5),
    jsonb_build_object('subject', '소식', 'date', '2026-03-01'),
    jsonb_build_object('subject', '시각 있음', 'date', '2026-03-02', 'time', '09:30', 'recipients', null, 'open_rate', null, 'click_rate', null),
    jsonb_build_object('subject', '오늘', 'date', today),
    jsonb_build_object('subject', repeat('가', 250), 'date', '2025-12-31'));

  begin perform cmd_import_sends(nb, w, 'a.csv', rows); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'forbidden:send.write', bad;
  begin perform cmd_import_sends(a, w, 'a.csv', jsonb_build_array(jsonb_build_object('subject', '내일', 'date', today + 1))); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'bad_import_row', bad;

  t0 := now();
  r := cmd_import_sends(a, w, 'a.csv', rows, 3, 'console', tok);
  imp := (r->>'import_id')::uuid;
  assert r->>'sends_created' = '5' and r->>'sends_existing' = '0' and r->>'skipped' = '3', r::text;
  assert (select kind = 'sends' and status = 'applied' and applied_at is not null and counts->>'sends_created' = '5' from imports where id = imp), '기록';
  assert (select count(*) from sends where import_id = imp and status = 'sent' and scheduled_at is null and ad_ack is null and group_kind is null
    and recipient_count = 0 and blocks = '[]' and created_by = a) = 5, '빈 열';
  assert not exists (select 1 from send_recipients), '받는 사람 줄';
  assert (select count(*) from sends where import_id = imp and sent_at = '2026-03-01 12:00+09' and subject = '소식') = 2, '정오, 한 파일의 같은 줄';
  assert (select imported_recipients = 1200 and imported_open_rate = 44.4 and imported_click_rate = 0.5 from sends where import_id = imp and imported_recipients is not null), '수치';
  assert (select sent_at from sends where import_id = imp and subject = '시각 있음') = '2026-03-02 09:30+09', '시각';
  assert (select sent_at from sends where import_id = imp and subject = '오늘') = least((today + time '12:00') at time zone 'Asia/Seoul', t0), '오늘';
  assert (select char_length(subject) from sends where import_id = imp and subject like '가%') = 200, '제목 200자';
  assert (select count(*) from events where type = 'send.imported' and aggregate_type = 'send' and payload->>'import_id' = imp::text
    and payload->>'imported' = 'true' and payload->>'visibility' = 'internal' and payload ? 'sent_at' and payload->>'send_id' = aggregate_id::text) = 5, 'send.imported';
  assert (select payload->>'kind' = 'sends' and payload->>'sends_created' = '5' and payload->>'sends_existing' = '0' and payload->>'skipped' = '3'
    from events where type = 'import.applied' and aggregate_id = imp), 'import.applied';

  -- 다시 보낸 요청(같은 토큰)은 처음 결과를, 같은 파일을 다시 올리면 모두 이미 있음
  r2 := cmd_import_sends(a, w, 'a.csv', rows, 3, 'console', tok);
  assert r2 = r, r2::text;
  r2 := cmd_import_sends(a, w, 'a.csv', rows);
  assert r2->>'sends_created' = '0' and r2->>'sends_existing' = '5' and r2->>'import_id' is null, r2::text;
  assert (select count(*) from imports where workspace_id = w) = 1, '빈 기록은 남기지 않는다';
  -- 같은 줄이 더 많으면 늘어난 만큼만
  r2 := cmd_import_sends(a, w, 'b.csv', rows || jsonb_build_array(rows->0, rows->0));
  imp2 := (r2->>'import_id')::uuid;
  assert r2->>'sends_created' = '2' and r2->>'sends_existing' = '5', r2::text;

  -- 본문 없는 발송은 복사하거나 테스트로 보낼 수 없다
  select id into sid from sends where import_id = imp limit 1;
  begin perform cmd_send_create(w, '{}', '', '[]', sid); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'send_imported', bad;
  begin perform cmd_send_test_sent(w, sid); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'send_imported', bad;
  perform cmd_send_create(w, '{}', '', '[]', real_id);
  perform cmd_send_test_sent(w, real_id);
  assert (select test_sent_at is not null from sends where id = real_id), '진짜 발송의 테스트 기록';

  -- 되돌리기: 그 가져오기의 발송만. 24시간이 지나면 거절
  begin perform cmd_import_undo(nb, imp2); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'forbidden:send.write', bad;
  r2 := cmd_import_undo(a, imp2);
  assert r2 = '{"removed_sends": 2}', r2::text;
  assert (select count(*) from sends where import_id = imp) = 5 and exists (select 1 from sends where id = real_id), '다른 발송은 남는다';
  assert (select payload->>'kind' = 'sends' and payload->>'sends_created' = '2' and payload->>'sends_existing' = '5' and payload->>'skipped' = '0'
    from events where type = 'import.undone' and aggregate_id = imp2), 'import.undone';
  update imports set applied_at = now() - interval '25 hours' where id = imp;
  begin perform cmd_import_undo(a, imp); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'import_undo_expired', bad;
  update imports set applied_at = now() where id = imp;
  perform cmd_import_undo(a, imp);
  assert not exists (select 1 from sends where import_id is not null), '되돌림';
  r2 := cmd_import_sends(a, w, 'a.csv', rows, 0, 'mcp', tok);
  assert r2->>'sends_created' = '5' and r2->>'import_id' <> imp::text, '되돌린 뒤 다시 가져온다';

  -- 5,000줄: 반영과 되돌리기의 시간
  select jsonb_agg(jsonb_build_object('subject', 'n' || g, 'date', '2025-01-01')) into rows from generate_series(1, 5000) g;
  t0 := clock_timestamp();
  r2 := cmd_import_sends(a, w, 'big.csv', rows);
  perform cmd_import_undo(a, (r2->>'import_id')::uuid);
  raise notice '5000 rows apply+undo %', clock_timestamp() - t0;

  -- 워크스페이스를 지우면 가져온 발송도 지워진다
  delete from workspaces where id = w;
  assert not exists (select 1 from sends where workspace_id = w) and not exists (select 1 from imports where workspace_id = w), '워크스페이스 삭제';

  -- 동시성 시험용
  insert into workspaces (id, settings) values ('00000000-0000-0000-0000-0000000000aa', '{}');
  insert into accounts (id) values ('00000000-0000-0000-0000-0000000000bb');
  raise notice 'import sends ok';
end $$;
