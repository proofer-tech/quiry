-- 동의 기록의 단일 쓰기 경로. consent_items, consent_texts, consent_events, consents 는 cmd_consent 로만 쓴다.
-- 1) 네 테이블의 insert, update, delete, truncate 권한을 service_role 포함 모두 회수한다.
-- 2) 권한이 있는 역할(소유자, 슈퍼유저)이 직접 써도 막도록 트리거가 cmd_consent 안에서만 켜지는 트랜잭션 표지를 요구한다.
-- 3) cmd_consent 한 번이 한 트랜잭션에서 consent_events 추가, consents 갱신, events 에 consent.* 신호를 남긴다. 중간에 실패하면 모두 되돌아간다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214050000_consent_tables.sql, emit_event.

create or replace function public.consent_write_guard() returns trigger language plpgsql as $$
begin
  -- 워크스페이스와 항목 삭제의 연쇄 삭제(트리거 깊이 2 이상)만 표지 없이 통과시킨다.
  if tg_op = 'DELETE' and pg_trigger_depth() >= 2 then return old; end if;
  if coalesce(current_setting('quiry.consent_cmd', true), '') <> '1' then
    raise exception '동의 기록은 cmd_consent 로만 쓸 수 있어요' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['consent_items', 'consent_texts', 'consent_events', 'consents'] loop
    execute format('drop trigger if exists a_consent_write_guard on public.%I', t);
    -- 이름이 consent_texts_guard 보다 앞서 돌도록 a_ 를 붙인다.
    execute format('create trigger a_consent_write_guard before insert or update or delete on public.%I for each row execute function public.consent_write_guard()', t);
    execute format('revoke insert, update, delete, truncate on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- 기본 항목 시드도 같은 표지를 켜고 쓴다. 워크스페이스 insert 트리거가 부르므로 소유자 권한으로 돈다.
create or replace function public.consent_seed_items(ws uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('quiry.consent_cmd', '1', true);
  insert into public.consent_items (workspace_id, template_key, name) values
    (ws, 'privacy', '개인정보 수집과 이용'),
    (ws, 'marketing_email', '이메일 광고성 정보 수신'),
    (ws, 'marketing_sms', '문자 광고성 정보 수신'),
    (ws, 'night_ad', '야간 광고성 정보 수신')
  on conflict do nothing;
  perform set_config('quiry.consent_cmd', '', true);
end $$;
create or replace function public.consent_seed_on_workspace() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.consent_seed_items(new.id); return new; end $$;
revoke all on function public.consent_seed_items(uuid) from public, anon, authenticated;
revoke all on function public.consent_seed_on_workspace() from public, anon, authenticated;

-- p_action: item_create, text_create, text_update, text_publish, grant, withdraw, manual
--   item_create {name}                         text_create {item_id, effective_on, body, deploy_note?}
--   text_update {text_id, body}                text_publish {text_id}
--   grant|withdraw {contact_id, item_id, text_id?, source?, meta?, occurred_at?}
--   manual {contact_id, item_id, text_id?, path, evidence, meta?}  직접 입력(수기 기록). path(경로)와 evidence(증빙)가 모두 있어야 저장한다.
create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_text uuid; v_item uuid; v_contact uuid;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action = 'item_create' then
    if coalesce(btrim(a->>'name'), '') = '' then raise exception '항목 이름이 비었어요' using errcode = 'P0001'; end if;
    insert into consent_items (workspace_id, name) values (p_ws, btrim(a->>'name')) returning id into v_id;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_create' then
    insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note)
    values (p_ws, (a->>'item_id')::uuid, (a->>'effective_on')::date,
      coalesce((select max(seq) + 1 from consent_texts where item_id = (a->>'item_id')::uuid and effective_on = (a->>'effective_on')::date), 1),
      a->>'body', '', a->>'deploy_note') returning id into v_id;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_update' then
    update consent_texts set body = a->>'body' where workspace_id = p_ws and id = (a->>'text_id')::uuid;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id');
  elsif p_action = 'text_publish' then
    update consent_texts set published_at = now() where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id');
  elsif p_action in ('grant', 'withdraw', 'manual') then
    v_kind := case when p_action = 'withdraw' then 'withdrawn' else 'granted' end;
    v_item := (a->>'item_id')::uuid; v_contact := (a->>'contact_id')::uuid; v_text := nullif(a->>'text_id', '')::uuid;
    v_meta := coalesce(a->'meta', '{}');
    v_src := coalesce(nullif(a->>'source', ''), case when p_action = 'manual' then 'manual' else 'operator' end);
    if p_action = 'manual' then
      if coalesce(btrim(a->>'path'), '') = '' or coalesce(btrim(a->>'evidence'), '') = '' then
        raise exception '직접 입력은 경로와 증빙이 모두 있어야 해요' using errcode = 'P0001';
      end if;
      v_meta := v_meta || jsonb_build_object('path', btrim(a->>'path'), 'evidence', btrim(a->>'evidence'));
    end if;
    if not exists (select 1 from consent_items where workspace_id = p_ws and id = v_item) then
      raise exception '동의 항목을 찾을 수 없어요' using errcode = 'P0002';
    end if;
    if v_text is not null and not exists (select 1 from consent_texts where workspace_id = p_ws and id = v_text and item_id = v_item) then
      raise exception '동의 문구가 항목과 맞지 않아요' using errcode = 'P0001';
    end if;
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta, occurred_at)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta, coalesce(nullif(a->>'occurred_at', '')::timestamptz, now())) returning id into v_ev;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at;
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;
