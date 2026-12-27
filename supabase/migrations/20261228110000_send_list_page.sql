-- 발송 목록의 순서와 쪽 나누기(티켓 1f24f5f1, 요구 736ffb4d 번호 10). 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 읽기 함수 하나를 더할 뿐이라 예전 앱 코드는 그대로 돈다.
-- 선행: 20261213000000_send_deliveries.sql, 20261228090000_import_sends.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL(앱 코드를 먼저 되돌린 뒤):
--   drop function public.send_list_page(uuid, text, boolean, boolean, timestamptz, uuid, int, int);

-- 순서는 보낸 날, 없으면 예약한 날, 그것도 없으면 만든 날(at)이 늦은 것부터다.
-- p_sys 면 시스템 알림(send_deliveries)을 전체와 보냄에 섞는다. p_imported 는 가져온 발송만(true), 뺀 것만(false).
-- p_before_at, p_before_id 를 주면 그 줄 다음부터다(MCP cursor). p_offset 은 콘솔의 쪽 번호다.
create or replace function public.send_list_page(p_ws uuid, p_tab text default 'all', p_sys boolean default false, p_imported boolean default null,
  p_before_at timestamptz default null, p_before_id uuid default null, p_offset int default 0, p_limit int default 20)
returns table (id uuid, sys boolean, at timestamptz) language sql stable set search_path = public as $$
  select x.id, x.sys, x.at from (
    select s.id, false as sys, coalesce(s.sent_at, s.scheduled_at, s.created_at) as at from sends s
      where s.workspace_id = p_ws and s.deleted_at is null
        and case p_tab when 'scheduled' then s.status in ('scheduled', 'sending') when 'sent' then s.status = 'sent' when 'draft' then s.status = 'draft' else true end
        and (p_imported is null or (s.import_id is not null) = p_imported)
    union all
    select d.id, true, d.sent_at from send_deliveries d
      where p_sys and p_tab in ('all', 'sent') and d.workspace_id = p_ws and d.status = 'sent' and d.sent_at is not null
  ) x
  where p_before_at is null or (x.at, x.id) < (p_before_at, p_before_id)
  order by x.at desc, x.id desc
  offset greatest(p_offset, 0) limit greatest(p_limit, 0)
$$;
revoke all on function public.send_list_page(uuid, text, boolean, boolean, timestamptz, uuid, int, int) from public, anon, authenticated;
grant execute on function public.send_list_page(uuid, text, boolean, boolean, timestamptz, uuid, int, int) to service_role;
