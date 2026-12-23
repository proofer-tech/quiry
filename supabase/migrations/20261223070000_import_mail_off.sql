-- 고객 가져오기에 발송 메일 받기 열(send_mail, send_mail_off_at). 스티비 같은 곳에서 수신거부한 사람을 옮길 때 발송 메일이 다시 가지 않게 한다.
-- 선행: 20261216020000_consent_import.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- c_new, c_upd 작업의 선택 키 mail_off: {at: 메일 끈 시각 또는 null(반영 시각)}. contacts.send_mail_off_at 이 비어 있을 때만 채운다(끈 메일은 다시 켜지 않는다).
-- 되돌리기(cmd_import_undo): import_changes.after.mail_off 를 가진 고객의 send_mail_off_at 을 가져오기 전 값으로 돌린다. 새 고객은 되돌리기가 지우거나(대화 없음) 그대로 둔다.
-- 되돌리기 SQL: 20261216020000 의 import_apply_extras, 20261206040000 의 import_extras_events, cmd_import_chunk, cmd_import_undo 정의로 다시 create or replace 한다.

create or replace function public.import_apply_extras(p_import uuid, p_account uuid, p_cid uuid, op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; n text; k text; v text; tg jsonb; tid uuid; d contact_field_defs; v_old text; w uuid;
  v_tags jsonb := '[]'::jsonb; v_changes jsonb := '[]'::jsonb; v_fb jsonb := '{}'::jsonb; v_fa jsonb := '{}'::jsonb; v_sites int := 0; c jsonb; v_text uuid; v_off timestamptz;
begin
  select * into i from imports where id = p_import;
  for n in select btrim(x) from jsonb_array_elements_text(coalesce(op->'tags', '[]'::jsonb)) x loop
    if n = '' or char_length(n) > 40 then continue; end if;
    tg := contact_tag_ensure(p_account, i.workspace_id, n);
    tid := (tg->>'id')::uuid;
    if (tg->>'created')::boolean then update contact_tags set import_id = i.id where id = tid; end if;
    insert into contact_tag_links (contact_id, tag_id, workspace_id, import_id) values (p_cid, tid, i.workspace_id, i.id) on conflict do nothing;
    if found then v_tags := v_tags || jsonb_build_object('id', tid, 'name', tg->>'name'); end if;
  end loop;

  for k, v in select key, btrim(value #>> '{}') from jsonb_each(coalesce(op->'fields', '{}'::jsonb)) loop
    if coalesce(v, '') = '' then continue; end if;
    if k like 'n:%' then
      n := btrim(substr(k, 3));
      if n = '' or char_length(n) > 40 then continue; end if;
      select * into d from contact_field_defs where workspace_id = i.workspace_id and lower(name) = lower(n) and deleted_at is null;
      if not found then
        perform pg_advisory_xact_lock(hashtext('contact_field:' || i.workspace_id::text));
        select * into d from contact_field_defs where workspace_id = i.workspace_id and lower(name) = lower(n) and deleted_at is null;
        if not found then
          insert into contact_field_defs (workspace_id, name, kind, position, import_id)
          values (i.workspace_id, n, 'text', coalesce((select max(position) + 1 from contact_field_defs where workspace_id = i.workspace_id and deleted_at is null), 0), i.id)
          returning * into d;
          perform emit_event(i.workspace_id, 'contact_field.created', 'workspace', i.workspace_id, jsonb_build_object('type','operator','id',p_account),
            jsonb_build_object('field_id', d.id, 'name', d.name, 'kind', d.kind, 'visibility', 'internal', 'imported', true, 'import_id', i.id));
        end if;
      end if;
    else
      if k !~ '^[0-9a-f-]{36}$' then continue; end if;
      select * into d from contact_field_defs where id = k::uuid and workspace_id = i.workspace_id and deleted_at is null;
      if not found then continue; end if;
    end if;
    if not contact_field_valid(d.kind, d.options, v) then continue; end if;
    select value into v_old from contact_field_values where contact_id = p_cid and field_id = d.id;
    if v_old is not distinct from v then continue; end if;
    insert into contact_field_values (contact_id, field_id, workspace_id, value, import_id) values (p_cid, d.id, i.workspace_id, v, i.id)
    on conflict (contact_id, field_id) do update set value = excluded.value, updated_at = now(), import_id = excluded.import_id;
    v_changes := v_changes || jsonb_build_object('field_id', d.id, 'name', d.name, 'before', v_old, 'after', v);
    v_fb := v_fb || jsonb_build_object(d.id::text, v_old);
    v_fa := v_fa || jsonb_build_object(d.id::text, v);
  end loop;

  for w in select (jsonb_array_elements_text(coalesce(op->'sites', '[]'::jsonb)))::uuid loop
    if not exists (select 1 from widgets where id = w and workspace_id = i.workspace_id) then continue; end if;
    insert into contact_sites (contact_id, widget_id, workspace_id, import_id) values (p_cid, w, i.workspace_id, i.id) on conflict do nothing;
    if found then v_sites := v_sites + 1; end if;
  end loop;
  -- 과거 동의 이관: 항목은 이 워크스페이스 것이어야 하고 문구는 그 항목 것이어야 한다. 미래 시각은 앱이 줄 단계에서 거르고 DB 도 거절한다
  for c in select * from jsonb_array_elements(coalesce(op->'consents', '[]'::jsonb)) loop
    v_text := nullif(c->>'text_id', '')::uuid;
    perform cmd_consent(i.workspace_id, p_account, case when c->>'kind' = 'withdrawn' then 'withdraw' else 'grant' end,
      jsonb_build_object('contact_id', p_cid, 'item_id', c->>'item_id', 'text_id', v_text, 'source', 'import', 'occurred_at', c->>'at',
        'meta', jsonb_build_object('imported', true, 'import_id', i.id)));
  end loop;
  -- 발송 메일 안 받음: 안 받음 줄만 끈다. 이미 끈 고객은 그대로 두므로(시각도 안 바꾼다) 가져오기가 끈 메일을 다시 켜는 일은 없다
  if jsonb_typeof(op->'mail_off') = 'object' then
    update contacts set send_mail_off_at = coalesce(nullif(op->'mail_off'->>'at', '')::timestamptz, now())
      where id = p_cid and send_mail_off_at is null returning send_mail_off_at into v_off;
  end if;
  return jsonb_build_object('mail_off', to_jsonb(v_off), 'tags', v_tags, 'changes', v_changes, 'fbefore', v_fb, 'fafter', v_fa, 'sites', v_sites);
end $$;

create or replace function public.import_extras_events(p_ws uuid, p_account uuid, p_cid uuid, x jsonb, p_ev jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  if jsonb_array_length(x->'tags') > 0 then
    perform emit_event(p_ws, 'contact.tags_changed', 'contact', p_cid, v_actor,
      jsonb_build_object('contact_id', p_cid, 'added', x->'tags', 'removed', '[]'::jsonb) || p_ev);
  end if;
  if jsonb_array_length(x->'changes') > 0 then
    perform emit_event(p_ws, 'contact.fields_changed', 'contact', p_cid, v_actor, jsonb_build_object('contact_id', p_cid, 'changes', x->'changes') || p_ev);
  end if;
  if jsonb_typeof(x->'mail_off') = 'string' then
    perform emit_event(p_ws, 'contact.send_pref_changed', 'contact', p_cid, v_actor,
      jsonb_build_object('contact_id', p_cid, 'channel', 'mail', 'off', true, 'via', 'import') || p_ev);
  end if;
end $$;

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
    'messages', coalesce((counts->>'messages')::int, 0) + n_msg, 'responses', coalesce((counts->>'responses')::int, 0) + n_resp,
    'tags_linked', coalesce((counts->>'tags_linked')::int, 0) + n_tags, 'field_values', coalesce((counts->>'field_values')::int, 0) + n_fields,
    'sites_linked', coalesce((counts->>'sites_linked')::int, 0) + n_sites, 'mail_off', coalesce((counts->>'mail_off')::int, 0) + n_off,
    'tags_created', (select count(*) from contact_tags where import_id = i.id), 'fields_created', (select count(*) from contact_field_defs where import_id = i.id),
    'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'messages', n_msg, 'responses', n_resp, 'tags_linked', n_tags, 'field_values', n_fields, 'sites_linked', n_sites, 'mail_off', n_off);
end $$;

create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; r record; c contacts; n_msg int; n_conv int := 0; n_con int := 0; n_rev int := 0; k_conv int := 0; k_con int := 0; n_resp int := 0; k text; n_links int := 0; n_vals int := 0; n_sites int := 0; n_tags int := 0; n_defs int := 0; n_off int := 0;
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
    -- 발송 메일 안 받음: 가져오기가 끈 고객만, 지금도 그 시각 그대로일 때 가져오기 전 값(끄지 않은 상태)으로 돌린다. 그 뒤 다시 켜거나 끈 고객은 건드리지 않는다
    if r.after->>'mail_off' is not null then
      update contacts set send_mail_off_at = (r.before->>'mail_off')::timestamptz, send_mail_off_via = null
        where id = c.id and send_mail_off_at = (r.after->>'mail_off')::timestamptz;
      if found then n_off := n_off + 1; end if;
    end if;
    -- 필드 값: 지금 값이 가져오기가 쓴 값과 같을 때만 이전 값으로(없었으면 지운다). 그 뒤 사람이 고친 값은 그대로 두고 가져온 표시만 뗀다
    for k in select jsonb_object_keys(coalesce(r.after->'fields', '{}'::jsonb)) loop
      if exists (select 1 from contact_field_values where contact_id = c.id and field_id = k::uuid and value = r.after->'fields'->>k) then
        if r.before->'fields'->>k is null then delete from contact_field_values where contact_id = c.id and field_id = k::uuid;
        else update contact_field_values set value = r.before->'fields'->>k, import_id = null, updated_at = now() where contact_id = c.id and field_id = k::uuid;
        end if;
      end if;
    end loop;
    update contact_field_values set import_id = null where contact_id = c.id and import_id = i.id;
    n_rev := n_rev + 1;
  end loop;

  -- 가져오기가 단 태그 연결, 잇은 사이트, 새 고객에 쓴 필드 값, 그 다음 아무도 안 쓰는 새 태그와 새 필드
  delete from contact_tag_links where import_id = i.id;
  get diagnostics n_links = row_count;
  delete from contact_sites where import_id = i.id;
  get diagnostics n_sites = row_count;
  delete from contact_field_values where import_id = i.id;
  get diagnostics n_vals = row_count;
  with d as (delete from contact_tags t where t.import_id = i.id and not exists (select 1 from contact_tag_links l where l.tag_id = t.id) returning 1) select count(*) into n_tags from d;
  with d as (delete from contact_field_defs f where f.import_id = i.id and not exists (select 1 from contact_field_values v where v.field_id = f.id) returning 1) select count(*) into n_defs from d;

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
      'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv, 'visibility', 'internal',
      'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off)
      || case when i.kind = 'form_responses' then jsonb_build_object('form_id', i.form_id, 'removed_responses', n_resp) else '{}'::jsonb end);
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv,
    'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off);
end $$;

revoke all on function public.import_apply_extras(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.import_extras_events(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.import_apply_extras(uuid, uuid, uuid, jsonb) to service_role;
grant execute on function public.import_extras_events(uuid, uuid, uuid, jsonb, jsonb) to service_role;
