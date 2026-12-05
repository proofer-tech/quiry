-- 링크마다 3초 이동 화면(/link/go)을 건너뛸지. 기본은 화면을 보여 준다(false).
-- Partner 요금제에서만 효력이 있다(판정은 src/lib/brand.ts skipScreenOf). Partner 에서 내려가면 저장값과 상관없이 화면을 보여 준다.
-- 기존 링크는 모두 false(화면 켬)로 시작한다. 이전에는 Partner 면 무조건 화면 없이 302 였다.
alter table public.links add column if not exists skip_screen boolean not null default false;

-- 만들기: p_skip_screen 을 더한다(기본값이 있어 앞선 앱 코드의 호출도 그대로 된다)
drop function if exists public.cmd_link_create(uuid, jsonb, text, text, text, jsonb, text, uuid);
create or replace function public.cmd_link_create(p_ws uuid, p_actor jsonb, p_hash text, p_name text, p_target text, p_params jsonb, p_qr_logo text, p_form uuid, p_skip_screen boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into links (workspace_id, hash, name, target_url, params, qr_logo, form_id, skip_screen, created_by)
  values (p_ws, p_hash, p_name, p_target, coalesce(p_params, '[]'), coalesce(p_qr_logo, 'workspace'), p_form, coalesce(p_skip_screen, false),
    case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
  returning id into v_id;
  perform emit_event(p_ws, 'link.created', 'link', v_id, p_actor,
    jsonb_build_object('link_id', v_id, 'hash', p_hash, 'name', p_name, 'target_url', p_target, 'params', coalesce(p_params, '[]'), 'form_id', p_form,
      'skip_screen', coalesce(p_skip_screen, false)));
  return v_id;
end $$;
revoke all on function public.cmd_link_create(uuid, jsonb, text, text, text, jsonb, text, uuid, boolean) from public, anon, authenticated;

-- 고치기: skip_screen 키를 더한다(name, target_url, params, qr_logo, status, skip_screen). 바뀐 키 목록을 이벤트에 남긴다
create or replace function public.cmd_link_update(p_ws uuid, p_actor jsonb, p_link uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v links; v_changed text[] := '{}';
begin
  select * into v from links where id = p_link and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'link_not_found' using errcode = 'P0002'; end if;
  if p_patch ? 'name' and p_patch->>'name' is distinct from v.name then v_changed := v_changed || 'name'::text; end if;
  if p_patch ? 'target_url' and p_patch->>'target_url' is distinct from v.target_url then v_changed := v_changed || 'target_url'::text; end if;
  if p_patch ? 'params' and p_patch->'params' is distinct from v.params then v_changed := v_changed || 'params'::text; end if;
  if p_patch ? 'qr_logo' and p_patch->>'qr_logo' is distinct from v.qr_logo then v_changed := v_changed || 'qr_logo'::text; end if;
  if p_patch ? 'status' and p_patch->>'status' is distinct from v.status then v_changed := v_changed || 'status'::text; end if;
  if p_patch ? 'skip_screen' and (p_patch->>'skip_screen')::boolean is distinct from v.skip_screen then v_changed := v_changed || 'skip_screen'::text; end if;
  if cardinality(v_changed) = 0 then return; end if;
  update links set
    name = coalesce(p_patch->>'name', name),
    target_url = coalesce(p_patch->>'target_url', target_url),
    params = coalesce(p_patch->'params', params),
    qr_logo = coalesce(p_patch->>'qr_logo', qr_logo),
    status = coalesce(p_patch->>'status', status),
    skip_screen = coalesce((p_patch->>'skip_screen')::boolean, skip_screen),
    -- 도착 주소가 바뀌면 사이트 이름과 파비콘을 다시 받는다
    meta_fetched_at = case when 'target_url' = any (v_changed) then null else meta_fetched_at end,
    site_name = case when 'target_url' = any (v_changed) then null else site_name end,
    favicon = case when 'target_url' = any (v_changed) then null else favicon end,
    updated_at = now()
  where id = p_link;
  perform emit_event(p_ws, 'link.updated', 'link', p_link, p_actor,
    jsonb_build_object('link_id', p_link, 'changed', to_jsonb(v_changed)));
end $$;
revoke all on function public.cmd_link_update(uuid, jsonb, uuid, jsonb) from public, anon, authenticated;
