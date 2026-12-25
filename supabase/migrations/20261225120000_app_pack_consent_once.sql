-- 개별팩 결제 동의는 결제 요청 한 번에만 쓴다(티켓 b6a6c477, 요구 9e6bb0ca). 운영 DB 에는 사람이 적용한다. 멱등. 선행: 20261225070000, 20261225104000, 20261225113000.
-- (1) 동의 기록에 묶음(pack_items: 정렬한 팩 코드를 +로 이은 값)과 금액(pack_amount, VAT 포함 합계), 카드 등록을 시작한 시각(card_requested_at)을 둔다. 증적 행은 지우지 않고 consumed_at 만 채운다.
-- (2) app_pack_consent_record: 새 동의 한 건을 만들고 id 를 돌려준다. 이전에 남은 개별팩 동의는 소진한다. app_pack_consent_void: 다른 경로가 카드 등록을 시작하면 남은 개별팩 동의를 소진한다.
-- (3) app_pack_charge_begin 은 동의 id(p_consent)를 받아 그 한 건이 이 워크스페이스의 소진되지 않은 30분 안 동의이고 묶음과 금액이 같을 때만 청구 행을 만들고 같은 트랜잭션에서 소진한다.
--     카드 등록을 거친 동의는 그 시작 뒤에 등록된 카드가 있어야 한다. 매달 갱신(app_pack_renew_begin)은 동의를 쓰지 않는다.
-- (4) Business+ 동의(business_consent_get, business_activate, business_charge_begin)는 개별팩 동의를 세지 않고 소진하지도 않는다.
alter table public.business_consents add column if not exists pack_items text;
alter table public.business_consents add column if not exists pack_amount int;
alter table public.business_consents add column if not exists card_requested_at timestamptz;
alter table public.business_consents add column if not exists consumed_at timestamptz;

-- 묶음 없는 옛 개별팩 동의는 어떤 청구에도 쓰지 못하게 소진으로 채운다.
update public.business_consents set consumed_at = now() where consumed_at is null and pack_items is null and version like 'app-pack-%';

create or replace function public.business_consent_get(p_ws uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from business_consents where workspace_id = p_ws and consumed_at is null and pack_items is null)
$$;

create or replace function public.business_activate(p_ws uuid, p_pay uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform business_activate_core(p_ws, p_pay);
  update business_consents set consumed_at = now() where workspace_id = p_ws and consumed_at is null and pack_items is null;
end $$;

-- business_charge_begin: 20261225113000 과 같고 동의 확인에 개별팩 동의를 세지 않는다(pack_items is null).
create or replace function public.business_charge_begin(p_ws uuid, p_cycle text, p_expected int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_amt int; v_id uuid; v_plan text; v_cancel timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select plan, plan_cancel_at into v_plan, v_cancel from workspaces where id = p_ws and deleted_at is null;
  if v_plan is null or v_cancel is not null then return null; end if;
  if p_cycle like 'init:%' then
    if v_plan = 'business' then return null; end if;
    if not exists (select 1 from business_consents where workspace_id = p_ws and consumed_at is null and pack_items is null) then return null; end if;
    if exists (select 1 from payments where workspace_id = p_ws and billing_cycle like 'init:%' and status in ('requested', 'unknown')) then return null; end if;
  end if;
  select price_won into v_amt from plans where code = 'business';
  if v_amt is null or v_amt <= 0 then return null; end if;
  if p_expected is not null and v_amt <> p_expected then return null; end if;
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle)
    values (p_ws, 'subscription', v_amt, v_amt - round(v_amt / 1.1)::int, 'requested', p_cycle)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  return jsonb_build_object('id', v_id, 'amount', v_amt);
end $$;

create or replace function public.app_pack_consent_record(p_ws uuid, p_account uuid, p_version text, p_packs text[], p_expected int, p_card_requested boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_items text; v_id uuid;
begin
  if coalesce(p_version, '') = '' or p_packs is null or coalesce(p_expected, 0) <= 0 then return null; end if;
  select string_agg(x, '+' order by x) into v_items from (select distinct unnest(p_packs) x) s;
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  update business_consents set consumed_at = now() where workspace_id = p_ws and consumed_at is null and pack_items is not null;
  insert into business_consents (workspace_id, account_id, version, pack_items, pack_amount, card_requested_at)
    values (p_ws, p_account, p_version, v_items, p_expected, case when p_card_requested then now() end) returning id into v_id;
  return v_id;
end $$;

create or replace function public.app_pack_consent_void(p_ws uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  update business_consents set consumed_at = now() where workspace_id = p_ws and consumed_at is null and pack_items is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 청구 시작: 20261225104000 과 같고 동의 한 건 확인과 소진이 더해졌다. 옛 시그니처는 지운다(동의 없이 부르는 옛 앱 코드는 함수가 없어 실패한다).
drop function if exists public.app_pack_charge_begin(uuid, text[], int, timestamptz);
create or replace function public.app_pack_charge_begin(p_ws uuid, p_packs text[], p_expected int default null, p_now timestamptz default now(), p_consent uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w workspaces; v_packs text[]; v_mode text; v_sum int; v_cred bigint; v_supply int; v_vat int; v_amt int; v_cycle text; v_id uuid; v_items jsonb;
  v_today date := (p_now at time zone 'Asia/Seoul')::date; v_renew date; v_start date; v_cyc int; v_left int; v_mfirst date; v_dim int; v_mleft int; c business_consents;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  select * into w from workspaces where id = p_ws and deleted_at is null;
  if not found or w.plan <> 'free' then return null; end if;
  select array_agg(distinct x order by x) into v_packs from unnest(p_packs) x;
  if v_packs is null or (select count(*) from app_packs where code = any (v_packs)) <> array_length(v_packs, 1) then return null; end if;
  if exists (select 1 from workspace_app_packs where workspace_id = p_ws and pack = any (v_packs)) then return null; end if;
  select sum(price_won), sum(monthly_credits), jsonb_agg(jsonb_build_object('pack', code, 'price', price_won) order by code)
    into v_sum, v_cred, v_items from app_packs where code = any (v_packs);
  if w.pack_renews_at is null then
    v_mode := 'start'; v_supply := v_sum; v_cycle := 'packinit:' || v_today;
  else
    v_mode := 'add'; v_cycle := 'add:' || v_today || ':' || array_to_string(v_packs, '+');
    v_renew := (w.pack_renews_at at time zone 'Asia/Seoul')::date;
    v_start := app_pack_cycle_start(v_renew, w.billing_anchor_day);
    v_cyc := v_renew - v_start;
    v_left := greatest(0, least(v_renew - v_today, v_cyc));
    v_supply := round(v_sum::numeric * v_left / v_cyc)::int;
    v_mfirst := date_trunc('month', v_today)::date;
    v_dim := (v_mfirst + interval '1 month')::date - v_mfirst;
    v_mleft := (v_mfirst + interval '1 month')::date - v_today;
    v_cred := round(v_cred::numeric * v_mleft / v_dim)::bigint;
  end if;
  v_vat := round(v_supply * 0.1)::int;
  v_amt := v_supply + v_vat;
  if p_expected is not null and v_amt <> p_expected then return null; end if;
  -- 동의 한 건: 이 워크스페이스, 소진되지 않음, 30분 안, 같은 묶음과 금액. 카드 등록을 거친 동의는 그 시작 뒤에 등록된 카드가 있어야 한다.
  select * into c from business_consents where id = p_consent and workspace_id = p_ws for update;
  if not found or c.consumed_at is not null or c.pack_items is null or c.consented_at < p_now - interval '30 minutes' then return null; end if;
  if c.pack_items <> array_to_string(v_packs, '+') or c.pack_amount <> v_amt then return null; end if;
  if c.card_requested_at is not null and not exists (select 1 from workspace_billing_cards k where k.workspace_id = p_ws and k.updated_at >= c.card_requested_at) then return null; end if;
  if v_mode = 'add' and v_amt < app_pack_min_charge() then
    update business_consents set consumed_at = now() where id = c.id;
    insert into workspace_app_packs (workspace_id, pack) select p_ws, unnest(v_packs) on conflict do nothing;
    perform app_pack_grant(p_ws, v_cred, null, p_now, 'add_free');
    return jsonb_build_object('id', null, 'activated', true, 'amount', v_amt, 'supply', v_supply, 'vat', v_vat, 'mode', v_mode, 'credits', v_cred, 'packs', v_packs);
  end if;
  insert into payments (workspace_id, kind, amount, vat, status, billing_cycle, pack_items, pack_mode, pack_supply, pack_credits, created_at)
    values (p_ws, 'app_pack', v_amt, v_vat, 'requested', v_cycle, v_items, v_mode, v_supply, v_cred, p_now)
    on conflict (workspace_id, billing_cycle) where billing_cycle is not null and status in ('requested', 'paid', 'unknown') do nothing returning id into v_id;
  if v_id is null then return null; end if;
  update business_consents set consumed_at = now() where id = c.id;
  return jsonb_build_object('id', v_id, 'activated', false, 'amount', v_amt, 'supply', v_supply, 'vat', v_vat, 'mode', v_mode, 'credits', v_cred, 'packs', v_packs);
end $$;

revoke all on function public.app_pack_consent_record(uuid, uuid, text, text[], int, boolean), public.app_pack_consent_void(uuid), public.app_pack_charge_begin(uuid, text[], int, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.app_pack_consent_record(uuid, uuid, text, text[], int, boolean), public.app_pack_consent_void(uuid), public.app_pack_charge_begin(uuid, text[], int, timestamptz, uuid) to service_role;
