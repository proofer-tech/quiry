-- 메시지 보내기 API와 AI 답변 표시. 메시지에 AI 여부, 보낸 경로, 고객에게 보인 이름과 사진, 보낸 토큰을 남긴다.
-- 컬럼 추가와 DB 함수 교체뿐이라 코드보다 먼저 적용해도 옛 코드가 그대로 돈다(새 인자는 모두 default).
alter table public.messages add column if not exists ai boolean not null default false;
alter table public.messages add column if not exists via text;
alter table public.messages add column if not exists sender_view jsonb;
alter table public.messages add column if not exists sender_token_id uuid references public.api_tokens(id) on delete set null;
alter table public.messages add column if not exists sender_token_name text;
do $$ begin
  alter table public.messages add constraint messages_via_check check (via is null or via in ('console','app','api','mcp'));
exception when duplicate_object then null; end $$;

comment on column public.messages.ai is 'AI 가 쓴 답장이면 true. 고객 화면 이름 옆에 AI 답변 표시가 붙는다. 콘솔과 앱에서 보낸 답장은 항상 false';
comment on column public.messages.via is '운영자 메시지를 보낸 경로: console | app | api | mcp. 이 컬럼이 생기기 전 메시지는 null';
comment on column public.messages.sender_view is '보낸 때 고객에게 보인 이름과 사진({ name, avatar, bg, letter }). 이후 이름이나 설정이 바뀌어도 지난 메시지는 이 값으로 그린다. null 이면 지금 값으로 계산';
comment on column public.messages.sender_token_id is 'API 나 MCP 로 보낸 메시지의 API 토큰(api_tokens.id). OAuth 연결이면 그 연결이 가리키는 API 토큰';
comment on column public.messages.sender_token_name is '보낸 때 API 토큰 이름. 토큰 이름을 바꾸거나 지워도 지난 메시지에는 그대로 남는다';

drop function if exists public.cmd_operator_send(uuid, uuid, text, text, jsonb);
create function public.cmd_operator_send(p_account uuid, p_conversation uuid, p_body text, p_kind text default 'message'::text,
  p_attachments jsonb default '[]'::jsonb, p_ai boolean default false, p_via text default null, p_sender_view jsonb default null,
  p_token_id uuid default null, p_token_name text default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare c conversations; m messages; v_perm text := case when p_kind = 'note' then 'conversation.note' else 'conversation.reply' end;
begin
  select * into c from conversations where id = p_conversation for update;
  if c.id is null then raise exception 'conversation_not_found'; end if;
  if not account_has_permission(p_account, c.workspace_id, v_perm) then raise exception 'forbidden:%', v_perm; end if;
  if p_via is not null and p_via not in ('console','app','api','mcp') then raise exception 'bad_via'; end if;

  insert into messages (workspace_id, conversation_id, sender_type, sender_account_id, kind, body, attachments, ai, via, sender_view, sender_token_id, sender_token_name)
  values (c.workspace_id, c.id, 'operator', p_account, p_kind, p_body, p_attachments, coalesce(p_ai, false) and p_kind = 'message', p_via,
    case when p_kind = 'message' then p_sender_view end, p_token_id, p_token_name) returning * into m;

  if p_kind = 'message' then
    if c.status = 'closed' then
      update conversations set status = 'open', snoozed_until = null where id = c.id;
      perform emit_event(c.workspace_id, 'conversation.reopened', 'conversation', c.id,
        jsonb_build_object('type','operator','id',p_account), jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id));
    end if;
    update conversations set last_message_at = m.created_at, last_message_preview = preview(p_body), last_message_sender = 'operator',
      contact_unread_count = contact_unread_count + 1, operator_unread_count = 0,
      assignee_account_id = coalesce(assignee_account_id, p_account)
    where id = c.id;
  end if;
  insert into operator_reads (conversation_id, account_id, last_read_at) values (c.id, p_account, m.created_at)
  on conflict (conversation_id, account_id) do update set last_read_at = excluded.last_read_at;

  perform emit_event(c.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'message_id', m.id, 'sender_type', 'operator',
      'kind', p_kind, 'preview', preview(p_body), 'created_at', m.created_at, 'ai', m.ai, 'via', m.via,
      'visibility', case when p_kind = 'note' then 'internal' else 'public' end));
  return jsonb_build_object('conversation_id', c.id, 'message_id', m.id);
end $function$;
revoke all on function public.cmd_operator_send(uuid, uuid, text, text, jsonb, boolean, text, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.cmd_operator_send(uuid, uuid, text, text, jsonb, boolean, text, jsonb, uuid, text) to service_role;
notify pgrst, 'reload schema';
