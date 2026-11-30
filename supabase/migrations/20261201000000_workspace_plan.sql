-- 워크스페이스 plan(free, partner)과 Free 연락처 한도. 한도는 contacts INSERT 트리거가 DB 에서 강제한다.
-- 위젯 유입(ensure_device), 임포트, 서버 코드의 직접 INSERT 가 모두 이 테이블을 지나므로 경로마다 검사하지 않는다.
-- Partner 는 프루퍼 운영이 협의 뒤 scripts/set-plan.sql 로 켠다. 결제 화면은 없다.
alter table public.workspaces
  add column if not exists plan text not null default 'free',
  add column if not exists contact_limit_notified_at timestamptz;
do $$ begin
  alter table public.workspaces add constraint workspaces_plan_valid check (plan in ('free', 'partner'));
exception when duplicate_object then null; end $$;

-- 1,001번째 신규 연락처만 거절한다. 병합되어 사라진 연락처(merged_into)는 세지 않는다.
-- 기존 연락처에 붙는 문의는 contacts INSERT 를 타지 않으므로 그대로 받는다.
create or replace function public.contacts_plan_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int;
begin
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || new.workspace_id::text)); -- 동시 INSERT 가 한도를 넘지 않게 직렬화
  select count(*) into v_n from contacts where workspace_id = new.workspace_id and merged_into is null;
  if v_n >= 1000 then
    raise exception 'contact_limit_reached' using errcode = 'P0001', hint = 'free plan allows 1000 contacts';
  end if;
  return new;
end $$;
drop trigger if exists contacts_plan_limit on public.contacts;
create trigger contacts_plan_limit before insert on public.contacts for each row execute function public.contacts_plan_limit();

-- 한도에 도달한 INSERT(1,000번째)가 성공한 직후 운영자 알림 잡을 한 번만 큐에 넣는다.
-- 거절되는 1,001번째 INSERT 는 롤백되어 여기서 큐에 못 넣으므로 도달 시점에 알린다. notified_at 이 중복을 막는다.
-- ponytail: 연락처를 지워 한도 아래로 내려가도 notified_at 을 되돌리지 않는다. 재알림이 필요하면 그때 초기화한다.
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
    begin perform q_send('jobs', jsonb_build_object('kind', 'contact_limit', 'workspace_id', new.workspace_id), 0);
    exception when others then null; end; -- 알림 실패가 연락처 생성을 막지 않게 한다
  end if;
  return null;
end $$;
drop trigger if exists contacts_plan_notify on public.contacts;
create trigger contacts_plan_notify after insert on public.contacts for each row execute function public.contacts_plan_notify();
