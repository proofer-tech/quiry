-- 첫 광고 책임 확인(D12): 확인한 사람과 시각을 발송 행에 남긴다. 워크스페이스의 첫 광고만 묻고, 이 열이 채워진 발송이 하나라도 있으면 그 뒤로는 묻지 않는다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214090000_send_purpose.sql. 되돌리기: alter table public.sends drop column ad_ack; drop function public.cmd_send_ad_ack(uuid, jsonb, uuid);
alter table public.sends add column if not exists ad_ack jsonb;

create or replace function public.cmd_send_ad_ack(p_ws uuid, p_actor jsonb, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from sends where id = p_id and workspace_id = p_ws) then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  update sends set ad_ack = jsonb_build_object('by', p_actor, 'at', now())
  where id = p_id and workspace_id = p_ws and purpose = 'ad' and ad_ack is null;
end $$;
revoke all on function public.cmd_send_ad_ack(uuid, jsonb, uuid) from public, anon, authenticated;
