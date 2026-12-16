-- 약관과 동의 항목을 사이트(widgets) 단위로 바꾼다(요구 8c1cc9ff). 선행: 20261216080000_consent_text_events.sql. 운영 적용은 사람이 한다.
-- 1) consent_items.widget_id(not null, widgets 참조). 기존 항목은 id 를 그대로 둔 채 widgets.key = proofer 사이트(없으면 그 워크스페이스의 가장 오래된 사이트)로 옮긴다.
--    consent_texts, consent_events, consents, consent_notices 의 FK 는 (workspace_id, item_id) 기준이라 항목 id 가 불변이면 그대로 유효하다. 이관은 이벤트를 남기지 않는다.
-- 2) 기본 템플릿 유일성 (workspace_id, template_key) -> (widget_id, template_key).
-- 3) 시드 트리거를 workspaces insert 에서 widgets insert 로 옮긴다. 항목이 없는 기존 사이트에도 백필한다.
-- 4) cmd_consent: item_create 는 site_id 필수(없으면 site_required), item_seed 는 site_id 를 받는다.
-- 사이트를 지우면 그 사이트 항목도 연쇄 삭제된다(워크스페이스 삭제와 같은 규칙).
-- 되돌리기: drop trigger consent_seed on widgets; create trigger consent_seed after insert on workspaces (consent_seed_on_workspace 는 20261214060000 정의로);
--   drop index consent_items_template_idx; create unique index consent_items_template_idx on consent_items (workspace_id, template_key) where template_key is not null (백필 항목을 먼저 지워야 한다);
--   alter table consent_items drop column widget_id; cmd_consent 는 20261216080000 정의로, consent_seed_items 는 20261214060000 정의로 다시 만든다.

alter table public.consent_items add column if not exists widget_id uuid references public.widgets(id) on delete cascade;

do $$ begin
  perform set_config('quiry.consent_cmd', '1', true);
  update public.consent_items i set widget_id = coalesce(
    (select w.id from public.widgets w where w.workspace_id = i.workspace_id and w.key = 'proofer'),
    (select w.id from public.widgets w where w.workspace_id = i.workspace_id order by w.created_at, w.id limit 1))
  where i.widget_id is null;
  -- 사이트가 하나도 없는 워크스페이스에 항목이 있으면 옮길 곳이 없다. 지우지 않고 멈춘다.
  if exists (select 1 from public.consent_items where widget_id is null) then
    raise exception '사이트가 없는 워크스페이스에 동의 항목이 있어요. 먼저 사이트를 만드세요' using errcode = 'P0001';
  end if;
  perform set_config('quiry.consent_cmd', '', true);
end $$;
alter table public.consent_items alter column widget_id set not null;

drop index if exists public.consent_items_template_idx;
create unique index if not exists consent_items_template_idx on public.consent_items (widget_id, template_key) where template_key is not null;
create index if not exists consent_items_widget_idx on public.consent_items (widget_id);

-- 사이트 하나에 기본 템플릿 4개를 없는 것만 만든다.
create or replace function public.consent_seed_widget(wid uuid) returns void language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select workspace_id into ws from public.widgets where id = wid;
  if ws is null then return; end if;
  perform set_config('quiry.consent_cmd', '1', true);
  insert into public.consent_items (workspace_id, widget_id, template_key, name) values
    (ws, wid, 'privacy', '개인정보 수집과 이용'),
    (ws, wid, 'marketing_email', '이메일 광고성 정보 수신'),
    (ws, wid, 'marketing_sms', '문자 광고성 정보 수신'),
    (ws, wid, 'night_ad', '야간 광고성 정보 수신')
  on conflict do nothing;
  perform set_config('quiry.consent_cmd', '', true);
end $$;
-- 워크스페이스 단위 시드는 모든 사이트에 돈다(item_seed 가 부른다).
create or replace function public.consent_seed_items(ws uuid) returns void language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  for w in select id from public.widgets where workspace_id = ws loop perform public.consent_seed_widget(w); end loop;
end $$;
create or replace function public.consent_seed_on_widget() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.consent_seed_widget(new.id); return new; end $$;
revoke all on function public.consent_seed_widget(uuid) from public, anon, authenticated;
revoke all on function public.consent_seed_items(uuid) from public, anon, authenticated;
revoke all on function public.consent_seed_on_widget() from public, anon, authenticated;
drop trigger if exists consent_seed on public.workspaces;
drop function if exists public.consent_seed_on_workspace();
drop trigger if exists consent_seed on public.widgets;
create trigger consent_seed after insert on public.widgets for each row execute function public.consent_seed_on_widget();
-- 백필: 항목이 없는 기존 사이트에 기본 템플릿 4개.
select public.consent_seed_widget(w.id) from public.widgets w where not exists (select 1 from public.consent_items i where i.widget_id = w.id);

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date; v_notify text; v_unf boolean := false; v_at timestamptz; v_on date; v_seq int;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action = 'item_seed' then
    -- 기본 템플릿 4개를 없는 것만 만든다(사이트 만들 때의 시드와 같은 함수). site_id 를 주면 그 사이트만, 없으면 워크스페이스의 모든 사이트. 이미 있으면 건너뛴다.
    if coalesce(a->>'site_id', '') <> '' then
      if not exists (select 1 from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid) then raise exception 'site_not_found' using errcode = 'P0002'; end if;
      perform consent_seed_widget((a->>'site_id')::uuid);
      return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and widget_id = (a->>'site_id')::uuid and template_key is not null));
    end if;
    perform consent_seed_items(p_ws);
    return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and template_key is not null));
  elsif p_action = 'item_create' then
    if coalesce(btrim(a->>'name'), '') = '' then raise exception '항목 이름이 비었어요' using errcode = 'P0001'; end if;
    if coalesce(a->>'site_id', '') = '' then raise exception 'site_required' using errcode = 'P0001'; end if;
    if not exists (select 1 from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid) then raise exception 'site_not_found' using errcode = 'P0002'; end if;
    insert into consent_items (workspace_id, widget_id, name) values (p_ws, (a->>'site_id')::uuid, btrim(a->>'name')) returning id into v_id;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_create' then
    insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note)
    values (p_ws, (a->>'item_id')::uuid, (a->>'effective_on')::date,
      coalesce((select max(seq) + 1 from consent_texts where item_id = (a->>'item_id')::uuid and effective_on = (a->>'effective_on')::date), 1),
      a->>'body', '', a->>'deploy_note') returning id, item_id, effective_on, seq into v_id, v_item, v_eff, v_seq;
    perform emit_event(p_ws, 'consent.text_created', 'consent_text', v_id, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_id, 'effective_on', v_eff, 'seq', v_seq, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_update' then
    update consent_texts set body = a->>'body' where workspace_id = p_ws and id = (a->>'text_id')::uuid
      returning item_id, effective_on, seq into v_item, v_eff, v_seq;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform emit_event(p_ws, 'consent.text_updated', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'text_id', (a->>'text_id')::uuid, 'effective_on', v_eff, 'seq', v_seq, 'visibility', 'internal'));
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
