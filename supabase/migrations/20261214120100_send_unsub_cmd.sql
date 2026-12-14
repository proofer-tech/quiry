-- 수신 거부 링크가 그 사이트의 마케팅 동의 철회(send_unsub_consent, 20261214120000)를 함께 한다. 프로덕션 적용은 사용자 승인 뒤에 한다.
create or replace function public.cmd_send_unsub(p_recipient text, p_off boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  update send_recipients set unsub_at = case when p_off then coalesce(unsub_at, now()) end where id = r.id;
  if r.contact_id is not null then
    perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'contact', 'id', r.contact_id), r.contact_id, 'mail', p_off, 'link');
    perform send_unsub_consent(r.workspace_id, r.contact_id, p_off);
  end if;
  return jsonb_build_object('workspace_id', r.workspace_id, 'email', r.email, 'off', p_off);
end $$;
revoke all on function public.cmd_send_unsub(text, boolean) from public, anon, authenticated;
grant execute on function public.cmd_send_unsub(text, boolean) to service_role;
