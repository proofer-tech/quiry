-- 설문 가져오기(20261228120000) 시험: 기록, 다시 부르기, 되돌리기의 네 거절, 보관, 24시간, 이벤트, 예전 서명. 실행: sh scripts/test-import-form.sh
-- 마이그레이션은 test-import-undo.sql 의 스키마 구간이 적용했다. 다시 적용해도 되는지 본다
\i supabase/migrations/20261228120000_import_form.sql

insert into workspaces (id) values ('00000000-0000-0000-0000-0000000000aa');
insert into accounts (id) values ('00000000-0000-0000-0000-0000000000bb');
insert into widgets (id, workspace_id) values ('00000000-0000-0000-0000-0000000000cc', '00000000-0000-0000-0000-0000000000aa');

create function mk(p_import uuid default null) returns jsonb language sql as $$
  select cmd_form_import('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000cc', '설문',
    '[{"key":"name","kind":"name","label":"이름"},{"key":"q2","kind":"short_text","label":"회사"}]',
    '00000000-0000-0000-0000-0000000000bb', p_import, 'console', 'q.csv')
$$;
create function undo(r jsonb) returns text language plpgsql as $$
begin
  perform cmd_import_undo('00000000-0000-0000-0000-0000000000bb', (r->>'import_id')::uuid);
  return 'ok';
exception when others then return sqlerrm;
end $$;
create function eq(label text, got text, want text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: % (기대 %)', label, got, want; end if; end $$;

do $$
declare r jsonb; r2 jsonb; f uuid; n int; t text;
begin
  -- 예전 서명: 기록과 이벤트 없이 만든다
  r := cmd_form_import('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000cc', '예전', '[]');
  perform eq('예전 서명', (select count(*) from forms)::text || (select count(*) from imports)::text || (select count(*) from events)::text, '100');

  -- 기록, 이벤트, 같은 id 로 다시 부르기
  r := mk('00000000-0000-0000-0000-00000000000a');
  r2 := mk('00000000-0000-0000-0000-00000000000a');
  f := (r->>'form_id')::uuid;
  perform eq('다시 부르기', r2::text, r::text);
  perform eq('기록', (select kind || status || (counts->>'questions') || (setup ? 'form_hash')::text from imports where id = (r->>'import_id')::uuid), 'formapplied2true');
  perform eq('만들기 이벤트', (select string_agg(type || ':' || coalesce(payload->>'imported', '-') || ':' || coalesce(payload->>'kind', '-'), ' ' order by id) from events), 'form.created:true:- import.applied:-:form');
  -- 그대로 저장(질문을 지우고 다시 넣는다)과 보관은 고친 것이 아니다
  update forms set notify_config = '{"enabled":true,"customer_email":false,"customer_sms":false}', status = 'archived' where id = f;
  create temp table keep as select * from form_questions where form_id = f;
  delete from form_questions where form_id = f;
  insert into form_questions select gen_random_uuid(), form_id, position, kind, key, label, required, '', help_text, hidden, options, max_length, display, max_choices, allow_other, consent from keep;
  perform eq('보관', undo(r), 'ok');
  perform eq('지워짐', (select count(*) from forms where id = f)::text || (select count(*) from form_questions where form_id = f)::text, '00');
  perform eq('지움 이벤트', (select payload->>'imported' from events where type = 'form.deleted'), 'true');
  perform eq('되돌림 이벤트', (select (payload->>'kind') || (payload->>'form_id' = f::text)::text || (payload->>'questions') from events where type = 'import.undone'), 'formtrue2');
  perform eq('두 번', undo(r), 'import_already_undone');

  r := mk(); f := (r->>'form_id')::uuid;
  insert into form_responses (form_id, draft, submitted_at) values (f, false, now());
  perform eq('응답', undo(r), 'import_form_has_responses');

  r := mk(); f := (r->>'form_id')::uuid;
  update forms set status = 'open' where id = f;
  update forms set status = 'closed' where id = f;
  perform eq('공개한 적', undo(r), 'import_form_published');

  foreach t in array array['update forms set title = ''새 이름'' where id = $1', 'update forms set done_message = ''고마워요'' where id = $1',
    'update form_questions set label = ''다른 질문'' where form_id = $1 and key = ''q2''', 'delete from form_questions where form_id = $1 and key = ''q2'''] loop
    r := mk(); execute t using (r->>'form_id')::uuid;
    perform eq('고침 ' || t, undo(r), 'import_form_edited');
  end loop;

  r := mk();
  update imports set applied_at = now() - interval '25 hours' where id = (r->>'import_id')::uuid;
  perform eq('24시간', undo(r), 'import_undo_expired');

  r := mk(); delete from forms where id = (r->>'form_id')::uuid;
  perform eq('이미 지운 설문', undo(r), 'form_not_found');

  perform eq('권한 키', import_perm('form') || ' ' || import_perm('sends') || ' ' || import_perm('conversations'), 'form.manage send.write workspace.settings');
  -- 설문이 아닌 종류의 되돌리기도 돈다(변수 f 와 같은 별칭을 쓰면 record "f" has no field 로 실패했다)
  insert into imports (id, workspace_id, account_id, kind, status, applied_at) values ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000bb', 'form_responses', 'applied', now());
  perform eq('응답 되돌리기', undo(jsonb_build_object('import_id', '00000000-0000-0000-0000-00000000000f')), 'ok');

  raise notice 'import form ok';
end $$;
