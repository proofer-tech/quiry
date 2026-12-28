-- 같은 파일의 겹치는 가져오기 막기(티켓 5d9b2eaa, QA cbf2593d). 계약: docs/import.md 1절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. p_planned 는 기본값이 있어 예전 앱 코드는 그대로 돈다(판정도 하지 않는다).
--   운영 적용은 사람 승인 뒤에 한다.
-- 되돌리는 SQL(이 인자를 쓰는 앱 코드를 먼저 되돌린 뒤):
--   drop function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int, timestamptz);
--   그리고 20261228020000 의 1) 절(cmd_import_begin, revoke, grant)을 다시 적용한다.

drop function if exists public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int);
create or replace function public.cmd_import_begin(p_account uuid, p_ws uuid, p_kind text, p_file text, p_via text default 'console', p_form uuid default null,
  p_token uuid default null, p_expires timestamptz default null, p_sha256 text default null, p_rows int default null, p_new int default null,
  p_planned timestamptz default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_lim bigint; v_n int;
begin
  if p_kind not in ('contacts', 'conversations', 'form_responses') then raise exception 'bad_import_kind'; end if;
  if not account_has_permission(p_account, p_ws, import_perm(p_kind)) then raise exception 'forbidden:%', import_perm(p_kind); end if;
  if p_kind = 'form_responses' and not exists (select 1 from forms where id = p_form and workspace_id = p_ws) then raise exception 'form_not_found'; end if;
  -- p_planned(계획이 DB 를 읽기 시작한 시각) 뒤에 시작했거나 끝난 같은 파일의 가져오기가 있으면, 이 계획은 그 결과를 모르고 만든 것이라 거절한다.
  -- 잠금이 있어 동시에 온 두 시작 가운데 뒤의 것은 앞의 것이 커밋한 줄을 본다. 되돌린 가져오기는 세지 않는다.
  if p_sha256 is not null and p_planned is not null then
    perform pg_advisory_xact_lock(hashtext('import_file:' || p_ws::text || ':' || p_sha256));
    -- 같은 계획의 0번 조각이 겹쳐 온 것은 그 가져오기를 이어 간다
    if p_token is not null then
      select id into v_id from imports where workspace_id = p_ws and plan_token = p_token and status <> 'undone';
      if found then return v_id; end if;
    end if;
    if exists (select 1 from imports where workspace_id = p_ws and kind = p_kind and file_sha256 = p_sha256
        and (p_kind <> 'form_responses' or form_id = p_form) and status <> 'undone' and coalesce(applied_at, created_at) > p_planned) then
      raise exception 'import_same_file';
    end if;
  end if;
  -- p_new 가 없으면(예전 앱 코드) 막지 않는다. 잠금과 세는 조건은 contacts_unlock 과 같다.
  if p_new is not null then
    perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
    v_lim := plan_value(p_ws, 'contact_limit');
    if v_lim is not null then
      select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null and not draft and deleted_at is null;
      if v_n + greatest(p_new, 0) > v_lim then raise exception 'over_limit:%:%', v_n + greatest(p_new, 0), v_lim; end if;
    end if;
  end if;
  insert into imports (workspace_id, kind, file_name, account_id, via, form_id, plan_token, plan_expires_at, file_sha256, file_rows)
  values (p_ws, p_kind, left(p_file, 200), p_account, p_via, case when p_kind = 'form_responses' then p_form end, p_token, p_expires, p_sha256, p_rows)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int, timestamptz) from public, anon, authenticated;
grant execute on function public.cmd_import_begin(uuid, uuid, text, text, text, uuid, uuid, timestamptz, text, int, int, timestamptz) to service_role;
