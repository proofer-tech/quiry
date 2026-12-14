-- 메일마다 일반(general)과 광고(ad)를 꼭 고르게 한다(D11). 기본값은 없다.
-- 기존 행은 null 로 남아 깨지지 않고, 임시 저장이면 작성 화면에서 고르기 전에는 보낼 수 없다. 이미 보낸 행은 그대로 둔다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261207010000_send.sql.
alter table public.sends add column if not exists purpose text check (purpose in ('general', 'ad'));

-- cmd_send_update 가 patch 의 purpose 도 받는다(키가 있을 때만 바꾸고, 빈 문자열은 다시 고르지 않은 상태로 돌린다).
create or replace function public.cmd_send_update(p_ws uuid, p_id uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v sends;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'send_not_draft' using errcode = 'P0001'; end if;
  update sends set
    subject = left(coalesce(p_patch->>'subject', subject), 200),
    preheader = left(coalesce(p_patch->>'preheader', preheader), 200),
    blocks = coalesce(p_patch->'blocks', blocks),
    audience = coalesce(p_patch->'audience', audience),
    purpose = case when p_patch ? 'purpose' then nullif(p_patch->>'purpose', '') else purpose end,
    updated_at = now()
  where id = p_id;
end $$;
