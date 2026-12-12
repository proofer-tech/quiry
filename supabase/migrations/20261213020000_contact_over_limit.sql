-- Free 연락처 한도 정책 전환(티켓 fd7e3f5c, 요청 9ab72201). 12-01 의 "넘은 고객만 잠그기"(contacts.locked_at)를 대신한다.
-- 새 규칙: Free 워크스페이스의 연락처가 1,000명을 넘으면 워크스페이스 전체가 잠긴다(workspaces.contact_locked_at).
--   막힌 동안: 콘솔과 모든 서비스 화면 진입 불가(내보내기와 연락처 지우기만 열림), 예약 센드 발송 정지.
--   계속 받는 것: 위젯 문의, 폼 응답(워크스페이스 locked_at 은 건드리지 않는다. Free 1개 남기기 잠금과 별개다).
--   풀림: 연락처가 1,000명 이하가 되거나 plan 이 free 가 아니게 되면 자동으로 풀리고 센드 발송이 이어진다.
-- 고객 하나씩 잠그던 방식은 없앤다: 새 연락처에 locked_at 을 달지 않고 기존 locked_at 을 모두 푼다(이전 스크립트: scripts/migrate-contact-lock.sql).
-- 적용 순서: 이 마이그레이션을 먼저 적용하고 그 뒤에 앱 코드를 배포한다(코드가 workspaces.contact_locked_at 을 읽는다).
-- 선행: 20261201040000_contact_lock.sql, 20261201050001_contact_events.sql(emit_event), 20261207010000_send.sql.
alter table public.workspaces add column if not exists contact_locked_at timestamptz;

-- 새 연락처는 잠그지 않는다(워크스페이스 단위로만 잠근다).
create or replace function public.contacts_plan_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin return new; end $$;

-- 한 워크스페이스의 잠금을 현재 plan 과 연락처 수에 맞춘다. 병합되어 사라진 연락처(merged_into)는 세지 않는다.
-- 잠김과 풀림은 전환할 때 한 번씩 이벤트로 남긴다(workspace.contact_locked, workspace.contact_unlocked).
-- (기존 contacts_unlock(uuid, text)와 트리거 함수가 그대로 이 함수를 부른다. p_reason 은 이벤트에 싣는다.)
create or replace function public.contacts_unlock(p_ws uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int; v_at timestamptz;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  select contact_locked_at into v_at from workspaces where id = p_ws;
  v_n := 0;
  if v_plan = 'free' then
    select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null;
  end if;
  if v_n > 1000 and v_at is null then
    update workspaces set contact_locked_at = now() where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_locked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  elsif v_n <= 1000 and v_at is not null then
    update workspaces set contact_locked_at = null where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  end if;
end $$;
revoke all on function public.contacts_unlock(uuid, text) from public, anon, authenticated;

-- 삽입에도 같은 동기화를 건다(삭제, 병합, plan 변경 트리거는 20261201040000 에 있고 같은 함수를 부른다).
-- ponytail: 삽입 한 건마다 센다(기존 한도 트리거와 같은 비용). 대량 가져오기가 느려지면 문 단위 트리거로 바꾼다.
drop trigger if exists contacts_unlock_ins on public.contacts;
create trigger contacts_unlock_ins after insert on public.contacts for each row execute function public.contacts_unlock_trg();

-- 예약 센드 발송은 잠긴 동안 시작하지 않고(이미 시작한 것도 멈춘다), 풀리면 앱이 다시 큐에 넣는다.
create or replace function public.cmd_send_begin(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update sends set status = 'sending', started_at = coalesce(started_at, now())
  where id = p_id and status in ('scheduled', 'sending') and deleted_at is null and scheduled_at <= now()
    and send_is_on(sends.workspace_id)
    and not exists (select 1 from workspaces w where w.id = sends.workspace_id and w.contact_locked_at is not null);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 기존 데이터 이전: 고객별 잠금을 풀고 지금 1,000명을 넘는 Free 워크스페이스를 새 규칙으로 잠근다.
-- (같은 내용을 scripts/migrate-contact-lock.sql 로도 둔다. 이 마이그레이션이 이미 한 번 돌렸으면 두 번째는 바뀌는 것이 없다.)
update public.contacts set locked_at = null where locked_at is not null;
select public.contacts_unlock(id, 'migrate') from public.workspaces where plan = 'free';
