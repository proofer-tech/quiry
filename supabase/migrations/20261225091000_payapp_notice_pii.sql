-- 카드 등록 통보를 처리한 뒤(processed, duplicate, failed) 원문(payapp_notices.raw)에서 구매자 이름과 전화번호도 지운다(티켓 80d6feaa, 요청 83ef5309).
-- 결제에 쓰는 값은 workspace_billing_cards.buyer_name, buyer_phone 에 있다. 원문 표에는 남기지 않는다. 이미 처리된 옛 통보 원문은 이 파일이 고치지 않는다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261224000000_payapp_billing_card.sql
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
      update payapp_notices set state = 'duplicate', raw = payapp_notices.raw - 'encBillCt' - 'buyerName' - 'buyerPhone', processed_at = now() where id = n.id;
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
    update payapp_notices set state = 'processed', raw = payapp_notices.raw - 'encBillCt' - 'buyerName' - 'buyerPhone', processed_at = now() where id = n.id;
    return 'processed';
  exception when others then
    update payapp_notices set state = 'failed', error = left(sqlerrm, 300), raw = payapp_notices.raw - 'encBillCt' - 'buyerName' - 'buyerPhone', processed_at = now() where id = n.id;
    return 'failed';
  end;
end $$;
revoke all on function public.payapp_card_process(bigint) from public, anon, authenticated;
grant execute on function public.payapp_card_process(bigint) to service_role;
