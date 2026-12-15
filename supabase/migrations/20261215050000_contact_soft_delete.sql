-- 고객 soft delete(티켓 5597288c). 운영 DB 에는 사람이 적용한다. 멱등.
-- contacts.deleted_at: 값이 있으면 지운 고객이다. 목록, 검색, 개수, 내보내기, MCP 조회는 deleted_at is null 만 본다.
-- 복구 기간과 영구 삭제는 없다(사람이 정했다). 복구는 문의가 왔을 때 운영자가 update contacts set deleted_at = null 로 한다.
-- purge_collect_drafts 는 이제 행을 지우지 않고 deleted_at 만 기록한다(조건은 20261214000000 과 같고, 이미 지운 행은 다시 고르지 않는다).
alter table public.contacts add column if not exists deleted_at timestamptz;
create index if not exists contacts_deleted_at on public.contacts (workspace_id) where deleted_at is not null;

-- Free 한도: 지운 고객은 세지 않는다. 지움과 복구가 일어나면 다시 센다.
create or replace function public.contacts_unlock(p_ws uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int; v_at timestamptz;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  select contact_locked_at into v_at from workspaces where id = p_ws;
  v_n := 0;
  if v_plan = 'free' then
    select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null and not draft and deleted_at is null;
  end if;
  if v_n > 1000 and v_at is null then
    update workspaces set contact_locked_at = now() where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_locked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  elsif v_n <= 1000 and v_at is not null then
    update workspaces set contact_locked_at = null where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  end if;
end $$;
revoke all on function public.contacts_unlock(uuid, text) from public, anon, authenticated;
drop trigger if exists contacts_unlock_deleted on public.contacts;
create trigger contacts_unlock_deleted after update on public.contacts for each row
  when (old.deleted_at is distinct from new.deleted_at) execute function public.contacts_unlock_trg();

create or replace function public.purge_collect_drafts(p_limit int default 1000) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record; n_c int;
begin
  create temp table if not exists _cd (id uuid primary key) on commit drop;
  truncate _cd;
  insert into _cd
  select c.id from contacts c
  where c.draft and c.deleted_at is null and c.merged_into is null and c.created_at < now() - interval '24 hours'
    and coalesce(btrim(c.memo), '') = ''
    and exists (select 1 from devices d join collect_visitors v on v.auth_user_id = d.auth_user_id and v.workspace_id = d.workspace_id where d.contact_id = c.id)
    and not exists (select 1 from devices d where d.contact_id = c.id and not exists
      (select 1 from collect_visitors v where v.auth_user_id = d.auth_user_id and v.workspace_id = d.workspace_id))
    and not exists (select 1 from contacts m where m.merged_into = c.id)
    and not exists (select 1 from contact_identities i where i.contact_id = c.id and btrim(coalesce(i.value, '')) <> '')
    and not exists (select 1 from events e where e.aggregate_id = c.id and e.type <> 'contact.created')
  order by c.created_at limit greatest(p_limit, 0);

  for r in
    select distinct n.nspname as s, k.relname as t, a.attname as col
    from pg_constraint o
    join pg_class k on k.oid = o.conrelid join pg_namespace n on n.oid = k.relnamespace
    join pg_attribute a on a.attrelid = o.conrelid and a.attnum = o.conkey[1]
    where o.contype = 'f' and o.confrelid = 'public.contacts'::regclass and array_length(o.conkey, 1) = 1
      and k.relname not in ('devices', 'contact_visits', 'contact_identities', 'contacts')
    union
    select 'public', t, col from (values ('messages', 'sender_contact_id'), ('conversations', 'contact_id'), ('link_tokens', 'contact_id'),
      ('conversation_notify_off', 'contact_id'), ('notify_off_codes', 'contact_id')) x(t, col)
    where to_regclass('public.' || t) is not null
  loop
    execute format('delete from _cd where id in (select %I from %I.%I where %I is not null and %I in (select id from _cd))', r.col, r.s, r.t, r.col, r.col);
  end loop;

  update contacts set deleted_at = now() where id in (select id from _cd); get diagnostics n_c = row_count;
  return jsonb_build_object('soft_deleted', n_c);
end $$;
revoke all on function public.purge_collect_drafts(int) from public, anon, authenticated;
grant execute on function public.purge_collect_drafts(int) to service_role;
