-- 약관 배포 때 고객에게 알리기(요구 d946f88f). 배포 모달의 선택(notify: none | consenters)과 불리한 변경 여부, 보낼 시각을 배포 기록(consent_texts)에 남긴다.
-- 1) consent_texts 에 notify, notify_unfavorable, notify_at. 2) cmd_consent text_publish 가 notify 와 unfavorable 을 받아 시행일 7일 전(불리한 변경은 30일 전) 오전 10시(한국 시각)를 계산하고,
--    그 날이 오늘(한국)보다 이르면 거절한다(notify_too_close). 오늘이고 10시가 지났으면 지금 보낸다. 3) cmd_send_group_add 에 예약 시각 p_at 추가(없으면 지금).
-- 4) cmd_consent_notice_change: 변경 알림 발송 한 건의 받는 사람 전체를 안내 기록(kind=change, 주기 키=문구 id)으로 한 번에 남긴다.
-- 선행: 20261216060000_send_group.sql, 20261216040000_consent_notices.sql, 20261216020000_consent_import.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리기: alter table public.consent_texts drop column notify, drop column notify_unfavorable, drop column notify_at; drop function public.cmd_consent_notice_change(uuid, jsonb, uuid, text, uuid);
--   drop function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb, timestamptz); cmd_send_group_add 는 20261216060000 의 정의로, cmd_consent 는 20261216020000 의 정의로 다시 만든다.

alter table public.consent_texts add column if not exists notify text not null default 'none' check (notify in ('none', 'consenters'));
alter table public.consent_texts add column if not exists notify_unfavorable boolean not null default false;
alter table public.consent_texts add column if not exists notify_at timestamptz;

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date; v_notify text; v_unf boolean := false; v_at timestamptz; v_on date;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action = 'item_seed' then
    -- 기본 템플릿 4개를 없는 것만 만든다(워크스페이스 만들 때의 시드와 같은 함수). 이미 있으면 건너뛴다.
    perform consent_seed_items(p_ws);
    return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and template_key is not null));
  elsif p_action = 'item_create' then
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
    -- 배포 메모는 필수다(D24). 메모는 내부용이라 공개 응답에는 싣지 않는다(D25).
    if coalesce(btrim(a->>'deploy_note'), '') = '' then raise exception '배포 메모가 비었어요' using errcode = 'P0001'; end if;
    -- 시행일(effective_on)을 주면 초안의 시행일을 그 날로 바꾼다. 과거 날짜도 되고(과거 약관 이관), 배포 시각은 항상 지금이다.
    -- 같은 시행일의 다음 순번을 새로 매겨 버전 이름이 겹치지 않게 한다. 배포한 문구는 이 갱신이 거절된다.
    if coalesce(a->>'effective_on', '') <> '' then
      update consent_texts t set effective_on = (a->>'effective_on')::date,
        seq = coalesce((select max(o.seq) + 1 from consent_texts o where o.item_id = t.item_id and o.effective_on = (a->>'effective_on')::date and o.id <> t.id), 1)
        where t.workspace_id = p_ws and t.id = (a->>'text_id')::uuid and t.published_at is null and t.effective_on is distinct from (a->>'effective_on')::date;
    end if;
    -- 고객에게 알리기: 알리면 시행일 7일 전(불리한 변경은 30일 전) 오전 10시(한국 시각)에 보낸다. 그 날이 이미 지났으면 거절한다.
    v_notify := coalesce(nullif(a->>'notify', ''), 'none');
    if v_notify not in ('none', 'consenters') then raise exception '알림 선택이 올바르지 않아요' using errcode = 'P0001'; end if;
    if v_notify = 'consenters' then
      v_unf := coalesce((a->>'unfavorable')::boolean, false);
      select effective_on into v_eff from consent_texts where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null;
      if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
      v_on := v_eff - case when v_unf then 30 else 7 end;
      if v_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := greatest(now(), (v_on::timestamp + interval '10 hours') at time zone 'Asia/Seoul');
    end if;
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor,
        notify = v_notify, notify_unfavorable = v_unf, notify_at = v_at
      where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null returning item_id, effective_on into v_item, v_eff;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform emit_event(p_ws, 'consent.text_published', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'unfavorable', v_unf, 'notify_at', v_at, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id', 'item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'notify_at', v_at);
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
    v_occ := coalesce(nullif(a->>'occurred_at', '')::timestamptz, now());
    if v_occ > now() then raise exception '미래 시각은 기록할 수 없어요' using errcode = 'P0001'; end if;
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta, occurred_at)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta, v_occ) returning id into v_ev;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at
      where (select (e.occurred_at, e.id) from consent_events e where e.id = consents.event_id) <= (v_occ, v_ev);
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;

-- 예약 시각을 받는 그룹 발송 쓰기. 새로 만들 때만 p_at 을 예약 시각으로 쓴다(없으면 지금). 이미 있는 그룹에 더할 때는 기존 예약을 그대로 둔다.
drop function if exists public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb);
create or replace function public.cmd_send_group_add(p_ws uuid, p_actor jsonb, p_kind text, p_key text, p_subject text, p_items jsonb, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v sends; v_new boolean := false; n int;
begin
  if p_kind not in ('change', 'reconfirm', 'result') or coalesce(btrim(p_key), '') = '' then raise exception 'send_group_invalid' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'send_no_recipients' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_ws::text || '|' || p_kind || '|' || p_key, 0));
  select * into v from sends where workspace_id = p_ws and group_kind = p_kind and group_key = p_key and deleted_at is null for update;
  if not found then
    insert into sends (workspace_id, status, subject, group_kind, group_key, scheduled_at, created_by)
    values (p_ws, 'scheduled', left(coalesce(p_subject, ''), 200), p_kind, p_key, greatest(now(), coalesce(p_at, now())), case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
    returning * into v;
    v_new := true;
    perform emit_event(p_ws, 'send.created', 'send', v.id, p_actor, jsonb_build_object('send_id', v.id, 'kind', 'mail', 'group_kind', p_kind, 'group_key', p_key, 'scheduled_at', v.scheduled_at));
  end if;
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, name, subject, blocks)
  select i->>'id', v.id, p_ws, nullif(i->>'contact_id', '')::uuid, i->>'email', nullif(i->>'name', ''), nullif(left(i->>'subject', 200), ''),
    case when jsonb_typeof(i->'blocks') = 'array' then i->'blocks' end
  from jsonb_array_elements(p_items) i
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  update sends set recipient_count = recipient_count + n, updated_at = now(),
    status = case when status in ('sent', 'canceled') then 'scheduled' else status end,
    scheduled_at = case when status in ('sent', 'canceled') then now() else scheduled_at end
  where id = v.id;
  perform emit_event(p_ws, 'send.group_added', 'send', v.id, p_actor,
    jsonb_build_object('send_id', v.id, 'kind', 'mail', 'group_kind', p_kind, 'group_key', p_key, 'added', n, 'created', v_new));
  return jsonb_build_object('send_id', v.id, 'created', v_new, 'added', n);
end $$;
revoke all on function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb, timestamptz) to service_role;

-- 변경 알림 발송 한 건의 받는 사람 전체를 안내 기록으로 남긴다. 같은 (고객, 항목, 종류, 주기 키)는 건너뛴다. 이벤트 consent.notice_recorded 를 한 번 남긴다(count 포함).
create or replace function public.cmd_consent_notice_change(p_ws uuid, p_actor jsonb, p_send uuid, p_cycle text, p_item uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from sends where id = p_send and workspace_id = p_ws) then raise exception '발송을 찾을 수 없어요' using errcode = 'P0002'; end if;
  insert into consent_notices (workspace_id, contact_id, item_id, event_id, kind, cycle_key, email, recipient_id, status, sent_at)
  select p_ws, r.contact_id, p_item, c.event_id, 'change', p_cycle, r.email, r.id,
    case when r.bounced_at is not null then 'bounced' else r.status end, r.sent_at
  from send_recipients r left join consents c on c.workspace_id = p_ws and c.contact_id = r.contact_id and c.item_id = p_item
  where r.send_id = p_send and r.contact_id is not null
  on conflict (contact_id, item_id, kind, cycle_key) do nothing;
  get diagnostics n = row_count;
  perform emit_event(p_ws, 'consent.notice_recorded', 'send', p_send, p_actor,
    jsonb_build_object('item_id', p_item, 'kind', 'change', 'cycle_key', p_cycle, 'count', n, 'visibility', 'internal'));
  return jsonb_build_object('recorded', n);
end $$;
revoke all on function public.cmd_consent_notice_change(uuid, jsonb, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.cmd_consent_notice_change(uuid, jsonb, uuid, text, uuid) to service_role;
