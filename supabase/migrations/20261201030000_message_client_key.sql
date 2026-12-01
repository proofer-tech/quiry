-- 채팅 공통 모듈: 보낸 쪽이 만든 client key. 낙관적 말풍선과 서버 메시지를 같은 자리에서 바꿔 끼우고, 다시 보내기가 두 번 들어가지 않게 한다.
-- 코드는 이 컬럼이 없어도 깨지지 않는다(없으면 client key 없이 동작). 운영 적용은 사람 승인 뒤에 한다.
alter table public.messages add column if not exists client_key text;
alter table public.messages add constraint messages_client_key_len check (client_key is null or char_length(client_key) between 8 and 64);
create unique index if not exists messages_client_key_uq on public.messages (conversation_id, client_key) where client_key is not null;
notify pgrst, 'reload schema';

-- 저장된 메시지에 client key 를 붙인다(cmd_*_send 시그니처는 건드리지 않는다). 이미 있으면 바꾸지 않는다.
create or replace function public.cmd_message_tag_key(p_message uuid, p_key text) returns void
 language sql security definer set search_path to 'public'
as $$ update messages set client_key = p_key where id = p_message and client_key is null $$;
revoke all on function public.cmd_message_tag_key(uuid, text) from public, anon, authenticated;
grant execute on function public.cmd_message_tag_key(uuid, text) to service_role;
notify pgrst, 'reload schema';
