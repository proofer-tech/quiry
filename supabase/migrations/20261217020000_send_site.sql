-- 발송이 보내는 사람의 사이트 항목으로 광고 동의를 거르고 수신 거부를 남기게, sends 에 사이트를 매단다.
-- 선행: 20261217010000_consent_items_site.sql, 20261216040000_consent_evidence_unsub.sql. 적용은 사람이 하고 코드 배포 전에 한다.
-- 되돌리기: send_unsub_consent 는 20261216040000 정의로, cmd_send_update 는 20261214090000 정의로 다시 만들고, alter table public.sends drop column widget_id;
alter table public.sends add column if not exists widget_id uuid references public.widgets(id) on delete set null;

create or replace function public.cmd_send_update(p_ws uuid, p_id uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v sends;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'send_not_draft' using errcode = 'P0001'; end if;
  update sends set
    subject = left(coalesce(p_patch->>'subject', subject), 200),
    preheader = left(coalesce(p_patch->>'preheader', preheader), 200),
    blocks = coalesce(p_patch->'blocks', blocks),
    audience = coalesce(p_patch->'audience', audience),
    purpose = case when p_patch ? 'purpose' then nullif(p_patch->>'purpose', '') else purpose end,
    widget_id = case when p_patch ? 'widget_id' then (select w.id from widgets w where w.workspace_id = p_ws and w.id = nullif(p_patch->>'widget_id', '')::uuid) else widget_id end,
    updated_at = now()
  where id = p_id;
end $$;

-- 수신 거부는 그 발송의 사이트 marketing_email 항목에 남긴다. 사이트가 없는 옛 발송은 이 고객이 동의한 항목(여럿이면 가장 먼저 만든 것)에 남긴다.
drop function if exists public.send_unsub_consent(uuid, uuid, boolean, jsonb);
create or replace function public.send_unsub_consent(p_ws uuid, p_contact uuid, p_off boolean, p_meta jsonb default '{}', p_site uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_status text;
begin
  if to_regclass('public.consent_items') is null then return; end if;
  select i.id into v_item from consent_items i
    left join consents c on c.item_id = i.id and c.contact_id = p_contact
    where i.workspace_id = p_ws and i.template_key = 'marketing_email' and (p_site is null or i.widget_id = p_site)
    order by (c.status = case when p_off then 'granted' else 'withdrawn' end) desc nulls last, i.created_at, i.id limit 1;
  if v_item is null then return; end if;
  select status into v_status from consents where workspace_id = p_ws and contact_id = p_contact and item_id = v_item;
  if p_off and v_status is distinct from 'granted' then return; end if;
  if not p_off and v_status is distinct from 'withdrawn' then return; end if;
  perform cmd_consent(p_ws, '00000000-0000-0000-0000-000000000000', case when p_off then 'withdraw' else 'grant' end,
    jsonb_build_object('contact_id', p_contact, 'item_id', v_item, 'source', case when p_off then 'unsub_link' else 'unsub_undo' end, 'meta', coalesce(p_meta, '{}')));
end $$;
revoke all on function public.send_unsub_consent(uuid, uuid, boolean, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.send_unsub_consent(uuid, uuid, boolean, jsonb, uuid) to service_role;

create or replace function public.cmd_send_unsub(p_recipient text, p_off boolean, p_meta jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients; v_site uuid;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  update send_recipients set unsub_at = case when p_off then coalesce(unsub_at, now()) end where id = r.id;
  if r.contact_id is not null then
    select widget_id into v_site from sends where id = r.send_id;
    perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'contact', 'id', r.contact_id), r.contact_id, 'mail', p_off, 'link');
    perform send_unsub_consent(r.workspace_id, r.contact_id, p_off, p_meta, v_site);
  end if;
  return jsonb_build_object('workspace_id', r.workspace_id, 'email', r.email, 'off', p_off);
end $$;
