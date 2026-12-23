-- 개별팩(app_packs, 티켓 847a3528, 설계/크레딧과-플랜.md 15절). 멱등. 운영 DB 에는 사람이 적용한다.
-- 개별팩은 앱 하나의 Business 다. 가격과 매달 크레딧은 아래 app_packs 시드 한 줄이 단일 출처이고 앱의 SEED(src/lib/plan-table.ts)와 같아야 한다
-- (scripts/test-plan-table.ts 가 이 파일을 읽어 맞춘다). 기존 credit_packs(충전 묶음)와 다른 표다.
create table if not exists public.app_packs (
  code text primary key,
  app text not null,
  price_won int not null,
  monthly_credits bigint not null
);
create table if not exists public.workspace_app_packs (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pack text not null references public.app_packs(code),
  enabled_at timestamptz not null default now(),
  primary key (workspace_id, pack)
);
alter table public.app_packs enable row level security;
alter table public.workspace_app_packs enable row level security;
revoke all on public.app_packs, public.workspace_app_packs from anon, authenticated;

insert into public.app_packs (code, app, price_won, monthly_credits) values
  ('chat', 'chat', 29000, 590000),
  ('send', 'send', 29000, 590000),
  ('form', 'form', 19000, 390000),
  ('term', 'term', 14900, 300000),
  ('link', 'link', 9900, 200000)
on conflict (code) do nothing;

-- features.app_pack: 그 기능을 여는 개별팩. null 이면 개별팩으로는 열리지 않는다(Business+ 만).
alter table public.features add column if not exists app_pack text;
insert into public.features (key, min_plan, app_pack) values
  ('hide_brand_chat', 'business', 'chat'),
  ('hide_brand_send', 'business', 'send'),
  ('hide_brand_form', 'business', 'form'),
  ('hide_brand_term', 'business', 'term'),
  ('chat_reply_sms', 'business', 'chat')
on conflict (key) do nothing;
update public.features set app_pack = 'link' where key = 'link_no_interstitial';
update public.features set app_pack = 'term' where key = 'consent_notice_mail';
update public.features set app_pack = 'send' where key in ('sms', 'lms', 'alimtalk');

-- plan_value: 개별팩이 하나라도 있으면 contact_limit 은 100000 이상, form 개별팩이 있으면 form_limit 은 무제한. plan_override 가 있으면 그 값이 먼저다.
create or replace function public.plan_value(p_ws uuid, p_key text) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare w record; v jsonb; r bigint;
begin
  if p_key not in ('monthly_credits', 'contact_limit', 'workspace_limit', 'form_limit', 'webhook_limit', 'attach_gb', 'send_domain_limit', 'rank') then
    raise exception 'unknown_plan_key:%', p_key;
  end if;
  select plan, plan_override into w from workspaces where id = p_ws;
  if not found then return null; end if;
  if w.plan_override is not null and w.plan_override ? p_key then
    return (w.plan_override ->> p_key)::bigint;
  end if;
  select to_jsonb(p) -> p_key into v from plans p where p.code = w.plan;
  r := (v #>> '{}')::bigint;
  if r is not null and p_key = 'contact_limit' and exists (select 1 from workspace_app_packs where workspace_id = p_ws) then
    r := greatest(r, 100000);
  elsif r is not null and p_key = 'form_limit' and exists (select 1 from workspace_app_packs where workspace_id = p_ws and pack = 'form') then
    r := null;
  end if;
  return r;
end $$;

-- can_use: plan_override.features 가 먼저, 다음 rank, 마지막으로 기능의 app_pack 이 워크스페이스의 개별팩이면 true.
create or replace function public.can_use(p_ws uuid, p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare o jsonb; v_rank bigint; v_min int; v_app text;
begin
  select plan_override -> 'features' -> p_key into o from workspaces where id = p_ws;
  if jsonb_typeof(o) = 'boolean' then return (o #>> '{}')::boolean; end if;
  select p.rank, f.app_pack into v_min, v_app from features f join plans p on p.code = f.min_plan where f.key = p_key;
  if v_min is null then return false; end if;
  v_rank := plan_value(p_ws, 'rank');
  if v_rank is not null and v_rank >= v_min then return true; end if;
  return v_app is not null and exists (select 1 from workspace_app_packs where workspace_id = p_ws and pack = v_app);
end $$;
revoke all on function public.plan_value(uuid, text), public.can_use(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_value(uuid, text), public.can_use(uuid, text) to service_role;
