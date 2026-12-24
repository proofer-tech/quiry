-- 카드를 바꾸면 이전 PayApp 카드 키를 삭제 대기 표로 옮기고, 앱이 새 카드 저장이 커밋된 뒤 billDelete 한다(티켓 08117d9d).
-- enc_bill 은 workspace_billing_cards 와 같은 보호(RLS 켜고 anon, authenticated 권한 회수, service_role 함수로만 접근)다. 삭제에 성공하면 enc_bill 을 비운다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261225091000_payapp_notice_pii.sql
create table if not exists public.payapp_card_deletions (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  bill_no text not null,
  enc_bill text,
  state text not null default 'pending' check (state in ('pending', 'done', 'skipped')),
  attempts int not null default 0,
  last_error text,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create unique index if not exists payapp_card_deletions_ws_bill on public.payapp_card_deletions (workspace_id, bill_no);
create index if not exists payapp_card_deletions_pending on public.payapp_card_deletions (state) where state = 'pending';
alter table public.payapp_card_deletions enable row level security;
revoke all on public.payapp_card_deletions from anon, authenticated;

create or replace function public.payapp_card_process(p_notice bigint) returns text
language plpgsql security definer set search_path = public as $$
declare n payapp_notices; v_ws uuid; v_bill text; v_mask text; v_old text; v_old_enc text;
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
    select bill_no, enc_bill into v_old, v_old_enc from workspace_billing_cards where workspace_id = v_ws for update;
    if v_old = v_bill then
      update payapp_notices set state = 'duplicate', raw = payapp_notices.raw - 'encBillCt' - 'buyerName' - 'buyerPhone', processed_at = now() where id = n.id;
      return 'duplicate';
    end if;
    v_mask := case when length(regexp_replace(coalesce(n.raw->>'cardno', ''), '\D', '', 'g')) >= 4
      then '****' || right(regexp_replace(n.raw->>'cardno', '\D', '', 'g'), 4) end;
    if v_old is not null then -- 이전 카드 키를 덮어쓰기 전에 삭제 대기로 옮긴다(같은 카드는 한 번만)
      insert into payapp_card_deletions (workspace_id, bill_no, enc_bill) values (v_ws, v_old, v_old_enc) on conflict (workspace_id, bill_no) do nothing;
    end if;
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

-- 삭제할 대기 행을 잡는다(p_ws 가 null 이면 전체). 10분 안에 이미 잡힌 행은 건너뛰어 같은 카드에 billDelete 가 겹쳐 나가지 않는다.
-- 지금 등록된 카드와 같은 bill_no 인 행은 새 카드를 지우지 않도록 skipped 로 닫는다.
create or replace function public.card_deletion_claim(p_ws uuid default null, p_limit int default 10) returns table (id bigint, workspace_id uuid, enc_bill text)
language plpgsql security definer set search_path = public as $$
begin
  update payapp_card_deletions d set state = 'skipped', enc_bill = null, done_at = now()
    where d.state = 'pending' and (p_ws is null or d.workspace_id = p_ws)
      and exists (select 1 from workspace_billing_cards c where c.workspace_id = d.workspace_id and c.bill_no = d.bill_no);
  return query
    update payapp_card_deletions d set claimed_at = now(), attempts = d.attempts + 1
    where d.id in (select x.id from payapp_card_deletions x
      where x.state = 'pending' and x.enc_bill is not null and x.attempts < 10 and (p_ws is null or x.workspace_id = p_ws)
        and (x.claimed_at is null or x.claimed_at < now() - interval '10 minutes')
      order by x.id limit p_limit for update skip locked)
    returning d.id, d.workspace_id, d.enc_bill;
end $$;

-- 삭제 결과 기록. 성공하면 대기를 닫고 키를 비운다. 실패하면 대기를 남기고(다음 정기 작업이 다시 시도) 운영자가 볼 이벤트를 남긴다. 이벤트에는 카드 키를 싣지 않는다.
create or replace function public.card_deletion_result(p_id bigint, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d payapp_card_deletions;
begin
  select * into d from payapp_card_deletions where payapp_card_deletions.id = p_id for update;
  if not found or d.state <> 'pending' then return; end if;
  if p_ok then
    update payapp_card_deletions set state = 'done', enc_bill = null, last_error = null, done_at = now() where payapp_card_deletions.id = p_id;
    perform emit_event(d.workspace_id, 'billing.card_deleted_old', 'billing_card', d.workspace_id, jsonb_build_object('type', 'system'), jsonb_build_object('deletion_id', p_id, 'visibility', 'internal'));
  else
    update payapp_card_deletions set last_error = left(coalesce(p_error, 'error'), 200), claimed_at = null where payapp_card_deletions.id = p_id;
    perform emit_event(d.workspace_id, 'billing.card_delete_failed', 'billing_card', d.workspace_id, jsonb_build_object('type', 'system'),
      jsonb_build_object('deletion_id', p_id, 'attempts', d.attempts, 'error', left(coalesce(p_error, 'error'), 200), 'visibility', 'internal'));
  end if;
end $$;
revoke all on function public.card_deletion_claim(uuid, int), public.card_deletion_result(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.card_deletion_claim(uuid, int), public.card_deletion_result(bigint, boolean, text) to service_role;
