-- Business 해지 예약과 취소, 카드 삭제(티켓 f0f48d25, 요청 83ef5309). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222090000_business_billing.sql, 20261224000000_payapp_billing_card.sql.
-- 적용 순서: 이 파일 -> 앱 배포. 앱이 먼저 나가도 콘솔은 깨지지 않는다(상태 조회는 컬럼이 없으면 해지 예약 없음으로 읽고, 해지와 취소와 카드 삭제만 이 파일이 없으면 실패한다).
-- 해지 예약: plan_cancel_at 에 해지가 효력을 내는 시각(= 그때의 plan_renews_at)을 둔다. null 이면 예약 없음.
-- 정기 작업은 plan_cancel_at 이 있는 워크스페이스를 결제하지 않고, 그 시각이 지나면 business_cancel_expire 가 free 로 내린다.
alter table public.workspaces add column if not exists plan_cancel_at timestamptz;
comment on column public.workspaces.plan_cancel_at is 'Business 해지 예약. 이 시각(다음 결제일)부터 결제하지 않고 free 로 내린다. null 이면 예약 없음.';

-- 해지 예약. business 이고 다음 결제일이 있어야 한다. 이미 예약돼 있으면 그대로(already). 반환: scheduled | already | not_business
create or replace function public.business_cancel_schedule(p_ws uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w workspaces;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null for update;
  if not found or w.plan <> 'business' then return 'not_business'; end if;
  if w.plan_cancel_at is not null then return 'already'; end if;
  update workspaces set plan_cancel_at = coalesce(plan_renews_at, now()) where id = p_ws returning * into w;
  perform emit_event(p_ws, 'workspace.cancel_scheduled', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_actor),
    jsonb_build_object('effective_at', w.plan_cancel_at, 'visibility', 'internal', 'console', true));
  return 'scheduled';
end $$;

-- 해지 취소. 예약이 없으면 none. 반환: undone | none
create or replace function public.business_cancel_undo(p_ws uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w workspaces;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null for update;
  if not found or w.plan_cancel_at is null then return 'none'; end if;
  update workspaces set plan_cancel_at = null where id = p_ws;
  perform emit_event(p_ws, 'workspace.cancel_undone', 'workspace', p_ws, jsonb_build_object('type', 'operator', 'id', p_actor),
    jsonb_build_object('was_effective_at', w.plan_cancel_at, 'visibility', 'internal', 'console', true));
  return 'undone';
end $$;

-- 해지일이 지난 Business 를 free 로 내린다. plan 변경이 기존 잠금 트리거를 탄다(credit_billing_expire 와 같은 경로).
create or replace function public.business_cancel_expire(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from workspaces where plan = 'business' and plan_cancel_at is not null and plan_cancel_at <= p_now and deleted_at is null order by id loop
    perform pg_advisory_xact_lock(hashtext('credit:' || r.id::text));
    update workspaces set plan = 'free', billing_state = null, plan_grace_until = null, plan_renews_at = null, plan_cancel_at = null where id = r.id;
    perform emit_event(r.id, 'workspace.plan_downgraded', 'workspace', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'cancelled', 'console', true));
    n := n + 1;
  end loop;
  return n;
end $$;

-- 저장한 카드 삭제(PayApp billDelete 가 성공한 뒤 앱이 부른다). 카드 표에서 지우고 같은 트랜잭션에서 이벤트를 남긴다. 반환: deleted | none
create or replace function public.billing_card_delete(p_ws uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c workspace_billing_cards;
begin
  delete from workspace_billing_cards where workspace_id = p_ws returning * into c;
  if not found then return 'none'; end if;
  perform emit_event(p_ws, 'billing.card_deleted', 'billing_card', p_ws, jsonb_build_object('type', 'operator', 'id', p_actor),
    jsonb_build_object('card_name', c.card_name, 'card_mask', c.card_mask, 'visibility', 'internal'));
  return 'deleted';
end $$;

revoke all on function public.business_cancel_schedule(uuid, uuid), public.business_cancel_undo(uuid, uuid),
  public.business_cancel_expire(timestamptz), public.billing_card_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.business_cancel_schedule(uuid, uuid), public.business_cancel_undo(uuid, uuid),
  public.business_cancel_expire(timestamptz), public.billing_card_delete(uuid, uuid) to service_role;
