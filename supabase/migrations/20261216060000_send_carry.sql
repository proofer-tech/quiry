-- SES 하루 한도 이월: 한도 때문에 남은 사람을 다음으로 미룬 발송에 이월 표시를 한다.
-- 되돌리기: drop function cmd_send_carry(uuid, boolean); alter table sends drop column carried_at;
alter table public.sends add column if not exists carried_at timestamptz;

create or replace function public.cmd_send_carry(p_id uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update sends set carried_at = case when p_on then coalesce(carried_at, now()) else null end where id = p_id;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.cmd_send_carry(uuid, boolean) from public, anon, authenticated;
grant execute on function public.cmd_send_carry(uuid, boolean) to service_role;
