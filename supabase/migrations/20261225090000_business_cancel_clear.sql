-- 티켓 71fa58eb: Business 가 해지 예약 밖의 경로(결제 전액 취소, 유예 만료)로 Free 가 돼도 plan_cancel_at 이 남아
-- business_charge_begin 이 막히고, 다시 Business 가 되면 옛 해지 예약으로 강등되던 문제를 고친다.
-- 선행: 20261225030000_business_cancel.sql. Business 에서 다른 요금제로 내려가는 모든 갱신에서 plan_cancel_at 을 함께 지운다.
create or replace function public.workspaces_clear_cancel_at() returns trigger language plpgsql as $$
begin
  if old.plan = 'business' and new.plan is distinct from 'business' then new.plan_cancel_at := null; end if;
  return new;
end $$;
drop trigger if exists workspaces_clear_cancel_at on public.workspaces;
create trigger workspaces_clear_cancel_at before update of plan on public.workspaces
  for each row execute function public.workspaces_clear_cancel_at();
-- 이미 Free 로 내려가 예약만 남은 워크스페이스를 정리한다.
update public.workspaces set plan_cancel_at = null where plan <> 'business' and plan_cancel_at is not null;
