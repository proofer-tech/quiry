-- 운영자용 AI 유입 뷰 3개(티켓 14f9394f). 멱등. service role 만 읽는다. 운영 DB 에는 사람이 적용한다.
-- 일자는 한국 시간 기준.
-- 1) 일별, 호스트별 읽기 수. kind 는 llms(/llms.txt) 와 manual(매뉴얼 .md)로 나눈다
create or replace view public.ai_reads_daily_host as
select (at at time zone 'Asia/Seoul')::date as day, host,
       case when path = '/llms.txt' then 'llms' else 'manual' end as kind, count(*) as reads
from public.ai_reads group by 1, 2, 3;
-- 2) 일별, AI 종류별 읽기 수(other 포함)
create or replace view public.ai_reads_daily_kind as
select (at at time zone 'Asia/Seoul')::date as day, ai_kind, count(*) as reads
from public.ai_reads group by 1, 2;
-- 3) 일별, ref 별 첫 설치 사이트 수(widgets.install_ref 가 처음 남은 날)
create or replace view public.install_ref_daily as
select (install_ref_at at time zone 'Asia/Seoul')::date as day, install_ref, count(*) as sites
from public.widgets where install_ref is not null group by 1, 2;
alter view public.ai_reads_daily_host set (security_invoker = on);
alter view public.ai_reads_daily_kind set (security_invoker = on);
alter view public.install_ref_daily set (security_invoker = on);
revoke all on public.ai_reads_daily_host, public.ai_reads_daily_kind, public.install_ref_daily from anon, authenticated;
