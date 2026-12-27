-- 가져오기 DB 1(티켓 965aba70, 요구 a1a7919e 번호 5, 7, 12, 24, 27). 계약: docs/import.md 1절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 20261228020000_import_apply.sql, 20261228030000_import_undo.sql 은 이 파일 뒤에 적용한다.
-- 선행: 20261201070000_data_import.sql, 20261204120000_form_responses_import.sql, 20261216000000_consent_follow_merge.sql,
--       20261222050000_credit_lock.sql, 20261226120000_consent_notice_reason.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL(새 열을 읽는 20261228020000, 030000 을 먼저 되돌린 뒤):
--   1) 20261226120000 의 cmd_consent, 20261216000000 의 consent_events_append_only 와 consent_follow_merge,
--      20261222050000 의 credit_on_consent_event, credit_on_form_response, credits_unlock 를 다시 적용한다.
--   2) drop function public.consent_recompute(uuid, uuid, uuid), public.consent_import_legacy_max();
--      drop table public.import_contacts;
--      alter table public.consent_events drop column import_id, drop column undone_at, drop column history_only;
--      alter table public.imports drop column plan_token, drop column plan_expires_at, drop column file_sha256, drop column file_rows, drop column setup;

-- 1) 표와 열
alter table public.consent_events add column if not exists import_id uuid;
alter table public.consent_events add column if not exists undone_at timestamptz;
alter table public.consent_events add column if not exists history_only boolean not null default false;
comment on column public.consent_events.import_id is '가져오기로 넣은 이력. cmd_consent 가 설정 quiry.import_id 로만 채운다. 차감하지 않는다.';
comment on column public.consent_events.undone_at is '가져오기를 되돌린 시각. 상태 계산에서 뺀다.';
comment on column public.consent_events.history_only is '거부한 고객의 가져온 동의. 이력으로만 남고 상태 계산에서 뺀다.';
create index if not exists consent_events_import_idx on public.consent_events (import_id) where import_id is not null;

alter table public.imports add column if not exists plan_token uuid;
alter table public.imports add column if not exists plan_expires_at timestamptz;
alter table public.imports add column if not exists file_sha256 text;
alter table public.imports add column if not exists file_rows int;
alter table public.imports add column if not exists setup jsonb;

create table if not exists public.import_contacts (
  import_id uuid not null references public.imports(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  outcome text not null check (outcome in ('new', 'undraft', 'filled', 'same')),
  primary key (import_id, contact_id)
);
create index if not exists import_contacts_contact_idx on public.import_contacts (contact_id);
alter table public.import_contacts enable row level security; -- 정책 없음: 앱 서버(service role)만 접근한다

-- 열이 생기기 전의 이력 경계. 이 id 까지만 meta.import_id 를 가져온 표시로 믿는다(그 뒤는 import_id 열만 본다).
do $$ begin
  if to_regprocedure('public.consent_import_legacy_max()') is null then
    execute format('create function public.consent_import_legacy_max() returns bigint language sql immutable as %L',
      format('select %s::bigint', (select coalesce(max(id), 0) from public.consent_events)));
  end if;
end $$;
revoke all on function public.consent_import_legacy_max() from public, anon, authenticated;
grant execute on function public.consent_import_legacy_max() to service_role;

-- 2) append only: 되돌린 시각 한 번 채우기와 크레딧 잠금 풀기를 더 허용한다. 합치기와 삭제 연쇄(깊이 2)는 그대로다.
create or replace function public.consent_events_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.undone_at is not null and new.undone_at is distinct from old.undone_at then
      raise exception '동의 이력은 추가만 할 수 있어요' using errcode = 'P0001';
    end if;
    if coalesce(current_setting('quiry.import_undo', true), '') = '1' and old.undone_at is null and new.undone_at is not null
       and (to_jsonb(new) - 'undone_at') = (to_jsonb(old) - 'undone_at') then
      return new;
    end if;
    if coalesce(current_setting('quiry.credits_unlock', true), '') = '1'
       and (to_jsonb(new) - 'locked_at' - 'deduct_state') = (to_jsonb(old) - 'locked_at' - 'deduct_state') then
      return new;
    end if;
  end if;
  if pg_trigger_depth() < 2 then
    raise exception '동의 이력은 추가만 할 수 있어요' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then return new; end if;
  return old;
end $$;

-- 3) 지금 상태 다시 계산: 유효한 이력(되돌리지 않았고 history_only 아님)의 occurred_at desc, id desc 첫 줄. 없으면 consents 줄을 지운다.
-- 돌려주는 값: granted, withdrawn, 이력이 없으면 null.
create or replace function public.consent_recompute(p_ws uuid, p_contact uuid, p_item uuid) returns text
language plpgsql security definer set search_path = public as $$
declare e consent_events; v_prev text := coalesce(current_setting('quiry.consent_cmd', true), '');
begin
  perform set_config('quiry.consent_cmd', '1', true);
  select * into e from consent_events where workspace_id = p_ws and contact_id = p_contact and item_id = p_item
    and undone_at is null and not history_only order by occurred_at desc, id desc limit 1;
  if not found then
    delete from consents where workspace_id = p_ws and contact_id = p_contact and item_id = p_item;
  else
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, p_contact, p_item, e.kind, e.text_id, e.id, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at;
  end if;
  perform set_config('quiry.consent_cmd', v_prev, true);
  return e.kind;
end $$;
revoke all on function public.consent_recompute(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.consent_recompute(uuid, uuid, uuid) to service_role;

create or replace function public.consent_follow_merge() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_n int; v_item uuid;
begin
  perform set_config('quiry.consent_cmd', '1', true);
  update consent_events set contact_id = new.merged_into where workspace_id = new.workspace_id and contact_id = new.id;
  get diagnostics v_n = row_count;
  -- 옛 고객의 상태 행은 파생값이라 지우고, 남은 고객의 상태를 이력에서 다시 만든다.
  delete from consents where workspace_id = new.workspace_id and contact_id = new.id;
  for v_item in select distinct item_id from consent_events where workspace_id = new.workspace_id and contact_id = new.merged_into loop
    perform consent_recompute(new.workspace_id, new.merged_into, v_item);
  end loop;
  if v_n > 0 then
    perform emit_event(new.workspace_id, 'consent.merged', 'contact', new.merged_into, jsonb_build_object('type', 'system'),
      jsonb_build_object('from_contact_id', new.id, 'moved_events', v_n, 'visibility', 'internal'));
  end if;
  perform set_config('quiry.consent_cmd', '', true);
  return new;
end $$;
revoke all on function public.consent_follow_merge() from public, anon, authenticated;

-- 4) 크레딧: 가져온 동의와 응답은 차감하지 않는다.
create or replace function public.credit_on_consent_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'granted' and new.import_id is null then
    new.deduct_state := credit_deduct(new.workspace_id, 'consent', 'consent_event', new.id::text);
    if new.deduct_state = 'pending' then new.locked_at := clock_timestamp(); end if;
  else
    new.deduct_state := 'none';
  end if;
  return new;
end $$;

create or replace function public.credit_on_form_response() returns trigger language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if new.draft or new.deduct_state is not null then return new; end if;
  if tg_op = 'UPDATE' and not old.draft then return new; end if;
  v := case when new.import_id is not null then 'none' else credit_deduct(new.workspace_id, 'form_response', 'form_response', new.id::text) end;
  if tg_op = 'INSERT' then
    new.deduct_state := v;
    if v = 'pending' then new.locked_at := clock_timestamp(); end if;
  else
    update form_responses set deduct_state = v, locked_at = case when v = 'pending' then clock_timestamp() end where id = new.id;
  end if;
  return new;
end $$;

-- 풀기: 가져온 행과 되돌린 행은 잔액과 순서에 상관없이 차감 없이 먼저 풀고, 나머지는 지금처럼 잠긴 순서대로 차감하며 푼다.
-- 동의 이력의 잠금 값을 고치려면 쓰기 표지(quiry.consent_cmd)와 append only 예외(quiry.credits_unlock)가 모두 있어야 한다.
create or replace function public.credits_unlock(p_ws uuid, p_limit int default 1000) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record; v_n int := 0; v_free int;
  v_cmd text := coalesce(current_setting('quiry.consent_cmd', true), '');
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  perform set_config('quiry.consent_cmd', '1', true);
  perform set_config('quiry.credits_unlock', '1', true);
  update conversations set locked_at = null, deduct_state = 'none' where workspace_id = p_ws and locked_at is not null and import_id is not null;
  get diagnostics v_free = row_count; v_n := v_n + v_free;
  update form_responses set locked_at = null, deduct_state = 'none' where workspace_id = p_ws and locked_at is not null and import_id is not null;
  get diagnostics v_free = row_count; v_n := v_n + v_free;
  update consent_events e set locked_at = null, deduct_state = 'none' where e.workspace_id = p_ws and e.locked_at is not null
    and (e.import_id is not null or e.undone_at is not null
      or (e.id <= consent_import_legacy_max() and e.meta->>'import_id' in (select i.id::text from imports i where i.workspace_id = p_ws)));
  get diagnostics v_free = row_count; v_n := v_n + v_free;
  for r in
    select * from (
      select 'conversations'::text tbl, 'conversation'::text meter, 'conversation'::text ref_type, id::text ref_id, id::text pk, locked_at from conversations where workspace_id = p_ws and locked_at is not null
      union all
      select 'form_responses', 'form_response', 'form_response', id::text, id::text, locked_at from form_responses where workspace_id = p_ws and locked_at is not null
      union all
      select 'consent_events', 'consent', 'consent_event', id::text, id::text, locked_at from consent_events where workspace_id = p_ws and locked_at is not null
    ) l order by locked_at, tbl, pk limit p_limit
  loop
    exit when consume_credit(p_ws, r.meter, 1, r.ref_type, r.ref_id) > 0;
    execute format('update public.%I set locked_at = null, deduct_state = ''paid'' where id = $1::%s', r.tbl, case r.tbl when 'consent_events' then 'bigint' else 'uuid' end) using r.pk;
    v_n := v_n + 1;
  end loop;
  perform set_config('quiry.credits_unlock', '', true);
  perform set_config('quiry.consent_cmd', v_cmd, true);
  if v_n > 0 then
    perform emit_event(p_ws, 'workspace.credits_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('unlocked', v_n, 'visibility', 'internal'));
  end if;
  return v_n;
end $$;
revoke all on function public.credits_unlock(uuid, int) from public, anon, authenticated;
grant execute on function public.credits_unlock(uuid, int) to service_role;

-- 5) cmd_consent: 20261226120000 정의에 가져오기 처리(설정 quiry.import_id)만 더했다.
create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date; v_notify text; v_unf boolean := false; v_at timestamptz; v_on date; v_seq int; v_post date; v_key text; v_msg text; v_pub timestamptz; v_n text; v_send timestamptz; v_why text; v_why_text text; v_import uuid; v_hist boolean := false; v_extra jsonb := '{}';
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action in ('text_publish', 'text_notify') then
    v_why := nullif(a->>'notice_reason', '');
    v_why_text := nullif(btrim(regexp_replace(coalesce(a->>'notice_reason_text', ''), '\s+', ' ', 'g')), '');
    if v_why not in ('feature', 'law', 'wording', 'custom') or (v_why = 'custom') is distinct from (v_why_text is not null) and (v_why = 'custom' or v_why_text is not null) then
      raise exception 'notice_reason_invalid' using errcode = 'P0001';
    end if;
    if char_length(coalesce(v_why_text, '')) > 200 then raise exception 'notice_reason_too_long' using errcode = 'P0001'; end if;
  end if;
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
    select key into v_key from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid;
    perform emit_event(p_ws, 'consent.item_created', 'consent_item', v_id, actor,
      jsonb_build_object('item_id', v_id, 'site', v_key, 'template_key', null, 'visibility', 'internal'));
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
    -- 게시일(posted_on): 비우면 배포일(published_at 의 한국 날짜)로 읽는다. 오늘 이후와 시행일 이후는 거절한다.
    v_post := nullif(a->>'posted_on', '')::date;
    if v_post is not null and v_post > (now() at time zone 'Asia/Seoul')::date then raise exception 'posted_on_future' using errcode = 'P0001'; end if;
    v_msg := nullif(btrim(a->>'notice_message'), '');
    if char_length(coalesce(v_msg, '')) > 3000 then raise exception 'notice_message_too_long' using errcode = 'P0001'; end if;
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor,
        notify = v_notify, notify_unfavorable = v_unf, notify_at = v_at, posted_on = v_post, notice_message = v_msg, notice_reason = v_why, notice_reason_text = v_why_text
      where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null returning item_id, effective_on into v_item, v_eff;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    if v_post is not null and v_post > v_eff then raise exception 'posted_on_after_effective' using errcode = 'P0001'; end if;
    perform emit_event(p_ws, 'consent.text_published', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'unfavorable', v_unf, 'notify_at', v_at, 'posted_on', v_post, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id', 'item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'notify_at', v_at);
  elsif p_action = 'text_notify' then
    -- 알리지 않고 게시한 시행 전 판에 고지를 붙인다. 본문, 시행일, 버전, 해시는 그대로다.
    v_unf := coalesce((a->>'unfavorable')::boolean, false);
    v_msg := nullif(btrim(a->>'notice_message'), '');
    if v_msg is null then v_msg := nullif(btrim(a->>'message'), ''); end if;
    if char_length(coalesce(v_msg, '')) > 3000 then raise exception 'notice_message_too_long' using errcode = 'P0001'; end if;
    select effective_on, published_at, notify into v_eff, v_pub, v_n from consent_texts where workspace_id = p_ws and id = (a->>'text_id')::uuid for update;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    if v_pub is null then raise exception 'text_not_published' using errcode = 'P0001'; end if;
    if v_n = 'consenters' then raise exception 'notice_exists' using errcode = 'P0001'; end if;
    if v_eff <= (now() at time zone 'Asia/Seoul')::date then raise exception 'text_effective_passed' using errcode = 'P0001'; end if;
    v_on := v_eff - case when v_unf then 30 else 7 end;
    if v_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
    v_at := greatest(now(), (v_on::timestamp + interval '10 hours') at time zone 'Asia/Seoul');
    if coalesce(a->>'send_at', '') <> '' then
      v_send := case when a->>'send_at' = 'now' then now() else greatest(now(), (a->>'send_at')::timestamptz) end;
      if v_send > v_at then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := v_send;
    end if;
    perform set_config('quiry.notice_fix', '1', true);
    update consent_texts set notify = 'consenters', notify_unfavorable = v_unf, notify_at = v_at, notice_message = v_msg, notice_reason = v_why, notice_reason_text = v_why_text
      where workspace_id = p_ws and id = (a->>'text_id')::uuid returning item_id into v_item;
    perform set_config('quiry.notice_fix', '', true);
    perform emit_event(p_ws, 'consent.text_notice_scheduled', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'notify_at', v_at, 'unfavorable', v_unf, 'has_message', v_msg is not null, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id', 'item_id', v_item, 'effective_on', v_eff, 'notify', 'consenters', 'notify_at', v_at);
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
    -- 가져오기 여부는 설정 quiry.import_id 로만 정한다(import_apply_extras 가 켠다). p_args, meta, source 는 믿지 않는다.
    v_import := nullif(current_setting('quiry.import_id', true), '')::uuid;
    if v_import is not null then
      -- 시각이 없던 철회는 이미 철회 상태면 넣지 않는다. 그 밖에는 고객, 항목, 종류, 시각이 같은 이력이 있으면 넣지 않는다.
      if v_kind = 'withdrawn' and coalesce((a->>'at_missing')::boolean, false) then
        select event_id into v_ev from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item and status = 'withdrawn';
      end if;
      if v_ev is null then
        select id into v_ev from consent_events where workspace_id = p_ws and contact_id = v_contact and item_id = v_item
          and kind = v_kind and occurred_at = v_occ and undone_at is null limit 1;
      end if;
      if v_ev is not null then
        perform set_config('quiry.consent_cmd', '', true);
        return jsonb_build_object('existing', true, 'event_id', v_ev,
          'status', (select status from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item));
      end if;
      -- 거부한 고객의 동의는 이력으로만 남긴다: 이 가져오기를 뺀 지금 상태가 철회거나, 광고 메일인데 발송 메일을 끈 고객.
      if v_kind = 'granted' then
        v_hist := coalesce((select kind from consent_events where workspace_id = p_ws and contact_id = v_contact and item_id = v_item
              and undone_at is null and not history_only and import_id is distinct from v_import
              order by occurred_at desc, id desc limit 1) = 'withdrawn', false)
          or exists (select 1 from consent_items ci join contacts c on c.workspace_id = ci.workspace_id and c.id = v_contact
              where ci.id = v_item and ci.template_key = 'marketing_email' and c.send_mail_off_at is not null);
      end if;
      v_extra := jsonb_build_object('imported', true, 'import_id', v_import) || case when v_hist then '{"history_only": true}'::jsonb else '{}'::jsonb end;
    end if;
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta, occurred_at, import_id, history_only)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta, v_occ, v_import, v_hist) returning id into v_ev;
    if v_hist then
      perform emit_event(p_ws, 'consent.granted', 'contact', v_contact, actor,
        jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal') || v_extra);
      perform set_config('quiry.consent_cmd', '', true);
      return jsonb_build_object('event_id', v_ev, 'history_only', true,
        'status', (select status from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item));
    end if;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at
      where (select (e.occurred_at, e.id) from consent_events e where e.id = consents.event_id) <= (v_occ, v_ev);
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal') || v_extra);
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;
