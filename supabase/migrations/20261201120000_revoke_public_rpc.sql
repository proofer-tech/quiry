-- 공개 API(/rest/v1/rpc)로 부를 수 없게 막는다.
-- 함수를 만들면 PUBLIC 에 EXECUTE 가 기본으로 붙어서, 브라우저에 실린 publishable key 로 anon 이 부를 수 있었다.
-- cmd_import_* 는 p_account 를 호출자가 넘기는 값으로 믿으므로, anon 이 남의 계정 id 를 넣어 가져오기와 되돌리기를 할 수 있었다.
-- 서버는 service_role 로 부르고, 나머지는 SECURITY DEFINER 트리거나 함수 안에서만 불리므로 영향이 없다.
revoke all on function public.cmd_import_begin(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.cmd_import_finish(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.cmd_import_undo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_import_begin(uuid, uuid, text, text, text) to service_role;
grant execute on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) to service_role;
grant execute on function public.cmd_import_finish(uuid, uuid, integer) to service_role;
grant execute on function public.cmd_import_undo(uuid, uuid) to service_role;

revoke all on function public.contacts_unlock(uuid, text) from public, anon, authenticated;
revoke all on function public.workspaces_keep_sync(uuid) from public, anon, authenticated;
revoke all on function public.contacts_plan_limit() from public, anon, authenticated;
revoke all on function public.contacts_plan_notify() from public, anon, authenticated;
revoke all on function public.contacts_unlock_trg() from public, anon, authenticated;
revoke all on function public.workspaces_unlock_trg() from public, anon, authenticated;
revoke all on function public.on_event_inserted() from public, anon, authenticated;

-- can_read_conversation, has_permission, is_contact_device 는 RLS 정책이 부르고 auth.uid() 로만 판정하므로 그대로 둔다.
