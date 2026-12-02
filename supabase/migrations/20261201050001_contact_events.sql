-- Free 한도를 이벤트 페어로 맞춘다: 상태 변화와 이벤트를 한 트랜잭션에서 남기고, 운영자 알림은 이벤트 소비자가 보낸다.
-- 방송 payload 누출도 막는다: 잠긴 연락처의 문의 이벤트는 운영자 Realtime 방송에서 preview, 이름, 페이지 주소를 뺀다.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다(코드가 contact_limit_mailed_at 을 읽고 새 이벤트를 소비한다).
-- 선행: 20261201040000_contact_lock.sql 이 먼저 적용되어 있어야 한다.

-- 알림 메일을 보냈다는 표지. 같은 workspace.contact_limit_reached 이벤트가 두 번 와도 한 번만 보내게 소비자가 먼저 선점한다.
alter table public.workspaces add column if not exists contact_limit_mailed_at timestamptz;
update public.workspaces set contact_limit_mailed_at = contact_limit_notified_at where contact_limit_notified_at is not null and contact_limit_mailed_at is null;

-- 1,001번째부터 잠글 때 contact.locked 를 같은 트랜잭션에서 남긴다. payload 에 개인정보는 없다.
create or replace function public.contacts_plan_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int;
begin
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || new.workspace_id::text)); -- 동시 INSERT 가 같은 번호를 받지 않게 직렬화
  select count(*) into v_n from contacts where workspace_id = new.workspace_id and merged_into is null;
  if v_n >= 1000 then
    new.locked_at := now();
    perform emit_event(new.workspace_id, 'contact.locked', 'contact', new.id, jsonb_build_object('type','system'),
      jsonb_build_object('contact_id', new.id, 'visibility', 'internal'));
  end if;
  return new;
end $$;

-- 처음 1,000명에 닿을 때 한 번 workspace.contact_limit_reached 를 남긴다(notified_at 이 중복을 막는다). 알림 발송은 소비자가 한다.
create or replace function public.contacts_plan_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int; v_hit boolean;
begin
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return null; end if;
  select count(*) into v_n from contacts where workspace_id = new.workspace_id and merged_into is null;
  if v_n < 1000 then return null; end if;
  update workspaces set contact_limit_notified_at = now() where id = new.workspace_id and contact_limit_notified_at is null returning true into v_hit;
  if v_hit then
    perform emit_event(new.workspace_id, 'workspace.contact_limit_reached', 'workspace', new.workspace_id, jsonb_build_object('type','system'),
      jsonb_build_object('workspace_id', new.workspace_id, 'limit', 1000, 'visibility', 'internal'));
  end if;
  return null;
end $$;

-- 풀 때 contact.unlocked 를 같은 트랜잭션에서 남긴다. 사유: plan_changed(요금제 변경), slot_freed(빈 자리).
drop function if exists public.contacts_unlock(uuid);
create or replace function public.contacts_unlock(p_ws uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_free int; v_id uuid;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  if v_plan <> 'free' then v_free := 2147483647;
  else select 1000 - count(*) into v_free from contacts where workspace_id = p_ws and merged_into is null; end if;
  if v_free <= 0 then return; end if;
  for v_id in
    update contacts set locked_at = null where id in (
      select id from contacts where workspace_id = p_ws and locked_at is not null and (v_plan <> 'free' or merged_into is null)
      order by locked_at, created_at, id limit v_free) returning id
  loop
    perform emit_event(p_ws, 'contact.unlocked', 'contact', v_id, jsonb_build_object('type','system'),
      jsonb_build_object('contact_id', v_id, 'reason', p_reason, 'visibility', 'internal'));
  end loop;
end $$;

create or replace function public.contacts_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contacts_unlock(coalesce(new.workspace_id, old.workspace_id), 'slot_freed');
  return null;
end $$;

create or replace function public.workspaces_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform contacts_unlock(new.id, 'plan_changed'); return null; end $$;

-- 운영자 Realtime 방송: 잠긴 연락처의 문의 이벤트는 허용한 키만 싣고 locked: true 를 붙인다(preview, 이름, 페이지 주소 제외).
-- 고객 채널(contact:<id>)은 고객 본인 데이터라 원본 그대로 보낸다.
-- ponytail: 이벤트마다 conversations 조인 1회. 부하가 보이면 payload 에 locked 를 emit 시점에 싣는다.
create or replace function public.on_event_inserted() returns trigger
language plpgsql security definer set search_path = public as $function$
declare v_msg jsonb; v_op jsonb; v_locked boolean := false; v_k text; v_safe jsonb := '{}'::jsonb;
begin
  perform pgmq.send('events', jsonb_build_object('event_id', new.id, 'type', new.type));
  v_msg := jsonb_build_object('id', new.id, 'type', new.type, 'aggregate_type', new.aggregate_type,
    'aggregate_id', new.aggregate_id, 'payload', new.payload, 'at', new.created_at);
  v_op := v_msg;
  if new.type in ('message.created', 'conversation.opened', 'conversation.reopened') then
    select (c.locked_at is not null) into v_locked from conversations v join contacts c on c.id = v.contact_id where v.id = new.aggregate_id;
    if coalesce(v_locked, false) then
      foreach v_k in array array['conversation_id','contact_id','message_id','sender_type','kind','created_at','widget_id'] loop
        if new.payload ? v_k then v_safe := v_safe || jsonb_build_object(v_k, new.payload->v_k); end if;
      end loop;
      v_op := jsonb_set(v_msg, '{payload}', v_safe || jsonb_build_object('locked', true));
    end if;
  end if;
  perform realtime.send(v_op, new.type, 'op:' || new.workspace_id::text, true);
  if new.payload ? 'contact_id' and coalesce(new.payload->>'visibility', 'public') = 'public' then
    perform realtime.send(v_msg, new.type, 'contact:' || (new.payload->>'contact_id'), true);
  end if;
  perform public.wake_worker('event');
  return new;
end $function$;
