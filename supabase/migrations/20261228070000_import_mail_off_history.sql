-- 가져오기가 발송 메일을 끄는 고객의 광고 메일 동의는 이력으로만 남긴다(티켓 8dc4f86f, 판정 757b95fa). 멱등.
-- 20261228020000_import_apply.sql 의 import_apply_extras 를 다시 만든다. 바뀐 것은 mail_off 적용을 동의 저장 앞으로 옮긴 것 하나다.
-- 선행: 20261228020000_import_apply.sql. 운영 적용은 사용자 승인 뒤에 한다. 이미 저장된 동의는 고치지 않는다.
-- 되돌리는 SQL: 20261228020000_import_apply.sql 의 import_apply_extras 를 다시 적용한다.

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
  -- 발송 메일 안 받음: 안 받음 줄만 끈다. 이미 끈 고객은 그대로 두므로(시각도 안 바꾼다) 가져오기가 끈 메일을 다시 켜는 일은 없다
  -- 동의보다 먼저 끈다. cmd_consent 가 send_mail_off_at 을 보고 이번에 끄는 고객의 광고 메일 동의도 이력으로만(history_only) 남긴다.
  if jsonb_typeof(op->'mail_off') = 'object' then
    update contacts set send_mail_off_at = coalesce(nullif(op->'mail_off'->>'at', '')::timestamptz, now())
      where id = p_cid and send_mail_off_at is null returning send_mail_off_at into v_off;
  end if;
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
  return jsonb_build_object('mail_off', to_jsonb(v_off), 'tags', v_tags, 'changes', v_changes, 'fbefore', v_fb, 'fafter', v_fa, 'sites', v_sites,
    'consents_saved', n_grant, 'withdrawals_saved', n_withdraw, 'consents_existing', n_exist);
end $$;
revoke all on function public.import_apply_extras(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_apply_extras(uuid, uuid, uuid, jsonb) to service_role;
