-- 환불 금액 계산(읽기 전용). 절차는 온톨로지 운영/환불-처리.md.
-- psql "$DB" -v pay=<payments.id> [-v packs=term,link] [-v at='2026-12-26 10:00+09'] -f scripts/refund-quote.sql
\set ON_ERROR_STOP 1
\if :{?packs}
\else
  \set packs ''
\endif
\if :{?at}
\else
  \set at ''
\endif
with a as (
  select coalesce(nullif(:'at', '')::timestamptz, now()) as at, string_to_array(nullif(replace(:'packs', ' ', ''), ''), ',') as packs
), p as (
  select * from payments where id = :'pay' and kind in ('subscription', 'app_pack')
), items as (
  select i->>'pack' as pack, (i->>'price')::numeric as price, k.monthly_credits from p cross join jsonb_array_elements(p.pack_items) i join app_packs k on k.code = i->>'pack'
), base as (
  select p.*, a.at,
    -- 팩 여러 개를 한 번에 결제했으면 환불하는 팩의 값만큼만
    case when p.kind = 'subscription' then p.amount::numeric
      else p.amount * (select coalesce(sum(price) filter (where a.packs is null or pack = any (a.packs)), 0) / sum(price) from items) end as base_won,
    case when p.kind = 'subscription' then (select monthly_credits from plans where code = 'business')::numeric
      when p.pack_mode in ('start', 'add') then p.pack_credits::numeric
      else (select sum(monthly_credits) from items) end as monthly
  from p, a
), used as (
  -- 결제 뒤 요청 시각까지 매달 크레딧(base, grant 묶음)에서 쓴 양. 충전 묶음(pack)은 뺀다.
  select coalesce(-sum(l.delta), 0) as used from base x
    join credit_ledger l on l.workspace_id = x.workspace_id and l.reason = 'consume' and l.created_at >= x.paid_at and l.created_at <= x.at
    join credit_buckets b on b.id = l.bucket_id and b.kind <> 'pack'
)
select m.id as pay, m.workspace_id, m.provider_ref as mul_no, m.kind, m.pack_mode, m.amount, round(m.base_won)::int as base_won, m.paid_at, m.at as requested_at,
  m.at <= m.paid_at + interval '7 days' as within_7d, m.monthly::bigint as monthly_credits, u.used::bigint as used_credits,
  (select coalesce(sum(won), 0) from payment_cancels c where c.payment_id = m.id) as already_cancelled,
  case when m.at > m.paid_at + interval '7 days' then 0
    when m.pack_mode = 'add' and u.used > 0 then null
    else ceil(m.base_won * greatest(0, m.monthly - u.used) / m.monthly)::int end as refund_won,
  case when m.pack_mode = 'add' and u.used > 0 then
    '일할 결제: 손으로 정한다. 지급 묶음에 남은 양 ' || coalesce((select sum(remaining) || ' / ' || sum(amount) from credit_buckets where payment_id = m.id), '없음') end as note
from base m, used u;
