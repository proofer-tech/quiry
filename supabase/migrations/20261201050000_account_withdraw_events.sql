-- 계정 탈퇴 예약, 복구, 파기를 DB 명령 함수로 옮겨 상태 변경과 이벤트를 한 트랜잭션에 묶는다(결정이력 2026-12-01 "이벤트 페어").
-- 속했던 워크스페이스마다 member.withdrawn, member.restored, member.purged 이벤트(internal, 이름 없이 account_id 만)와
-- 처리 기록(permission, 3년)을 남긴다. 운영 적용은 사람 승인 뒤에 한다. 순서: 이 파일을 적용한 다음 코드를 배포한다.

-- 속한 워크스페이스마다 이벤트와 처리 기록 한 줄씩. p_status 가 null 이면 모든 멤버십이 대상이다.
create or replace function public.cmd_account_member_event(p_account uuid, p_type text, p_status text, p_payload jsonb default '{}'::jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $$
declare m record; n integer := 0;
begin
  for m in select workspace_id from memberships where account_id = p_account and (p_status is null or status = p_status) loop
    perform emit_event(m.workspace_id, p_type, 'account', p_account,
      jsonb_build_object('type','operator','id',p_account), p_payload || jsonb_build_object('visibility','internal'));
    insert into processing_log (workspace_id, account_id, actor_email, action, target_type, target_id, meta, kind, expires_at)
      values (m.workspace_id, p_account, null, 'permission.' || p_type, 'account', p_account::text, p_payload, 'permission', now() + interval '1095 days');
    n := n + 1;
  end loop;
  return n;
end $$;

-- 탈퇴 예약: 소유한 워크스페이스가 있으면 {blocked} 만 돌려주고 아무것도 바꾸지 않는다. 로그인 차단(auth ban)은 호출한 쪽이 이어서 한다.
create or replace function public.cmd_account_withdraw(p_account uuid) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare owned jsonb; c jsonb := '{}'::jsonb; n integer; v_now timestamptz := now();
begin
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name', name)), '[]'::jsonb) into owned
    from workspaces where owner_account_id = p_account and deleted_at is null;
  if jsonb_array_length(owned) > 0 then return jsonb_build_object('blocked', owned); end if;

  update accounts set deleted_at = v_now where id = p_account and deleted_at is null;
  get diagnostics n = row_count; if n > 0 then c := c || jsonb_build_object('accounts', n); end if;
  update api_tokens set revoked_at = v_now where created_by = p_account and revoked_at is null;
  get diagnostics n = row_count; if n > 0 then c := c || jsonb_build_object('api_tokens_revoked', n); end if;
  update oauth_tokens set revoked_at = v_now where account_id = p_account and revoked_at is null;
  get diagnostics n = row_count; if n > 0 then c := c || jsonb_build_object('oauth_tokens_revoked', n); end if;
  update subscriptions set enabled = false where account_id = p_account and enabled;
  get diagnostics n = row_count; if n > 0 then c := c || jsonb_build_object('subscriptions_off', n); end if;

  -- 이벤트는 멤버십을 바꾸기 전에 남긴다(active 인 것이 대상)
  perform cmd_account_member_event(p_account, 'member.withdrawn', 'active');
  update memberships set status = 'withdrawn' where account_id = p_account and status = 'active';
  get diagnostics n = row_count; if n > 0 then c := c || jsonb_build_object('memberships_inactive', n); end if;
  return jsonb_build_object('counts', c);
end $$;

-- 복구: deleted_at 비우기, 멤버십 되살리기, 워크스페이스마다 member.restored. 로그인 차단 해제는 호출한 쪽이 한다.
create or replace function public.cmd_account_restore(p_account uuid) returns integer
language plpgsql security definer set search_path to 'public'
as $$
declare n integer;
begin
  update accounts set deleted_at = null where id = p_account;
  update memberships set status = 'active' where account_id = p_account and status = 'withdrawn';
  get diagnostics n = row_count;
  perform cmd_account_member_event(p_account, 'member.restored', 'active');
  return n;
end $$;

revoke all on function public.cmd_account_member_event(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cmd_account_withdraw(uuid) from public, anon, authenticated;
revoke all on function public.cmd_account_restore(uuid) from public, anon, authenticated;
grant execute on function public.cmd_account_member_event(uuid, text, text, jsonb) to service_role;
grant execute on function public.cmd_account_withdraw(uuid) to service_role;
grant execute on function public.cmd_account_restore(uuid) to service_role;
notify pgrst, 'reload schema';
