-- 그룹 발송: 받는 사람마다 본문이 다른 안내(변경 알림, 재확인, 처리 결과 통지)를 발송 한 건으로 묶는다. 운영 DB 에는 사람이 적용한다(멱등).
-- 묶음 단위(group_key): result = ISO 주(2026-W51), reconfirm = 월(2026-12), change = 배포 한 건의 id. 규칙은 docs/send.md.
-- 쓰기는 앱 서버(서비스 키)가 cmd_send_group_add 로만 한다. 이벤트: send.created(그룹이 새로 생길 때), send.group_added(받는 사람을 더할 때).
-- 되돌리기: drop function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb); drop index public.sends_group_uq;
--   alter table public.sends drop column group_kind, drop column group_key; alter table public.send_recipients drop column subject, drop column blocks;
--   cmd_send_begin 은 20261213020000 의 정의로 다시 만든다.
alter table public.sends add column if not exists group_kind text check (group_kind in ('change', 'reconfirm', 'result'));
alter table public.sends add column if not exists group_key text check (group_key is null or char_length(group_key) <= 80);
alter table public.sends drop constraint if exists sends_group_pair;
alter table public.sends add constraint sends_group_pair check ((group_kind is null) = (group_key is null));
create unique index if not exists sends_group_uq on public.sends (workspace_id, group_kind, group_key) where group_kind is not null and deleted_at is null;

-- 받는 사람별 개별 본문. null 이면 발송 한 건의 제목과 본문을 쓴다
alter table public.send_recipients add column if not exists subject text check (subject is null or char_length(subject) <= 200);
alter table public.send_recipients add column if not exists blocks jsonb check (blocks is null or jsonb_typeof(blocks) = 'array');

-- 그룹 발송은 시스템 안내라서 센드 연동이 꺼져 있어도 나간다(send_deliveries 와 같은 규칙). 연락처 잠금은 그대로 따른다
create or replace function public.cmd_send_begin(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update sends set status = 'sending', started_at = coalesce(started_at, now())
  where id = p_id and status in ('scheduled', 'sending') and deleted_at is null and scheduled_at <= now()
    and (send_is_on(sends.workspace_id) or sends.group_kind is not null)
    and not exists (select 1 from workspaces w where w.id = sends.workspace_id and w.contact_locked_at is not null);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 같은 종류와 기간의 그룹 발송에 받는 사람을 더한다(없으면 만든다). 이미 보낸 그룹이면 다시 보내는 중으로 돌린다.
-- p_items: [{id(토큰), contact_id, email, name, subject, blocks}]. 같은 id 는 한 번만 들어간다. 돌려주는 값: {send_id, created, added}
create or replace function public.cmd_send_group_add(p_ws uuid, p_actor jsonb, p_kind text, p_key text, p_subject text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v sends; v_new boolean := false; n int;
begin
  if p_kind not in ('change', 'reconfirm', 'result') or coalesce(btrim(p_key), '') = '' then raise exception 'send_group_invalid' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'send_no_recipients' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_ws::text || '|' || p_kind || '|' || p_key, 0));
  select * into v from sends where workspace_id = p_ws and group_kind = p_kind and group_key = p_key and deleted_at is null for update;
  if not found then
    insert into sends (workspace_id, status, subject, group_kind, group_key, scheduled_at, created_by)
    values (p_ws, 'scheduled', left(coalesce(p_subject, ''), 200), p_kind, p_key, now(), case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
    returning * into v;
    v_new := true;
    perform emit_event(p_ws, 'send.created', 'send', v.id, p_actor, jsonb_build_object('send_id', v.id, 'kind', 'mail', 'group_kind', p_kind, 'group_key', p_key));
  end if;
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, name, subject, blocks)
  select i->>'id', v.id, p_ws, nullif(i->>'contact_id', '')::uuid, i->>'email', nullif(i->>'name', ''), nullif(left(i->>'subject', 200), ''),
    case when jsonb_typeof(i->'blocks') = 'array' then i->'blocks' end
  from jsonb_array_elements(p_items) i
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  update sends set recipient_count = recipient_count + n, updated_at = now(),
    status = case when status in ('sent', 'canceled') then 'scheduled' else status end,
    scheduled_at = case when status in ('sent', 'canceled') then now() else scheduled_at end
  where id = v.id;
  perform emit_event(p_ws, 'send.group_added', 'send', v.id, p_actor,
    jsonb_build_object('send_id', v.id, 'kind', 'mail', 'group_kind', p_kind, 'group_key', p_key, 'added', n, 'created', v_new));
  return jsonb_build_object('send_id', v.id, 'created', v_new, 'added', n);
end $$;
revoke all on function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_send_group_add(uuid, jsonb, text, text, text, jsonb) to service_role;
