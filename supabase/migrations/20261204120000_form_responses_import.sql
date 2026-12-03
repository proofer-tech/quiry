-- form_responses 가져오기: 설문 응답을 기존 가져오기(imports) 계획에 실는다. 새 kind 는 'form_responses' 다.
-- 응답에 import_id 를 달아 가져온 것을 표시하고(원래 제출 시각은 submitted_at 에 그대로 둔다), 같은 import_id 로 24시간 안에 되돌린다.
-- 가져온 응답은 대화를 열지 않으므로 conversation_id 가 null 이고, 답장 필터(대화의 마지막 발신자로 판정)에 들어가지 않는다.
-- 이벤트는 contact.created, contact.updated, form.response.created 모두 imported true, import_id, visibility internal 을 달아 알림과 웹훅이 건너뛴다.
-- 연락처 한도(Free 1,000명)는 고객 가져오기와 같다: contacts 삽입 트리거가 1,001번째부터 locked_at 을 단다.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다. 운영 적용은 사람 승인 뒤에 한다.
-- 선행: 20261201070000_data_import.sql, 20261204010000_forms.sql.

alter table public.form_responses add column if not exists import_id uuid references public.imports(id) on delete set null;
create index if not exists form_responses_import_idx on public.form_responses (import_id) where import_id is not null;
alter table public.imports add column if not exists form_id uuid references public.forms(id) on delete set null;
alter table public.imports drop constraint if exists imports_kind_check;
alter table public.imports add constraint imports_kind_check check (kind in ('contacts', 'conversations', 'form_responses'));

-- 시작: 설문 응답은 p_form 이 필요하다. 인자 다섯 개짜리를 지우고 여섯 개 하나로 합친다(이름 인자로 부르는 호출은 그대로 된다).
drop function if exists public.cmd_import_begin(uuid, uuid, text, text, text);
create or replace function public.cmd_import_begin(p_account uuid, p_ws uuid, p_kind text, p_file text, p_via text default 'console', p_form uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_kind not in ('contacts', 'conversations', 'form_responses') then raise exception 'bad_import_kind'; end if;
  if not account_has_permission(p_account, p_ws, import_perm(p_kind)) then raise exception 'forbidden:%', import_perm(p_kind); end if;
  if p_kind = 'form_responses' and not exists (select 1 from forms where id = p_form and workspace_id = p_ws) then raise exception 'form_not_found'; end if;
  insert into imports (workspace_id, kind, file_name, account_id, via, form_id) values (p_ws, p_kind, left(p_file, 200), p_account, p_via, case when p_kind = 'form_responses' then p_form end) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid) to service_role;

-- 조각 반영. 기존 c_new, c_upd, conv 에 응답 작업이 더해진다:
--   {t:"resp", contact(고객 id 또는 ref, 없으면 null), answers:{키:값}, submitted_at}
create or replace function public.cmd_import_chunk(p_account uuid, p_import uuid, p_chunk int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; op jsonb; m jsonb; v_refs jsonb := '{}'::jsonb; v_cid uuid; v_conv uuid; v_msg uuid; v_ident uuid; v_e text;
  v_before contacts; v_added uuid[]; v_fields text[]; v_locked timestamptz;
  n_new int := 0; n_upd int := 0; n_locked int := 0; n_conv int := 0; n_msg int := 0;
  v_last jsonb; v_first timestamptz; v_ev jsonb; v_chunk int; v_widget uuid; f forms; n_resp int := 0; v_resp uuid; v_at timestamptz;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  -- 같은 조각을 다시 보내도(네트워크 재시도) 두 번 반영하지 않는다. 조각은 0번부터 차례로만 받는다.
  v_chunk := coalesce((i.counts->>'chunk')::int, -1);
  if p_chunk = v_chunk then return jsonb_build_object('replay', true); end if;
  if i.status <> 'running' then raise exception 'import_not_running'; end if;
  if p_chunk <> v_chunk + 1 then raise exception 'import_chunk_order'; end if;
  if i.kind = 'form_responses' then
    select * into f from forms where id = i.form_id and workspace_id = i.workspace_id;
    if f.id is null then raise exception 'form_not_found'; end if;
  end if;
  -- 가져온 대화가 붙을 사이트: quiry 앱에 표시하는 사이트(page_slug 가 있는 것) 우선, 그다음 먼저 만든 사이트. 사이트가 없으면 null
  select id into v_widget from widgets where workspace_id = i.workspace_id
    order by (coalesce(show_in_app, false) and page_slug is not null) desc, created_at, id limit 1;
  v_ev := jsonb_build_object('imported', true, 'import_id', i.id, 'visibility', 'internal');

  for op in select * from jsonb_array_elements(p_ops) loop
    if op->>'t' = 'c_new' then
      insert into contacts (workspace_id, name, memo, external_id, import_id)
      values (i.workspace_id, nullif(op->>'name', ''), nullif(op->>'memo', ''), nullif(op->>'external_id', ''), i.id)
      returning id, locked_at into v_cid, v_locked;
      v_refs := v_refs || jsonb_build_object(op->>'ref', v_cid);
      for v_e in select jsonb_array_elements_text(coalesce(op->'emails', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'email', v_e) on conflict do nothing;
      end loop;
      for v_e in select jsonb_array_elements_text(coalesce(op->'phones', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'phone', v_e) on conflict do nothing;
      end loop;
      n_new := n_new + 1;
      if v_locked is not null then n_locked := n_locked + 1; end if;
      perform emit_event(i.workspace_id, 'contact.created', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid) || v_ev);

    elsif op->>'t' = 'c_upd' then
      v_cid := (op->>'id')::uuid;
      select * into v_before from contacts where id = v_cid and workspace_id = i.workspace_id and merged_into is null for update;
      if v_before.id is null then continue; end if; -- 그 사이 병합되었거나 지워진 고객
      v_fields := '{}';
      v_added := '{}';
      update contacts set name = coalesce(nullif(op->>'name', ''), name), memo = coalesce(nullif(op->>'memo', ''), memo),
        external_id = coalesce(nullif(op->>'external_id', ''), external_id) where id = v_cid;
      if nullif(op->>'name', '') is distinct from null then v_fields := array_append(v_fields, 'name'); end if;
      if nullif(op->>'memo', '') is distinct from null then v_fields := array_append(v_fields, 'memo'); end if;
      if nullif(op->>'external_id', '') is distinct from null then v_fields := array_append(v_fields, 'external_id'); end if;
      for v_e in select jsonb_array_elements_text(coalesce(op->'emails', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'email', v_e)
          on conflict do nothing returning id into v_ident;
        if v_ident is not null then v_added := v_added || v_ident; v_ident := null; end if;
      end loop;
      for v_e in select jsonb_array_elements_text(coalesce(op->'phones', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'phone', v_e)
          on conflict do nothing returning id into v_ident;
        if v_ident is not null then v_added := v_added || v_ident; v_ident := null; end if;
      end loop;
      if cardinality(v_added) > 0 then v_fields := array_append(v_fields, 'identities'); end if;
      insert into import_changes (import_id, contact_id, before, after, added_identities)
      select i.id, v_cid,
        jsonb_build_object('name', v_before.name, 'memo', v_before.memo, 'external_id', v_before.external_id),
        jsonb_build_object('name', c.name, 'memo', c.memo, 'external_id', c.external_id), v_added
      from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set after = excluded.after,
        added_identities = import_changes.added_identities || excluded.added_identities; -- 같은 가져오기에서 두 번째로 바뀌면 이전 값은 첫 번째 것을 지킨다
      n_upd := n_upd + 1;
      perform emit_event(i.workspace_id, 'contact.updated', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid, 'fields', to_jsonb(v_fields)) || v_ev);

    elsif op->>'t' = 'resp' then
      -- 설문 응답: 대화는 열지 않는다(conversation_id 는 null 로 둔다). 고객은 앞선 c_new, c_upd 가 만들었거나 이어 둔 고객이며 없을 수도 있다.
      if i.kind <> 'form_responses' then raise exception 'bad_import_op'; end if;
      v_cid := case when nullif(op->>'contact', '') is null then null
        when (op->>'contact') ~ '^[0-9a-f-]{36}$' then (op->>'contact')::uuid else (v_refs->>(op->>'contact'))::uuid end;
      if nullif(op->>'contact', '') is not null and (v_cid is null or not exists (select 1 from contacts where id = v_cid and workspace_id = i.workspace_id)) then raise exception 'import_contact_missing'; end if;
      v_at := (op->>'submitted_at')::timestamptz;
      if v_at is null then raise exception 'import_bad_submitted_at'; end if;
      insert into form_responses (form_id, workspace_id, widget_id, answers, draft, submitted_at, contact_id, contact_verified, import_id)
      values (f.id, f.workspace_id, f.widget_id, coalesce(op->'answers', '{}'::jsonb), false, v_at, v_cid, false, i.id) returning id into v_resp;
      n_resp := n_resp + 1;
      perform emit_event(i.workspace_id, 'form.response.created', 'form_response', v_resp, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('form_id', f.id, 'response_id', v_resp, 'contact_id', v_cid, 'submitted_at', v_at) || v_ev);

    elsif op->>'t' = 'conv' then
      v_cid := case when (op->>'contact') ~ '^[0-9a-f-]{36}$' then (op->>'contact')::uuid else (v_refs->>(op->>'contact'))::uuid end;
      if v_cid is null or not exists (select 1 from contacts where id = v_cid and workspace_id = i.workspace_id) then raise exception 'import_contact_missing'; end if;
      select min((x->>'at')::timestamptz) into v_first from jsonb_array_elements(op->'msgs') x;
      select x into v_last from jsonb_array_elements(op->'msgs') x where x->>'k' = 'message' order by (x->>'at')::timestamptz desc limit 1;
      insert into conversations (workspace_id, widget_id, contact_id, status, created_at, last_message_at, last_message_preview, last_message_sender, import_id)
      values (i.workspace_id, v_widget, v_cid, case when op->>'status' = 'closed' then 'closed' else 'open' end, v_first,
        coalesce((v_last->>'at')::timestamptz, v_first), preview(coalesce(v_last->>'b', '')), v_last->>'s', i.id)
      returning id into v_conv;
      n_conv := n_conv + 1;
      perform emit_event(i.workspace_id, 'conversation.opened', 'conversation', v_conv, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('conversation_id', v_conv, 'contact_id', v_cid, 'widget_id', v_widget) || v_ev);
      for m in select * from jsonb_array_elements(op->'msgs') loop
        insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, sender_account_id, kind, body, created_at, import_id)
        values (i.workspace_id, v_conv, m->>'s', case when m->>'s' = 'contact' then v_cid end,
          case when m->>'s' = 'operator' then nullif(m->>'a', '')::uuid end, m->>'k', m->>'b', (m->>'at')::timestamptz, i.id) returning id into v_msg;
        n_msg := n_msg + 1;
        perform emit_event(i.workspace_id, 'message.created', 'conversation', v_conv, jsonb_build_object('type', m->>'s', 'id', case when m->>'s' = 'contact' then v_cid else nullif(m->>'a', '')::uuid end),
          jsonb_build_object('conversation_id', v_conv, 'contact_id', v_cid, 'message_id', v_msg, 'sender_type', m->>'s', 'kind', m->>'k',
            'preview', preview(m->>'b'), 'created_at', m->>'at') || v_ev);
      end loop;
    end if;
  end loop;

  update imports set counts = jsonb_build_object(
    'contacts_new', coalesce((counts->>'contacts_new')::int, 0) + n_new, 'contacts_updated', coalesce((counts->>'contacts_updated')::int, 0) + n_upd,
    'locked', coalesce((counts->>'locked')::int, 0) + n_locked, 'conversations', coalesce((counts->>'conversations')::int, 0) + n_conv,
    'messages', coalesce((counts->>'messages')::int, 0) + n_msg, 'responses', coalesce((counts->>'responses')::int, 0) + n_resp, 'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'messages', n_msg, 'responses', n_resp);
end $$;

create or replace function public.cmd_import_finish(p_account uuid, p_import uuid, p_skipped int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i imports;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if i.status <> 'running' then raise exception 'import_not_running'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  update imports set status = 'applied', applied_at = now(), counts = counts || jsonb_build_object('skipped', greatest(p_skipped, 0)) where id = i.id returning * into i;
  perform emit_event(i.workspace_id, 'import.applied', 'import', i.id, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'via', i.via, 'visibility', 'internal') || case when i.form_id is null then '{}'::jsonb else jsonb_build_object('form_id', i.form_id) end || (i.counts - 'chunk'));
  return i.counts - 'chunk';
end $$;

create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; r record; c contacts; n_msg int; n_conv int := 0; n_con int := 0; n_rev int := 0; k_conv int := 0; k_con int := 0; n_resp int := 0;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  if i.status = 'undone' then raise exception 'import_already_undone'; end if;
  if now() - coalesce(i.applied_at, i.created_at) > interval '24 hours' then raise exception 'import_undo_expired'; end if;

  for r in select * from import_changes where import_id = i.id loop
    select * into c from contacts where id = r.contact_id for update;
    if c.id is null or c.import_id = i.id then continue; end if;
    update contacts set
      name = case when name is not distinct from r.after->>'name' then r.before->>'name' else name end,
      memo = case when memo is not distinct from r.after->>'memo' then r.before->>'memo' else memo end,
      external_id = case when external_id is not distinct from r.after->>'external_id' then r.before->>'external_id' else external_id end
    where id = c.id;
    delete from contact_identities where id = any(r.added_identities) and verified_at is null;
    n_rev := n_rev + 1;
  end loop;

  delete from form_responses where import_id = i.id;
  get diagnostics n_resp = row_count;
  delete from messages where import_id = i.id;
  get diagnostics n_msg = row_count;
  with d as (delete from conversations v where v.import_id = i.id and not exists (select 1 from messages m where m.conversation_id = v.id) returning 1)
    select count(*) into n_conv from d;
  select count(*) into k_conv from conversations where import_id = i.id;
  with d as (delete from contacts x where x.import_id = i.id and x.merged_into is null
      and not exists (select 1 from conversations v where v.contact_id = x.id)
      and not exists (select 1 from contacts y where y.merged_into = x.id)
      and not exists (select 1 from devices dv where dv.contact_id = x.id) returning 1)
    select count(*) into n_con from d;
  select count(*) into k_con from contacts where import_id = i.id;

  update imports set status = 'undone', undone_at = now() where id = i.id;
  perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg,
      'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv, 'visibility', 'internal')
      || case when i.kind = 'form_responses' then jsonb_build_object('form_id', i.form_id, 'removed_responses', n_resp) else '{}'::jsonb end);
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv);
end $$;

-- 가져온 응답에서 대화 열기: 응답에 고객이 있고 대화가 아직 없을 때만 연다. 대화는 사람이 연 것이라 import_id 를 달지 않아 되돌리기가 지우지 않는다.
-- conversation.opened 는 started_via form, form_id, response_id 를 싣고 imported true 라 알림은 가지 않는다.
create or replace function public.cmd_form_response_open(p_account uuid, p_response uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r form_responses; f forms; v_conv uuid; v_msg uuid; v_body text;
begin
  select * into r from form_responses where id = p_response for update;
  if r.id is null or r.import_id is null then raise exception 'response_not_found'; end if;
  if not account_has_permission(p_account, r.workspace_id, 'conversation.reply') then raise exception 'forbidden:conversation.reply'; end if;
  if r.contact_id is null then raise exception 'response_no_contact'; end if;
  if r.conversation_id is not null then return jsonb_build_object('conversation_id', r.conversation_id, 'already', true); end if;
  select * into f from forms where id = r.form_id;
  v_body := left(coalesce(f.title, ''), 8000);
  insert into conversations (workspace_id, widget_id, contact_id, form_id, status, created_at, last_message_at, last_message_preview, last_message_sender, operator_unread_count, contact_unread_count)
  values (r.workspace_id, r.widget_id, r.contact_id, r.form_id, 'open', r.submitted_at, r.submitted_at, preview(v_body), 'contact', 0, 0) returning id into v_conv;
  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body, created_at)
  values (r.workspace_id, v_conv, 'contact', r.contact_id, v_body, r.submitted_at) returning id into v_msg;
  update form_responses set conversation_id = v_conv where id = r.id;
  perform emit_event(r.workspace_id, 'conversation.opened', 'conversation', v_conv, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('conversation_id', v_conv, 'contact_id', r.contact_id, 'widget_id', r.widget_id, 'started_via', 'form', 'form_id', r.form_id, 'response_id', r.id,
      'imported', true, 'import_id', r.import_id, 'visibility', 'internal'));
  return jsonb_build_object('conversation_id', v_conv, 'message_id', v_msg);
end $$;
revoke all on function public.cmd_form_response_open(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_form_response_open(uuid, uuid) to service_role;
