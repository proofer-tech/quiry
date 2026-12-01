-- Free 연락처 한도: 1,000명을 넘으면 거절하지 않고 받아 두되 locked_at 을 달아 콘솔에서 열람과 응대만 막는다.
-- 풀기: Partner 로 바뀌면 전부, 연락처가 줄어 1,000명 아래가 되면 먼저 잠긴 순서로 빈 자리만큼.
-- 적용 순서: 이 마이그레이션을 먼저 적용하고 그 뒤에 앱 코드를 배포한다(코드가 contacts.locked_at 을 읽는다).
alter table public.contacts add column if not exists locked_at timestamptz;
create index if not exists contacts_locked_idx on public.contacts (workspace_id, locked_at) where locked_at is not null;

-- 1,001번째부터는 거절하지 않고 잠근다. 병합되어 사라진 연락처(merged_into)는 세지 않는다.
create or replace function public.contacts_plan_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int;
begin
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || new.workspace_id::text)); -- 동시 INSERT 가 같은 번호를 받지 않게 직렬화
  select count(*) into v_n from contacts where workspace_id = new.workspace_id and merged_into is null;
  if v_n >= 1000 then new.locked_at := now(); end if;
  return new;
end $$;

-- 한 워크스페이스의 잠금을 현재 plan 과 인원에 맞게 푼다.
-- ponytail: 삭제 한 건마다 한 번 돈다. 대량 삭제가 잦아지면 문 단위 트리거로 바꾼다.
create or replace function public.contacts_unlock(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_free int;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  if v_plan <> 'free' then
    update contacts set locked_at = null where workspace_id = p_ws and locked_at is not null;
    return;
  end if;
  select 1000 - count(*) into v_free from contacts where workspace_id = p_ws and merged_into is null;
  if v_free > 0 then
    update contacts set locked_at = null where id in (
      select id from contacts where workspace_id = p_ws and locked_at is not null and merged_into is null
      order by locked_at, created_at, id limit v_free);
  end if;
end $$;

create or replace function public.contacts_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contacts_unlock(coalesce(new.workspace_id, old.workspace_id));
  return null;
end $$;
drop trigger if exists contacts_unlock_del on public.contacts;
create trigger contacts_unlock_del after delete on public.contacts for each row execute function public.contacts_unlock_trg();
drop trigger if exists contacts_unlock_merge on public.contacts;
create trigger contacts_unlock_merge after update of merged_into on public.contacts for each row
  when (new.merged_into is not null and old.merged_into is null) execute function public.contacts_unlock_trg();

create or replace function public.workspaces_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform contacts_unlock(new.id); return null; end $$;
drop trigger if exists workspaces_plan_unlock on public.workspaces;
create trigger workspaces_plan_unlock after update of plan on public.workspaces for each row
  when (old.plan is distinct from new.plan) execute function public.workspaces_unlock_trg();
-- contacts_plan_notify(운영자 알림)는 그대로 둔다.
