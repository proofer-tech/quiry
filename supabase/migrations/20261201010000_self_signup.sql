-- 셀프 가입: 계정이 Free 워크스페이스와 첫 위젯을 직접 만든다.
-- Free 는 계정마다 소유한 워크스페이스 1개. 앱 코드의 확인만으로는 동시 요청이 둘 다 통과하므로 DB 함수가 계정 단위로 잠그고 확인한다.
-- 이 함수는 service role 만 부를 수 있다(서버 액션이 로그인 계정 id 를 넘긴다).

-- 위젯이 처음 로드된 시각(config 요청이 처음 닿은 때). 첫 설치 화면이 "붙었어요"로 바뀌는 신호다.
alter table public.widgets add column if not exists first_seen_at timestamptz;

create or replace function public.create_free_workspace(
  p_owner uuid, p_slug text, p_name text, p_widget_key text, p_widget_name text, p_origins text[]
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_w uuid;
begin
  perform pg_advisory_xact_lock(hashtext('self_signup:' || p_owner::text)); -- 같은 계정의 동시 생성을 직렬화
  if exists (select 1 from workspaces where owner_account_id = p_owner and plan = 'free' and deleted_at is null) then
    raise exception 'free_limit' using errcode = 'P0001';
  end if;
  -- 남용 방지: 삭제된 것까지 세어 한 시간에 3개를 넘기면 거절
  if (select count(*) from workspaces where owner_account_id = p_owner and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into workspaces (slug, name, owner_account_id, plan) values (p_slug, p_name, p_owner, 'free') returning id into v_ws; -- slug 중복은 23505
  insert into memberships (workspace_id, account_id, status) values (v_ws, p_owner, 'active');
  insert into widgets (workspace_id, key, name, display_name, allowed_origins) values (v_ws, p_widget_key, p_widget_name, p_widget_name, p_origins) returning id into v_w;
  return jsonb_build_object('workspace_id', v_ws, 'widget_id', v_w);
end $$;
revoke all on function public.create_free_workspace(uuid, text, text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.create_free_workspace(uuid, text, text, text, text, text[]) to service_role;
