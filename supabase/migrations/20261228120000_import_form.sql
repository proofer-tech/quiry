-- 설문 가져오기를 imports 의 'form' 종류로 기록하고 24시간 안에 되돌린다(티켓 38085d15, 요구 f6ef7bb1 번호 12, 21, 23). 계약: docs/import.md. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 예전 cmd_form_import(4개 인자)는 그대로 두어 예전 앱 코드가 그대로 돈다(기록과 이벤트는 예전처럼 앱이 맡는다).
-- 선행: 20261228090000_import_sends.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- import_perm, cmd_import_undo, import_undo_check, imports_kind_check 를 다시 만드는 뒤 마이그레이션은 이 파일의 'form' 갈래를 옮겨 적는다
-- (scripts/test-import-form.sh 가 확인한다).
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌린 뒤):
--   delete from public.imports where kind = 'form';
--   20261228090000 의 import_perm, cmd_import_undo, imports_kind_check 와 20261228030000 의 import_undo_check 를 다시 적용하고,
--   drop trigger forms_import_published on public.forms;
--   drop function public.forms_import_published(), public.import_form_hash(uuid),
--     public.cmd_form_import(uuid, uuid, text, jsonb, uuid, uuid, text, text, jsonb);
--   예전 cmd_form_import(uuid, uuid, text, jsonb) 는 새 앱 배포가 끝난 뒤 다음 마이그레이션에서 지운다.

alter table public.imports drop constraint if exists imports_kind_check;
alter table public.imports add constraint imports_kind_check check (kind in ('contacts', 'conversations', 'form_responses', 'sends', 'form'));

create or replace function public.import_perm(p_kind text) returns text language sql immutable as $$
  select case when p_kind = 'contacts' then 'contact.edit' when p_kind in ('form_responses', 'form') then 'form.manage'
    when p_kind = 'sends' then 'send.write' else 'workspace.settings' end $$;

-- 만들 때와 되돌릴 때 견주는 이름, 질문, 설정의 해시. 상태, 보관, 한도 잠금은 넣지 않는다(보관만 한 것은 고친 것이 아니다).
-- 질문 id 는 저장할 때마다 새로 생겨 넣지 않는다. 값을 바꾸지 않고 저장한 것은 같게 본다(빈 값은 빼고, 알림 설정은 기본값을 채운다).
create or replace function public.import_form_hash(p_form uuid) returns text
language sql stable security definer set search_path = public as $$
  select md5(jsonb_build_object(
    'form', jsonb_strip_nulls(jsonb_build_array(jsonb_build_object(
      'site', f.widget_id, 'title', f.title, 'description', f.description, 'submit_by', f.submit_by, 'done_message', f.done_message,
      'popup_close_seconds', f.popup_close_seconds, 'verify_contact', f.verify_contact, 'one_per_person', f.one_per_person, 'allow_draft', f.allow_draft,
      'notify_mode', f.notify_mode, 'notify_config', '{"enabled": true, "customer_email": false, "customer_sms": false}'::jsonb || f.notify_config,
      'header_source', f.header_source, 'header_name', f.header_name, 'header_icon', f.header_icon))),
    'questions', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'kind', q.kind, 'key', q.key, 'label', q.label, 'required', q.required, 'placeholder', nullif(q.placeholder, ''), 'help_text', nullif(q.help_text, ''),
      'hidden', q.hidden, 'options', q.options, 'max_length', q.max_length, 'display', q.display,
      'max_choices', q.max_choices, 'allow_other', q.allow_other, 'consent', q.consent)) order by q.position, q.key), '[]'::jsonb)
      from form_questions q where q.form_id = f.id)
  )::text)
  from forms f where f.id = p_form
$$;
revoke all on function public.import_form_hash(uuid) from public, anon, authenticated;

-- 한 번이라도 공개했는지 남긴다. 예전 앱 코드와 MCP 처럼 어느 길로 열어도 잡히게 트리거로 둔다
create or replace function public.forms_import_published() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update imports set setup = coalesce(setup, '{}'::jsonb) || '{"published": true}'::jsonb where form_id = new.id and kind = 'form';
  return null;
end $$;
drop trigger if exists forms_import_published on public.forms;
create trigger forms_import_published after update of status on public.forms
  for each row when (new.status = 'open') execute function public.forms_import_published();

-- 새 서명: 만들기는 예전 함수(4개 인자)를 그대로 부르고 같은 트랜잭션에서 imports 기록과 이벤트를 남긴다.
-- p_import: 호출자가 정한 가져오기 id. 같은 id 로 다시 부르면 새로 만들지 않고 처음 결과를 준다. null 이면 DB 가 정한다.
-- p_meta 는 form.created payload 에 합친다(MCP 의 token_id). p_account 와 p_import 에 기본값을 두지 않아 4개 인자 호출과 겹치지 않는다.
create or replace function public.cmd_form_import(p_ws uuid, p_site uuid, p_title text, p_questions jsonb, p_account uuid, p_import uuid,
  p_via text default 'console', p_file text default null, p_meta jsonb default '{}'::jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid := coalesce(p_import, gen_random_uuid()); i imports; r jsonb; v_form uuid; v_n int;
  v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  if not account_has_site_permission(p_account, p_ws, p_site, array[import_perm('form')]) then raise exception 'forbidden:%', import_perm('form'); end if;
  select * into i from imports where id = v_id;
  if found then
    if i.workspace_id <> p_ws or i.kind <> 'form' or i.account_id is distinct from p_account or i.status <> 'applied' then raise exception 'bad_import_id'; end if;
    return jsonb_build_object('form_id', i.form_id, 'count', (i.counts->>'questions')::int, 'import_id', i.id);
  end if;
  r := cmd_form_import(p_ws, p_site, p_title, p_questions);
  v_form := (r->>'form_id')::uuid; v_n := (r->>'count')::int;
  insert into imports (id, workspace_id, kind, file_name, account_id, via, status, counts, applied_at, form_id, setup)
  values (v_id, p_ws, 'form', left(p_file, 200), p_account, p_via, 'applied', jsonb_build_object('forms_created', 1, 'questions', v_n), now(),
    v_form, jsonb_build_object('form_hash', import_form_hash(v_form)));
  perform emit_event(p_ws, 'form.created', 'form', v_form, v_actor,
    jsonb_build_object('form_id', v_form, 'via', 'import', 'import_id', v_id, 'imported', true, 'visibility', 'internal') || coalesce(p_meta, '{}'::jsonb));
  perform emit_event(p_ws, 'import.applied', 'import', v_id, v_actor,
    jsonb_build_object('import_id', v_id, 'kind', 'form', 'via', p_via, 'form_id', v_form, 'questions', v_n, 'visibility', 'internal'));
  return r || jsonb_build_object('import_id', v_id);
end $function$;
revoke all on function public.cmd_form_import(uuid, uuid, text, jsonb, uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_form_import(uuid, uuid, text, jsonb, uuid, uuid, text, text, jsonb) to service_role;

-- 되돌릴 수 있는지(20261228030000 의 정의에 'form' 갈래를 더한다). 미리 보기(cmd_import_undo_preview)도 이 판정을 쓴다.
create or replace function public.import_undo_check(p_account uuid, i imports) returns void
language plpgsql stable security definer set search_path = public as $$
declare f forms;
begin
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  if i.status = 'undone' then raise exception 'import_already_undone'; end if;
  if now() - coalesce(i.applied_at, i.created_at) > interval '24 hours' then raise exception 'import_undo_expired'; end if;
  if i.kind = 'form' then
    select * into f from forms where id = i.form_id;
    if f.id is null then raise exception 'form_not_found'; end if;
    if not account_has_site_permission(p_account, i.workspace_id, f.widget_id, array[import_perm(i.kind)]) then raise exception 'forbidden:%', import_perm(i.kind); end if;
    if exists (select 1 from form_responses where form_id = f.id and not draft) then raise exception 'import_form_has_responses'; end if;
    if coalesce((i.setup->>'published')::boolean, false) or f.status = 'open' then raise exception 'import_form_published'; end if;
    if import_form_hash(f.id) is distinct from i.setup->>'form_hash' then raise exception 'import_form_edited'; end if;
  end if;
  if exists (select 1 from import_undo_events(i)) and not account_has_permission(p_account, i.workspace_id, 'term.write') then
    raise exception 'forbidden:term.write';
  end if;
end $$;

-- 되돌리기: 20261228090000 의 정의에 'form' 갈래만 더한다
create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  i imports; f forms; r record; c contacts; k text; v_remove uuid[]; v_revert uuid[]; v_ids bigint[]; v_memo text; v_add text; p int;
  n_msg int; n_conv int := 0; n_con int := 0; k_conv int := 0; k_con int := 0; n_resp int := 0; n_links int := 0; n_vals int := 0; n_sites int := 0; n_tags int := 0; n_defs int := 0; n_off int := 0; n_void int := 0;
  v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  select * into i from imports where id = p_import for update;
  -- 설문: 판정 전에 설문 행을 잠근다. 그 사이 공개하거나 고치거나 응답이 붙지 않는다
  if i.kind = 'form' then perform 1 from forms where id = i.form_id for update; end if;
  perform import_undo_check(p_account, i);
  if i.kind = 'form' then
    select * into f from forms where id = i.form_id;
    select count(*) into p from form_questions where form_id = f.id;
    delete from forms where id = f.id; -- 질문과 임시 저장 응답은 cascade
    update imports set status = 'undone', undone_at = now() where id = i.id;
    perform emit_event(i.workspace_id, 'form.deleted', 'form', f.id, v_actor,
      jsonb_build_object('form_id', f.id, 'form_name', f.title, 'site_id', f.widget_id, 'import_id', i.id, 'imported', true, 'visibility', 'internal'));
    perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
      jsonb_build_object('import_id', i.id, 'kind', i.kind, 'form_id', f.id, 'questions', p, 'removed_forms', 1, 'visibility', 'internal'));
    return jsonb_build_object('removed_forms', 1, 'questions', p);
  end if;
  if i.kind = 'sends' then
    delete from sends where import_id = i.id and workspace_id = i.workspace_id;
    get diagnostics p = row_count;
    update imports set status = 'undone', undone_at = now() where id = i.id;
    perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
      i.counts || jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_sends', p, 'visibility', 'internal'));
    return jsonb_build_object('removed_sends', p);
  end if;
  -- 새 고객을 잠근 뒤 판정한다. 그 사이 대화나 응답이 붙지 않는다.
  perform 1 from contacts where import_id = i.id for update;
  v_remove := import_undo_remove(i);
  v_revert := import_undo_revert(i);

  -- 동의: 지우지 않고 되돌린 시각을 채운 뒤 남은 이력으로 상태를 다시 계산한다. 약관 항목과 문구는 남긴다.
  select coalesce(array_agg(id), '{}') into v_ids from import_undo_events(i);
  perform set_config('quiry.import_undo', '1', true);
  perform set_config('quiry.consent_cmd', '1', true);
  update consent_events set undone_at = now() where id = any(v_ids);
  get diagnostics n_void = row_count;
  perform set_config('quiry.import_undo', '', true);
  perform set_config('quiry.consent_cmd', '', true);
  -- 고객과 항목마다 한 번 다시 계산하고, 되돌린 이력마다 이벤트를 낸다. 상태를 jsonb 에 쌓으면 건수의 제곱으로 느려진다
  with s as materialized (
    select x.contact_id, x.item_id, coalesce(consent_recompute(i.workspace_id, x.contact_id, x.item_id), 'none') as status
    from (select distinct contact_id, item_id from consent_events where id = any(v_ids)) x
  )
  select count(emit_event(i.workspace_id, 'consent.voided', 'contact', q.contact_id, v_actor,
      jsonb_build_object('item_id', q.item_id, 'event_id', q.id, 'import_id', i.id, 'status', q.status, 'imported', true, 'visibility', 'internal')))
    into p
    from (select e.id, e.contact_id, e.item_id, s.status from consent_events e join s using (contact_id, item_id) where e.id = any(v_ids) order by e.id) q;

  -- 이미 있던 고객: 가져오기가 바꾼 값만, 지금도 그 값일 때 이전 값으로 돌린다. 임시 저장은 값이 비면 트리거가 되돌린다.
  for r in select * from import_changes where import_id = i.id loop
    select * into c from contacts where id = r.contact_id for update;
    if c.id is null or c.import_id = i.id then continue; end if;
    -- 메모: 가져온 뒤 그대로면 이전 값, 사람이 글을 더했으면 덧붙인 부분만 뺀다.
    v_memo := c.memo;
    v_add := r.after->>'memo_added';
    if c.memo is not distinct from r.after->>'memo' then
      v_memo := r.before->>'memo';
    elsif v_add is not null then
      v_memo := E'\n' || replace(coalesce(c.memo, ''), E'\r', '');
      p := position(E'\n' || v_add in v_memo);
      if p > 0 then
        v_memo := substr(v_memo, 1, p - 1) || substr(v_memo, p + length(v_add) + 1);
        v_memo := nullif(case when left(v_memo, 1) = E'\n' then substr(v_memo, 2) else v_memo end, '');
      else
        v_memo := c.memo;
      end if;
    end if;
    update contacts set
      name = case when name is not distinct from r.after->>'name' then r.before->>'name' else name end,
      memo = v_memo,
      external_id = case when external_id is not distinct from r.after->>'external_id' then r.before->>'external_id' else external_id end
    where id = c.id;
    delete from contact_identities where id = any(r.added_identities) and verified_at is null;
    -- 발송 메일 안 받음: 가져오기가 끈 고객만, 지금도 그 시각 그대로일 때 되돌린다
    if r.after->>'mail_off' is not null then
      update contacts set send_mail_off_at = (r.before->>'mail_off')::timestamptz, send_mail_off_via = null
        where id = c.id and send_mail_off_at = (r.after->>'mail_off')::timestamptz;
      if found then n_off := n_off + 1; end if;
    end if;
    -- 필드 값: 지금 값이 가져오기가 쓴 값과 같을 때만 이전 값으로(없었으면 지운다). 사람이 고친 값은 가져온 표시만 뗀다
    for k in select jsonb_object_keys(coalesce(r.after->'fields', '{}'::jsonb)) loop
      if exists (select 1 from contact_field_values where contact_id = c.id and field_id = k::uuid and value = r.after->'fields'->>k) then
        if r.before->'fields'->>k is null then delete from contact_field_values where contact_id = c.id and field_id = k::uuid;
        else update contact_field_values set value = r.before->'fields'->>k, import_id = null, updated_at = now() where contact_id = c.id and field_id = k::uuid;
        end if;
      end if;
    end loop;
    update contact_field_values set import_id = null where contact_id = c.id and import_id = i.id;
  end loop;

  -- 가져오기가 단 태그, 이은 사이트, 쓴 필드 값. 남는 새 고객의 것은 그대로 둔다. 그 다음 아무도 안 쓰는 새 태그와 새 필드
  delete from contact_tag_links where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_links = row_count;
  delete from contact_sites where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_sites = row_count;
  delete from contact_field_values where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_vals = row_count;
  with d as (delete from contact_tags t where t.import_id = i.id and not exists (select 1 from contact_tag_links l where l.tag_id = t.id) returning 1) select count(*) into n_tags from d;
  with d as (delete from contact_field_defs d where d.import_id = i.id and not exists (select 1 from contact_field_values v where v.field_id = d.id) returning 1) select count(*) into n_defs from d;

  delete from form_responses where import_id = i.id;
  get diagnostics n_resp = row_count;
  delete from messages where import_id = i.id;
  get diagnostics n_msg = row_count;
  with d as (delete from conversations v where v.import_id = i.id and not exists (select 1 from messages m where m.conversation_id = v.id) returning 1)
    select count(*) into n_conv from d;
  select count(*) into k_conv from conversations where import_id = i.id;
  delete from contacts where id = any(v_remove);
  get diagnostics n_con = row_count;
  select count(*) into k_con from contacts where import_id = i.id;

  update imports set status = 'undone', undone_at = now() where id = i.id;
  perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg,
      'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv, 'voided_consents', n_void, 'visibility', 'internal',
      'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off)
      || case when i.kind = 'form_responses' then jsonb_build_object('form_id', i.form_id, 'removed_responses', n_resp) else '{}'::jsonb end);
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv,
    'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off, 'voided_consents', n_void);
end $$;
