-- 동의 안내 발송 기록(요구 d946f88f). 처리 결과 통지(result), 재확인 안내(reconfirm), 변경 알림(change)이 같이 쓰는 보낸 기록이다.
-- 받는 사람, 시각, 결과(send_recipients 상태를 따라간다), 어느 동의(항목과 이벤트)에 대한 안내인지를 남기고, (고객, 항목, 종류, 주기 키)가 같으면 두 번 기록하지 않는다.
-- 선행: 20261214055000(동의 테이블), 20261207010000(send_recipients). 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리기: drop trigger send_recipients_notice_sync on public.send_recipients; drop function public.consent_notice_sync(), public.cmd_consent_notice(uuid, uuid, text, jsonb); drop table public.consent_notices;

create table if not exists public.consent_notices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid not null,
  item_id uuid not null,
  event_id bigint references public.consent_events(id) on delete set null,   -- 안내하는 동의 이벤트
  kind text not null check (kind in ('result', 'reconfirm', 'change')),
  cycle_key text not null check (btrim(cycle_key) <> ''),                    -- 같은 주기에 한 번만 보내는 기준(예: 재확인은 연도, 변경은 문구 버전 id)
  email text not null,
  recipient_id text references public.send_recipients(id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'skipped', 'failed', 'bounced')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  constraint consent_notices_item_fk foreign key (workspace_id, item_id) references public.consent_items (workspace_id, id) on delete cascade,
  constraint consent_notices_once unique (contact_id, item_id, kind, cycle_key)
);
create index if not exists consent_notices_contact_idx on public.consent_notices (workspace_id, contact_id, created_at desc);
create index if not exists consent_notices_recipient_idx on public.consent_notices (recipient_id) where recipient_id is not null;

alter table public.consent_notices enable row level security;
drop policy if exists ws_read on public.consent_notices;
create policy ws_read on public.consent_notices for select to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, null, array['send.read', 'send.write']));

-- 기록 함수. 같은 (고객, 항목, 종류, 주기 키)가 이미 있으면 거절한다(23505). 쓰기와 짝으로 이벤트를 남긴다.
create or replace function public.cmd_consent_notice(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_rec text := nullif(a->>'recipient_id', ''); v_status text;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  if p_action <> 'record' then raise exception '알 수 없는 안내 기록 동작이에요' using errcode = 'P0001'; end if;
  if v_rec is not null then
    select case when bounced_at is not null then 'bounced' else status end into v_status
      from send_recipients where id = v_rec and workspace_id = p_ws;
    if not found then raise exception '발송 대상을 찾을 수 없어요' using errcode = 'P0002'; end if;
  end if;
  begin
    insert into consent_notices (workspace_id, contact_id, item_id, event_id, kind, cycle_key, email, recipient_id, status, sent_at)
    values (p_ws, (a->>'contact_id')::uuid, (a->>'item_id')::uuid, nullif(a->>'event_id', '')::bigint, a->>'kind', a->>'cycle_key', a->>'email', v_rec,
      coalesce(v_status, 'queued'), (select sent_at from send_recipients where id = v_rec))
    returning id into v_id;
  exception when unique_violation then
    raise exception '이미 보낸 안내예요' using errcode = '23505';
  end;
  perform emit_event(p_ws, 'consent.notice_recorded', 'consent_notice', v_id, actor,
    jsonb_build_object('item_id', a->>'item_id', 'kind', a->>'kind', 'event_id', a->>'event_id', 'visibility', 'internal'));
  return jsonb_build_object('id', v_id, 'status', coalesce(v_status, 'queued'));
end $$;
revoke all on function public.cmd_consent_notice(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent_notice(uuid, uuid, text, jsonb) to service_role;

-- 발송 결과가 바뀌면 기록의 결과가 따라 바뀐다(반송은 bounced).
create or replace function public.consent_notice_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare v_s text := case when new.bounced_at is not null then 'bounced' else new.status end;
begin
  update consent_notices set status = v_s, sent_at = coalesce(new.sent_at, sent_at)
    where recipient_id = new.id and (status is distinct from v_s or sent_at is distinct from coalesce(new.sent_at, sent_at));
  return new;
end $$;
drop trigger if exists send_recipients_notice_sync on public.send_recipients;
create trigger send_recipients_notice_sync after update of status, bounced_at, sent_at on public.send_recipients
  for each row execute function public.consent_notice_sync();
