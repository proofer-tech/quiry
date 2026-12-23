-- ref 별 일자 집계: 임시 워크스페이스 생성 수와 계정 연결 수 (install_ref_daily 와 같은 구조, 한국 시간 일자)
create or replace view public.claimable_ref_daily as
select day, ref, sum(created)::int as created, sum(claimed)::int as claimed from (
  select (created_at at time zone 'Asia/Seoul')::date as day, coalesce(ref, '') as ref, 1 as created, 0 as claimed from public.claimables
  union all
  select (claimed_at at time zone 'Asia/Seoul')::date, coalesce(ref, ''), 0, 1 from public.claimables where claimed_at is not null
) e group by 1, 2;
alter view public.claimable_ref_daily set (security_invoker = on);
revoke all on public.claimable_ref_daily from anon, authenticated;
