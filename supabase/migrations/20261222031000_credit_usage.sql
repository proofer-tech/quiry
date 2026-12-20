-- 설정 > 요금제 화면용 읽기 함수(티켓 04271e62). 장부를 고치지 않는다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222030000_credit_ledger.sql.

-- 기간 안의 미터별 사용량: credits 는 차감에서 반환을 뺀 순 사용 크레딧, qty 는 순 사용이 남은 이벤트(ref) 수.
create or replace function public.credit_usage(p_ws uuid, p_from timestamptz, p_to timestamptz)
returns table (meter text, qty bigint, credits bigint)
language sql stable security definer set search_path = public as $$
  with per_ref as (
    select l.meter, l.ref_type, l.ref_id, -sum(l.delta) as net
    from credit_ledger l
    where l.workspace_id = p_ws and l.reason in ('consume', 'refund') and l.created_at >= p_from and l.created_at < p_to and l.meter is not null
    group by l.meter, l.ref_type, l.ref_id
  )
  select meter, count(*)::bigint, sum(net)::bigint from per_ref where net > 0 group by meter
$$;

-- 사용 기록 한 쪽: id 가 p_before 보다 작은 줄을 최신순으로 p_limit 개. bal 은 그 줄 직후 잔액(현재 잔액에서 더 새 줄의 delta 를 되감아 구한다).
-- p_meter 가 'pack' 이면 충전(pack 묶음 지급)만, null 이면 전체. 소멸과 월 지급 줄도 전체에는 나온다.
create or replace function public.credit_log(p_ws uuid, p_from timestamptz, p_to timestamptz, p_meter text, p_before bigint, p_limit int)
returns table (id bigint, created_at timestamptz, reason text, meter text, ref_type text, ref_id text, delta bigint, rate int, bal bigint)
language sql stable security definer set search_path = public as $$
  with w as (select credit_balance from workspaces where id = p_ws),
  x as (
    select l.id, l.created_at, l.reason, l.meter, l.ref_type, l.ref_id, l.delta, l.rate, l.bucket_id,
           (select credit_balance from w) - coalesce(sum(l.delta) over (order by l.id desc rows between unbounded preceding and 1 preceding), 0) as bal
    from credit_ledger l where l.workspace_id = p_ws
  )
  select x.id, x.created_at, x.reason, x.meter, x.ref_type, x.ref_id, x.delta, x.rate, x.bal
  from x left join credit_buckets b on b.id = x.bucket_id
  where x.created_at >= p_from and x.created_at < p_to
    and (p_before is null or x.id < p_before)
    and (p_meter is null or (p_meter = 'pack' and x.reason = 'grant' and b.kind = 'pack') or x.meter = p_meter)
  order by x.id desc limit least(greatest(p_limit, 1), 200)
$$;

revoke all on function public.credit_usage(uuid, timestamptz, timestamptz), public.credit_log(uuid, timestamptz, timestamptz, text, bigint, int) from public, anon, authenticated;
grant execute on function public.credit_usage(uuid, timestamptz, timestamptz), public.credit_log(uuid, timestamptz, timestamptz, text, bigint, int) to service_role;
