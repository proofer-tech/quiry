-- 가져오기 DB 2(티켓 65ee31ba, 요구 a1a7919e 번호 11, 19, 20, 22, 24, 25, 26, 29, 33, 34). 계약: docs/import.md 1절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 새 인자는 모두 기본값이 있어 예전 앱 코드는 그대로 돈다.
--   단, 동의가 든 작업은 이제 term.write 가 없으면 거절한다.
-- 선행: 20261227000000_import_chunk_alias.sql, 20261228010000_import_consent_ledger.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌린 뒤):
--   1) drop function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int);
--      그리고 20261204120000 의 cmd_import_begin(revoke, grant 포함)과 cmd_import_finish 를 다시 적용한다.
--   2) 20261227000000 의 cmd_import_chunk, 20261223070000 의 import_apply_extras 를 다시 적용한다.
--   import_extras_events 는 고치지 않았다(호출자가 넘기는 p_ev 에 imported, import_id 가 이미 있다).

-- 1) 시작: 계획 토큰, 만료, 파일 해시와 줄 수를 남기고, 새로 세게 되는 고객 수(p_new)가 한도를 넘으면 거절한다.
drop function if exists public.cmd_import_begin(uuid, uuid, text, text, text);
drop function if exists public.cmd_import_begin(uuid, uuid, text, text, text, uuid);
create or replace function public.cmd_import_begin(p_account uuid, p_ws uuid, p_kind text, p_file text, p_via text default 'console', p_form uuid default null,
  p_token uuid default null, p_expires timestamptz default null, p_sha256 text default null, p_rows int default null, p_new int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_lim bigint; v_n int;
begin
  if p_kind not in ('contacts', 'conversations', 'form_responses') then raise exception 'bad_import_kind'; end if;
  if not account_has_permission(p_account, p_ws, import_perm(p_kind)) then raise exception 'forbidden:%', import_perm(p_kind); end if;
  if p_kind = 'form_responses' and not exists (select 1 from forms where id = p_form and workspace_id = p_ws) then raise exception 'form_not_found'; end if;
  -- p_new 가 없으면(예전 앱 코드) 막지 않는다. 잠금과 세는 조건은 contacts_unlock 과 같다.
  if p_new is not null then
    perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
    v_lim := plan_value(p_ws, 'contact_limit');
    if v_lim is not null then
      select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null and not draft and deleted_at is null;
      if v_n + greatest(p_new, 0) > v_lim then raise exception 'over_limit:%:%', v_n + greatest(p_new, 0), v_lim; end if;
    end if;
  end if;
  insert into imports (workspace_id, kind, file_name, account_id, via, form_id, plan_token, plan_expires_at, file_sha256, file_rows)
  values (p_ws, p_kind, left(p_file, 200), p_account, p_via, case when p_kind = 'form_responses' then p_form end, p_token, p_expires, p_sha256, p_rows)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int) from public, anon, authenticated;
grant execute on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int) to service_role;

-- 2) 태그, 추가 필드, 사이트, 동의, 발송 메일 끄기. op.fill 이면 값이 있는 추가 필드는 덮지 않는다.
create or replace function public.import_apply_extras(p_import uuid, p_account uuid, p_cid uuid, op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; n text; k text; v text; tid uuid; d contact_field_defs; v_old text; w uuid;
  v_tags jsonb := '[]'::jsonb; v_changes jsonb := '[]'::jsonb; v_fb jsonb := '{}'::jsonb; v_fa jsonb := '{}'::jsonb; v_sites int := 0; c jsonb; v_text uuid; v_off timestamptz;
  v_item uuid; r jsonb; v_fill boolean := coalesce((op->>'fill')::boolean, false); n_grant int := 0; n_withdraw int := 0; n_exist int := 0;
  v_colors text[] := array['sky','teal','violet','yellow','pink','orange','green','red','blue','gray'];
begin
  select * into i from imports where id = p_import;
  for n in select btrim(x) from jsonb_array_elements_text(coalesce(op->'tags', '[]'::jsonb)) x loop
    if n = '' or char_length(n) > 40 then continue; end if;
    -- contact_tag_ensure 와 같은 일이다. 그 함수의 contact_tag.created 에는 imported, import_id 가 없어 여기서 만든다.
    select id, name into tid, v from contact_tags where workspace_id = i.workspace_id and lower(name) = lower(n);
    if not found then
      perform pg_advisory_xact_lock(hashtext('contact_tag:' || i.workspace_id::text));
      select id, name into tid, v from contact_tags where workspace_id = i.workspace_id and lower(name) = lower(n);
      if not found then
        insert into contact_tags (workspace_id, name, color, import_id)
        values (i.workspace_id, n, v_colors[1 + (select count(*) from contact_tags where workspace_id = i.workspace_id)::int % array_length(v_colors, 1)], i.id)
        returning id, name, color into tid, v, k;
        perform emit_event(i.workspace_id, 'contact_tag.created', 'workspace', i.workspace_id, jsonb_build_object('type', 'operator', 'id', p_account),
          jsonb_build_object('tag_id', tid, 'name', v, 'color', k, 'visibility', 'internal', 'imported', true, 'import_id', i.id));
      end if;
    end if;
    insert into contact_tag_links (contact_id, tag_id, workspace_id, import_id) values (p_cid, tid, i.workspace_id, i.id) on conflict do nothing;
    if found then v_tags := v_tags || jsonb_build_object('id', tid, 'name', v); end if;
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
    if v_fill and btrim(coalesce(v_old, '')) <> '' then continue; end if;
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
  -- 과거 동의 이관: 항목과 문구는 id 로 오거나 setup 작업이 만든 ref 로 온다. 항목이 이 워크스페이스 것인지와 문구가 그 항목 것인지는 cmd_consent 가 본다.
  -- cmd_consent 는 설정 quiry.import_id 가 켜진 호출만 가져온 동의로 기록한다(차감 없음, 중복 검사, 거부한 고객은 이력으로만).
  for c in select * from jsonb_array_elements(coalesce(op->'consents', '[]'::jsonb)) loop
    v_item := coalesce(nullif(c->>'item_id', '')::uuid, (i.setup->'items'->>(c->>'item_ref'))::uuid);
    if v_item is null then raise exception 'import_ref_missing'; end if;
    v_text := coalesce(nullif(c->>'text_id', '')::uuid, (i.setup->'texts'->>(c->>'text_ref'))::uuid);
    if v_text is null and nullif(c->>'text_ref', '') is not null then raise exception 'import_ref_missing'; end if;
    perform set_config('quiry.import_id', i.id::text, true);
    r := cmd_consent(i.workspace_id, p_account, case when c->>'kind' = 'withdrawn' then 'withdraw' else 'grant' end,
      jsonb_build_object('contact_id', p_cid, 'item_id', v_item, 'text_id', v_text, 'source', 'import', 'occurred_at', c->>'at',
        'at_missing', coalesce((c->>'at_missing')::boolean, false),
        'meta', coalesce(c->'meta', '{}'::jsonb) || jsonb_build_object('imported', true, 'import_id', i.id, 'imported_at', now(), 'file_name', i.file_name)));
    perform set_config('quiry.import_id', '', true);
    if coalesce((r->>'existing')::boolean, false) then n_exist := n_exist + 1;
    elsif c->>'kind' = 'withdrawn' then n_withdraw := n_withdraw + 1;
    else n_grant := n_grant + 1; end if;
  end loop;
  -- 발송 메일 안 받음: 안 받음 줄만 끈다. 이미 끈 고객은 그대로 두므로(시각도 안 바꾼다) 가져오기가 끈 메일을 다시 켜는 일은 없다
  if jsonb_typeof(op->'mail_off') = 'object' then
    update contacts set send_mail_off_at = coalesce(nullif(op->'mail_off'->>'at', '')::timestamptz, now())
      where id = p_cid and send_mail_off_at is null returning send_mail_off_at into v_off;
  end if;
  return jsonb_build_object('mail_off', to_jsonb(v_off), 'tags', v_tags, 'changes', v_changes, 'fbefore', v_fb, 'fafter', v_fa, 'sites', v_sites,
    'consents_saved', n_grant, 'withdrawals_saved', n_withdraw, 'consents_existing', n_exist);
end $$;

-- 3) 조각 반영: 작업 setup, c_same 과 c_upd 의 fill, memo_add, 가져온 고객 잇기(import_contacts), 동의 수.
create or replace function public.cmd_import_chunk(p_account uuid, p_import uuid, p_chunk int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; op jsonb; m jsonb; v_refs jsonb := '{}'::jsonb; v_cid uuid; v_conv uuid; v_msg uuid; v_ident uuid; v_e text;
  v_before contacts; v_added uuid[]; v_fields text[]; v_locked timestamptz;
  n_new int := 0; n_upd int := 0; n_locked int := 0; n_conv int := 0; n_msg int := 0;
  v_last jsonb; v_first timestamptz; v_ev jsonb; v_chunk int; v_widget uuid; f forms; n_resp int := 0; v_resp uuid; v_at timestamptz;
  x jsonb; n_tags int := 0; n_fields int := 0; n_sites int := 0; n_off int := 0;
  v_fill boolean; v_memo_add text; v_memo_added text; v_cur contacts; n_grant int := 0; n_withdraw int := 0; n_exist int := 0; n_items int := 0; n_texts int := 0;
  v_setup jsonb; s jsonb; v_item uuid; v_text uuid; v_site text; v_eff date; v_seq int; v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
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

  -- 약관 항목이나 동의를 쓰는 작업은 term.write 도 있어야 한다.
  if exists (select 1 from jsonb_array_elements(p_ops) o where o->>'t' = 'setup'
      or case when jsonb_typeof(o->'consents') = 'array' then jsonb_array_length(o->'consents') > 0 else false end)
    and not account_has_permission(p_account, i.workspace_id, 'term.write') then
    raise exception 'forbidden:term.write';
  end if;

  for op in select * from jsonb_array_elements(p_ops) loop
    if op->>'t' = 'setup' then
      -- 없는 항목과 문구만 만든다. 만든 것과 찾은 것의 id 를 imports.setup 에 두어 뒤 조각이 ref 로 찾는다.
      perform pg_advisory_xact_lock(hashtext('consent_setup:' || i.workspace_id::text));
      select coalesce(setup, '{}'::jsonb) into v_setup from imports where id = i.id;
      v_setup := jsonb_build_object('items', coalesce(v_setup->'items', '{}'::jsonb), 'texts', coalesce(v_setup->'texts', '{}'::jsonb), 'item_names', coalesce(v_setup->'item_names', '[]'::jsonb));
      perform set_config('quiry.consent_cmd', '1', true);
      for s in select * from jsonb_array_elements(coalesce(op->'items', '[]'::jsonb)) loop
        select key into v_site from widgets where id = (s->>'widget_id')::uuid and workspace_id = i.workspace_id;
        if not found then raise exception 'site_not_found'; end if;
        select id into v_item from consent_items where workspace_id = i.workspace_id and widget_id = (s->>'widget_id')::uuid
          and (template_key = nullif(s->>'template_key', '') or lower(btrim(name)) = lower(btrim(s->>'name')))
          order by (template_key is not distinct from nullif(s->>'template_key', '')) desc, created_at, id limit 1;
        if v_item is null then
          if coalesce(btrim(s->>'name'), '') = '' then raise exception 'bad_import_op'; end if;
          insert into consent_items (workspace_id, widget_id, template_key, name)
          values (i.workspace_id, (s->>'widget_id')::uuid, nullif(s->>'template_key', ''), btrim(s->>'name')) returning id into v_item;
          n_items := n_items + 1;
          v_setup := jsonb_set(v_setup, '{item_names}', (v_setup->'item_names') || to_jsonb(btrim(s->>'name')));
          perform emit_event(i.workspace_id, 'consent.item_created', 'consent_item', v_item, v_actor,
            jsonb_build_object('item_id', v_item, 'site', v_site, 'template_key', nullif(s->>'template_key', '')) || v_ev);
        end if;
        v_setup := jsonb_set(v_setup, array['items', s->>'ref'], to_jsonb(v_item));
      end loop;
      for s in select * from jsonb_array_elements(coalesce(op->'texts', '[]'::jsonb)) loop
        v_item := coalesce((v_setup->'items'->>(s->>'item'))::uuid,
          case when (s->>'item') ~ '^[0-9a-f-]{36}$' then (s->>'item')::uuid end);
        if v_item is null or not exists (select 1 from consent_items where id = v_item and workspace_id = i.workspace_id) then raise exception 'import_ref_missing'; end if;
        v_eff := (s->>'effective_on')::date;
        if v_eff is null or coalesce(btrim(s->>'body'), '') = '' then raise exception 'bad_import_op'; end if;
        select id into v_text from consent_texts where item_id = v_item and effective_on = v_eff and body = s->>'body' and published_at is not null order by seq limit 1;
        if v_text is null then
          select coalesce(max(seq) + 1, 1) into v_seq from consent_texts where item_id = v_item and effective_on = v_eff;
          insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note, published_at, published_by, notify)
          values (i.workspace_id, v_item, v_eff, v_seq, s->>'body', '', '가져오기로 옮긴 문구', now(), p_account, 'none') returning id into v_text;
          n_texts := n_texts + 1;
          perform emit_event(i.workspace_id, 'consent.text_created', 'consent_text', v_text, v_actor,
            jsonb_build_object('item_id', v_item, 'text_id', v_text, 'effective_on', v_eff, 'seq', v_seq) || v_ev);
          perform emit_event(i.workspace_id, 'consent.text_published', 'consent_text', v_text, v_actor,
            jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'notify', 'none', 'unfavorable', false, 'notify_at', null, 'posted_on', null) || v_ev);
        end if;
        v_setup := jsonb_set(v_setup, array['texts', s->>'ref'], to_jsonb(v_text));
      end loop;
      perform set_config('quiry.consent_cmd', '', true);
      update imports set setup = v_setup where id = i.id;

    elsif op->>'t' = 'c_same' then
      insert into import_contacts (import_id, contact_id, outcome)
      select i.id, id, 'same' from contacts where id = (op->>'id')::uuid and workspace_id = i.workspace_id and merged_into is null
      on conflict do nothing;

    elsif op->>'t' = 'c_new' then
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
      n_grant := n_grant + (x->>'consents_saved')::int; n_withdraw := n_withdraw + (x->>'withdrawals_saved')::int; n_exist := n_exist + (x->>'consents_existing')::int;
      perform emit_event(i.workspace_id, 'contact.created', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid) || v_ev);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);
      insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'new') on conflict do nothing;

    elsif op->>'t' = 'c_upd' then
      v_cid := (op->>'id')::uuid;
      select * into v_before from contacts where id = v_cid and workspace_id = i.workspace_id and merged_into is null for update;
      if v_before.id is null then continue; end if; -- 그 사이 병합되었거나 지워진 고객
      v_fields := '{}';
      v_added := '{}';
      -- fill: 지금 값이 빈 칸만 채운다(미리 보기 뒤에 값이 생겼을 수 있다). fill 이 없으면(대화, 응답, 예전 코드) 덮어쓴다.
      v_fill := coalesce((op->>'fill')::boolean, false);
      -- memo_add 가 있으면 memo(덧붙인 뒤의 글 전체)는 쓰지 않는다. 덧붙인 글이 after.memo_added 에 남아야 한다.
      v_memo_add := nullif(btrim(replace(coalesce(op->>'memo_add', ''), E'\r', ''), E' \n\t'), '');
      update contacts set
        name = case when v_fill and btrim(coalesce(name, '')) <> '' then name else coalesce(nullif(op->>'name', ''), name) end,
        memo = case when v_memo_add is not null or (v_fill and btrim(coalesce(memo, '')) <> '') then memo else coalesce(nullif(op->>'memo', ''), memo) end,
        external_id = case when v_fill and btrim(coalesce(external_id, '')) <> '' then external_id else coalesce(nullif(op->>'external_id', ''), external_id) end
      where id = v_cid returning * into v_cur;
      -- memo_add: 같은 줄 묶음이 이미 있으면 덧붙이지 않는다. 덧붙인 글은 after.memo_added 에 남긴다.
      v_memo_added := null;
      if v_memo_add is not null and position(E'\n' || v_memo_add || E'\n' in E'\n' || replace(coalesce(v_cur.memo, ''), E'\r', '') || E'\n') = 0 then
        update contacts set memo = case when btrim(coalesce(memo, '')) = '' then v_memo_add else memo || E'\n' || v_memo_add end where id = v_cid returning * into v_cur;
        v_memo_added := v_memo_add;
      end if;
      if (case when v_fill then v_cur.name is distinct from v_before.name else nullif(op->>'name', '') is not null end) then v_fields := array_append(v_fields, 'name'); end if;
      if v_memo_added is not null or (case when v_fill or v_memo_add is not null then v_cur.memo is distinct from v_before.memo else nullif(op->>'memo', '') is not null end) then v_fields := array_append(v_fields, 'memo'); end if;
      if (case when v_fill then v_cur.external_id is distinct from v_before.external_id else nullif(op->>'external_id', '') is not null end) then v_fields := array_append(v_fields, 'external_id'); end if;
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
      n_grant := n_grant + (x->>'consents_saved')::int; n_withdraw := n_withdraw + (x->>'withdrawals_saved')::int; n_exist := n_exist + (x->>'consents_existing')::int;
      if jsonb_array_length(x->'tags') > 0 then v_fields := array_append(v_fields, 'tags'); end if;
      if jsonb_array_length(x->'changes') > 0 then v_fields := array_append(v_fields, 'custom_fields'); end if;
      if (x->>'sites')::int > 0 then v_fields := array_append(v_fields, 'sites'); end if;
      if jsonb_typeof(x->'mail_off') = 'string' then v_fields := array_append(v_fields, 'send_mail'); end if;
      -- fields 키: 필드 값 되돌리기용 {필드 id: 값}. 같은 가져오기에서 두 번째로 바뀌면 이전 값은 첫 번째 것을 지키고 이후 값은 마지막 것을 쓴다
      insert into import_changes (import_id, contact_id, before, after, added_identities)
      select i.id, v_cid,
        jsonb_build_object('name', v_before.name, 'memo', v_before.memo, 'external_id', v_before.external_id, 'fields', x->'fbefore', 'mail_off', null, 'draft', v_before.draft),
        jsonb_build_object('name', c.name, 'memo', c.memo, 'external_id', c.external_id, 'fields', x->'fafter', 'mail_off', x->'mail_off')
          || case when v_memo_added is null then '{}'::jsonb else jsonb_build_object('memo_added', v_memo_added) end, v_added
      from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set
        before = import_changes.before || jsonb_build_object('fields', (excluded.before->'fields') || coalesce(import_changes.before->'fields', '{}'::jsonb)),
        after = excluded.after || jsonb_build_object('fields', coalesce(import_changes.after->'fields', '{}'::jsonb) || (excluded.after->'fields'), 'mail_off', coalesce(excluded.after->'mail_off', import_changes.after->'mail_off'))
          || case when import_changes.after ? 'memo_added' then jsonb_build_object('memo_added', concat_ws(E'\n', import_changes.after->>'memo_added', excluded.after->>'memo_added')) else '{}'::jsonb end,
        added_identities = import_changes.added_identities || excluded.added_identities;
      n_upd := n_upd + 1;
      perform emit_event(i.workspace_id, 'contact.updated', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid, 'fields', to_jsonb(v_fields)) || v_ev
        || case when jsonb_array_length(x->'tags') + jsonb_array_length(x->'changes') > 0 then contact_tag_field_snapshot(v_cid) else '{}'::jsonb end);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);
      insert into import_contacts (import_id, contact_id, outcome)
      select i.id, v_cid, case when v_before.draft and not c.draft then 'undraft' when cardinality(v_fields) > 0 then 'filled' else 'same' end from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set outcome = excluded.outcome where import_contacts.outcome = 'same';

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
      if v_cid is not null then insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'same') on conflict do nothing; end if;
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
      insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'same') on conflict do nothing;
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
    'consents_saved', coalesce((counts->>'consents_saved')::int, 0) + n_grant, 'withdrawals_saved', coalesce((counts->>'withdrawals_saved')::int, 0) + n_withdraw,
    'consents_existing', coalesce((counts->>'consents_existing')::int, 0) + n_exist,
    'items_created', coalesce((counts->>'items_created')::int, 0) + n_items, 'texts_created', coalesce((counts->>'texts_created')::int, 0) + n_texts,
    'tags_created', (select count(*) from contact_tags where import_id = i.id), 'fields_created', (select count(*) from contact_field_defs where import_id = i.id),
    'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'messages', n_msg, 'responses', n_resp, 'tags_linked', n_tags, 'field_values', n_fields, 'sites_linked', n_sites, 'mail_off', n_off,
    'consents_saved', n_grant, 'withdrawals_saved', n_withdraw, 'consents_existing', n_exist, 'items_created', n_items, 'texts_created', n_texts);
end $$;

-- 4) 끝내기: 지금 정의에 새로 만든 항목 이름을 결과로 더한다.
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
  -- 새로 만든 약관 항목 이름은 결과에만 준다(이벤트에는 수만 있다).
  return (i.counts - 'chunk') || case when jsonb_array_length(coalesce(i.setup->'item_names', '[]'::jsonb)) > 0 then jsonb_build_object('item_names', i.setup->'item_names') else '{}'::jsonb end;
end $$;

revoke all on function public.import_apply_extras(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_apply_extras(uuid, uuid, uuid, jsonb) to service_role;
revoke all on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) to service_role;
revoke all on function public.cmd_import_finish(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.cmd_import_finish(uuid, uuid, int) to service_role;
