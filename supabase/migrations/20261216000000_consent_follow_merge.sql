-- 고객이 합쳐지면(merged_into) 동의 이력을 남은 고객에게 옮기고, 항목별 지금 상태를 다시 정한다.
-- 이력(consent_events)은 지우지 않고 contact_id 만 옮긴다. 지금 상태는 occurred_at 이 가장 늦은 결정을 따르고, 같은 시각이면 event id 가 큰 쪽이다.
-- 옮긴 일은 consent.merged 신호로 남긴다. 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214060000_consent_cmd.sql.
-- 병합 트리거(깊이 2)의 UPDATE 는 통과시키되 바뀐 행(new)을 돌려줘야 반영된다. 직접 쓰기는 그대로 막힌다.
create or replace function public.consent_events_append_only() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() < 2 then
    raise exception '동의 이력은 추가만 할 수 있어요' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then return new; end if;
  return old;
end $$;

create or replace function public.consent_follow_merge() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform set_config('quiry.consent_cmd', '1', true);
  update consent_events set contact_id = new.merged_into where workspace_id = new.workspace_id and contact_id = new.id;
  get diagnostics v_n = row_count;
  -- 옛 고객의 상태 행은 파생값이라 지우고, 남은 고객의 상태를 이력에서 다시 만든다.
  delete from consents where workspace_id = new.workspace_id and contact_id = new.id;
  insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
  select distinct on (item_id) workspace_id, contact_id, item_id, kind, text_id, id, now()
    from consent_events where workspace_id = new.workspace_id and contact_id = new.merged_into
    order by item_id, occurred_at desc, id desc
  on conflict (workspace_id, contact_id, item_id) do update
    set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at;
  if v_n > 0 then
    perform emit_event(new.workspace_id, 'consent.merged', 'contact', new.merged_into, jsonb_build_object('type', 'system'),
      jsonb_build_object('from_contact_id', new.id, 'moved_events', v_n, 'visibility', 'internal'));
  end if;
  perform set_config('quiry.consent_cmd', '', true);
  return new;
end $$;
drop trigger if exists consent_follow_merge on public.contacts;
create trigger consent_follow_merge after update of merged_into on public.contacts
  for each row when (new.merged_into is not null and new.merged_into is distinct from old.merged_into)
  execute function public.consent_follow_merge();
revoke all on function public.consent_follow_merge() from public, anon, authenticated;
