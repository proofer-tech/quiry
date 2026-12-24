-- 워크스페이스마다 등록 카드 한 장(PayApp 등록결제 BILL). encBill 은 앱이 AES-256-GCM 으로 암호화한 값(enc_bill)만 저장한다.
-- 적용 순서: 이 마이그레이션 -> 코드 배포. 코드가 먼저 나가도 PAYAPP_ENABLED 가 꺼져 있으면 이 표를 읽지 않는다.
create table if not exists public.workspace_billing_cards (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  enc_bill text not null,
  bill_no text not null,
  card_name text,
  card_mask text,
  buyer_name text,
  buyer_phone text,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.workspace_billing_cards enable row level security;
revoke all on public.workspace_billing_cards from anon, authenticated;

-- 통보 원문에는 비밀값을 남기지 않는다(앱이 먼저 뺀 것을 한 번 더 뺀다).
create or replace function public.payapp_receive(p_raw jsonb, p_verified boolean) returns bigint
language sql security definer set search_path = public as $$
  insert into payapp_notices (raw, verified, mul_no)
  values (p_raw - 'encBill' - 'linkkey' - 'linkval' - 'hash', p_verified, nullif(p_raw->>'mul_no', '')) returning id
$$;

-- 카드 등록 통보 처리. var1 은 '<workspace_id>:card'. 같은 통보와 같은 billNo 는 한 번만 처리하고, 다시 등록하면 카드를 바꾼다.
-- 반환: processed | duplicate | failed. 처리 뒤에는 원문에서 암호문(encBillCt)도 지운다.
create or replace function public.payapp_card_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_bill text; v_mask text; v_old text;
begin
  select * into n from payapp_notices where id = p_notice for update;
  if not found then return 'failed'; end if;
  if n.state <> 'received' then return n.state; end if;
  v_bill := nullif(n.raw->>'billNo', '');
  begin
    if not n.verified then raise exception 'not_verified'; end if;
    if split_part(coalesce(n.raw->>'var1', ''), ':', 2) <> 'card' then raise exception 'not_card'; end if;
    v_ws := split_part(n.raw->>'var1', ':', 1)::uuid;
    if v_bill is null or nullif(n.raw->>'encBillCt', '') is null then raise exception 'missing_card'; end if;
    perform 1 from workspaces where id = v_ws and deleted_at is null;
    if not found then raise exception 'workspace_not_found'; end if;
    select bill_no into v_old from workspace_billing_cards where workspace_id = v_ws for update;
    if v_old = v_bill then
      update payapp_notices set state = 'duplicate', raw = payapp_notices.raw - 'encBillCt', processed_at = now() where id = n.id;
      return 'duplicate';
    end if;
    v_mask := case when length(regexp_replace(coalesce(n.raw->>'cardno', ''), '\D', '', 'g')) >= 4
      then '****' || right(regexp_replace(n.raw->>'cardno', '\D', '', 'g'), 4) end;
    insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, card_name, card_mask, buyer_name, buyer_phone)
    values (v_ws, n.raw->>'encBillCt', v_bill, n.raw->>'card_name', v_mask, n.raw->>'buyerName', n.raw->>'buyerPhone')
    on conflict (workspace_id) do update set enc_bill = excluded.enc_bill, bill_no = excluded.bill_no, card_name = excluded.card_name,
      card_mask = excluded.card_mask, buyer_name = excluded.buyer_name, buyer_phone = excluded.buyer_phone, updated_at = now(), registered_at = now();
    perform emit_event(v_ws, 'billing.card_registered', 'billing_card', v_ws, jsonb_build_object('type', 'system'),
      jsonb_build_object('card_name', n.raw->>'card_name', 'card_mask', v_mask, 'replaced', v_old is not null, 'visibility', 'internal'));
    update payapp_notices set state = 'processed', raw = payapp_notices.raw - 'encBillCt', processed_at = now() where id = n.id;
    return 'processed';
  exception when others then
    update payapp_notices set state = 'failed', error = left(sqlerrm, 300), raw = payapp_notices.raw - 'encBillCt', processed_at = now() where id = n.id;
    return 'failed';
  end;
end $$;
revoke all on function public.payapp_receive(jsonb, boolean), public.payapp_card_process(bigint) from public, anon, authenticated;
grant execute on function public.payapp_receive(jsonb, boolean), public.payapp_card_process(bigint) to service_role;
