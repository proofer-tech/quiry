-- 대화 가져오기가 'column reference "x" is ambiguous' 로 항상 실패하던 것을 고친다.
-- cmd_import_chunk 의 변수 x(jsonb) 와 대화 메시지 별칭 x 가 겹쳤다. 별칭만 e 로 바꾸고 나머지는 20261223070000 의 정의와 같다.
-- 선행: 20261223070000_import_mail_off.sql.
-- 되돌리기: 20261223070000 의 cmd_import_chunk 정의로 다시 create or replace 한다(대화 가져오기가 다시 실패한다).

create or replace function public.cmd_import_chunk(p_account uuid, p_import uuid, p_chunk int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; op jsonb; m jsonb; v_refs jsonb := '{}'::jsonb; v_cid uuid; v_conv uuid; v_msg uuid; v_ident uuid; v_e text;
  v_before contacts; v_added uuid[]; v_fields text[]; v_locked timestamptz;
  n_new int := 0; n_upd int := 0; n_locked int := 0; n_conv int := 0; n_msg int := 0;
  v_last jsonb; v_first timestamptz; v_ev jsonb; v_chunk int; v_widget uuid; f forms; n_resp int := 0; v_resp uuid; v_at timestamptz;
  x jsonb; n_tags int := 0; n_fields int := 0; n_sites int := 0; n_off int := 0;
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
      x := import_apply_extras(p_import, p_account, v_cid, op);
      n_tags := n_tags + jsonb_array_length(x->'tags'); n_fields := n_fields + jsonb_array_length(x->'changes'); n_sites := n_sites + (x->>'sites')::int; n_off := n_off + case when jsonb_typeof(x->'mail_off') = 'string' then 1 else 0 end;
      perform emit_event(i.workspace_id, 'contact.created', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid) || v_ev);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);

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
      x := import_apply_extras(p_import, p_account, v_cid, op);
      n_tags := n_tags + jsonb_array_length(x->'tags'); n_fields := n_fields + jsonb_array_length(x->'changes'); n_sites := n_sites + (x->>'sites')::int; n_off := n_off + case when jsonb_typeof(x->'mail_off') = 'string' then 1 else 0 end;
      if jsonb_array_length(x->'tags') > 0 then v_fields := array_append(v_fields, 'tags'); end if;
      if jsonb_array_length(x->'changes') > 0 then v_fields := array_append(v_fields, 'custom_fields'); end if;
      if (x->>'sites')::int > 0 then v_fields := array_append(v_fields, 'sites'); end if;
      if jsonb_typeof(x->'mail_off') = 'string' then v_fields := array_append(v_fields, 'send_mail'); end if;
      -- fields 키: 필드 값 되돌리기용 {필드 id: 값}. 같은 가져오기에서 두 번째로 바뀌면 이전 값은 첫 번째 것을 지키고 이후 값은 마지막 것을 쓴다
      insert into import_changes (import_id, contact_id, before, after, added_identities)
      select i.id, v_cid,
        jsonb_build_object('name', v_before.name, 'memo', v_before.memo, 'external_id', v_before.external_id, 'fields', x->'fbefore', 'mail_off', null),
        jsonb_build_object('name', c.name, 'memo', c.memo, 'external_id', c.external_id, 'fields', x->'fafter', 'mail_off', x->'mail_off'), v_added
      from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set
        before = import_changes.before || jsonb_build_object('fields', (excluded.before->'fields') || coalesce(import_changes.before->'fields', '{}'::jsonb)),
        after = excluded.after || jsonb_build_object('fields', coalesce(import_changes.after->'fields', '{}'::jsonb) || (excluded.after->'fields'), 'mail_off', coalesce(excluded.after->'mail_off', import_changes.after->'mail_off')),
        added_identities = import_changes.added_identities || excluded.added_identities;
      n_upd := n_upd + 1;
      perform emit_event(i.workspace_id, 'contact.updated', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid, 'fields', to_jsonb(v_fields)) || v_ev
        || case when jsonb_array_length(x->'tags') + jsonb_array_length(x->'changes') > 0 then contact_tag_field_snapshot(v_cid) else '{}'::jsonb end);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);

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
      select min((e->>'at')::timestamptz) into v_first from jsonb_array_elements(op->'msgs') e;
      select e into v_last from jsonb_array_elements(op->'msgs') e where e->>'k' = 'message' order by (e->>'at')::timestamptz desc limit 1;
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
    'messages', coalesce((counts->>'messages')::int, 0) + n_msg, 'responses', coalesce((counts->>'responses')::int, 0) + n_resp,
    'tags_linked', coalesce((counts->>'tags_linked')::int, 0) + n_tags, 'field_values', coalesce((counts->>'field_values')::int, 0) + n_fields,
    'sites_linked', coalesce((counts->>'sites_linked')::int, 0) + n_sites, 'mail_off', coalesce((counts->>'mail_off')::int, 0) + n_off,
    'tags_created', (select count(*) from contact_tags where import_id = i.id), 'fields_created', (select count(*) from contact_field_defs where import_id = i.id),
    'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'messages', n_msg, 'responses', n_resp, 'tags_linked', n_tags, 'field_values', n_fields, 'sites_linked', n_sites, 'mail_off', n_off);
end $$;

revoke all on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) to service_role;
