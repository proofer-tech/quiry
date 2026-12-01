-- 데이터 가져오기: CSV 로 옮겨 온 고객과 대화 기록을 가져오기 한 번 단위로 묶어 두고, 24시간 안에 되돌릴 수 있게 한다.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다(코드가 imports, import_id, cmd_import_* 를 부른다). 운영 적용은 사람 승인 뒤에 한다.
-- 선행: 20261201050000_contact_events.sql 이 먼저 적용되어 있어야 한다(on_event_inserted 를 이어서 고친다).

-- 가져오기 기록. 미리보기는 기록하지 않는다(import.previewed 이벤트만 남는다).
create table if not exists public.imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('contacts', 'conversations')),
  file_name text,
  account_id uuid references public.accounts(id) on delete set null,
  via text not null default 'console' check (via in ('console', 'mcp')),
  status text not null default 'running' check (status in ('running', 'applied', 'undone')),
  counts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  undone_at timestamptz
);
alter table public.imports enable row level security; -- 정책 없음: 앱 서버(service role)만 접근한다
create index if not exists imports_ws_idx on public.imports (workspace_id, created_at desc);

-- 바뀐 고객의 이전 값. 되돌릴 때 "지금 값이 가져오기가 만든 값(after)과 같을 때만" 이전 값으로 돌린다.
create table if not exists public.import_changes (
  import_id uuid not null references public.imports(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  before jsonb not null,
  after jsonb not null,
  added_identities uuid[] not null default '{}',
  primary key (import_id, contact_id)
);
alter table public.import_changes enable row level security;

alter table public.contacts add column if not exists import_id uuid references public.imports(id) on delete set null;
alter table public.conversations add column if not exists import_id uuid references public.imports(id) on delete set null;
alter table public.messages add column if not exists import_id uuid references public.imports(id) on delete set null;
create index if not exists contacts_import_idx on public.contacts (import_id) where import_id is not null;
create index if not exists conversations_import_idx on public.conversations (import_id) where import_id is not null;
create index if not exists messages_import_idx on public.messages (import_id) where import_id is not null;

-- 권한: 고객은 contact.edit, 대화 기록은 workspace.settings (콘솔 권한 키와 같다)
create or replace function public.import_perm(p_kind text) returns text language sql immutable as $$
  select case when p_kind = 'contacts' then 'contact.edit' else 'workspace.settings' end $$;

-- 가져오기 시작. imports 행을 만든다(상태 running).
create or replace function public.cmd_import_begin(p_account uuid, p_ws uuid, p_kind text, p_file text, p_via text default 'console') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_kind not in ('contacts', 'conversations') then raise exception 'bad_import_kind'; end if;
  if not account_has_permission(p_account, p_ws, import_perm(p_kind)) then raise exception 'forbidden:%', import_perm(p_kind); end if;
  insert into imports (workspace_id, kind, file_name, account_id, via) values (p_ws, p_kind, left(p_file, 200), p_account, p_via) returning id into v_id;
  return v_id;
end $$;

-- 조각 하나를 반영한다. p_ops: 서버가 계획한 작업 배열(한 트랜잭션).
--   {t:"c_new", ref, name, memo, external_id, emails[], phones[]}           새 고객
--   {t:"c_upd", id, name, memo, external_id, emails[], phones[]}            바뀌는 고객(값이 있는 칸만 들어 있다)
--   {t:"conv", contact(고객 id 또는 ref), status, msgs:[{s, k, a, b, at}]}  새 대화와 메시지
-- 이벤트에는 imported: true, import_id 를 달고 visibility 는 internal 이다. 알림 소비자는 imported 를 건너뛴다.
create or replace function public.cmd_import_chunk(p_account uuid, p_import uuid, p_chunk int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; op jsonb; m jsonb; v_refs jsonb := '{}'::jsonb; v_cid uuid; v_conv uuid; v_msg uuid; v_ident uuid; v_e text;
  v_before contacts; v_added uuid[]; v_fields text[]; v_locked timestamptz;
  n_new int := 0; n_upd int := 0; n_locked int := 0; n_conv int := 0; n_msg int := 0;
  v_last jsonb; v_first timestamptz; v_ev jsonb; v_chunk int; v_widget uuid;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  -- 같은 조각을 다시 보내도(네트워크 재시도) 두 번 반영하지 않는다. 조각은 0번부터 차례로만 받는다.
  v_chunk := coalesce((i.counts->>'chunk')::int, -1);
  if p_chunk = v_chunk then return jsonb_build_object('replay', true); end if;
  if i.status <> 'running' then raise exception 'import_not_running'; end if;
  if p_chunk <> v_chunk + 1 then raise exception 'import_chunk_order'; end if;
  -- 가져온 대화가 붙을 사이트: quiry 앱에 표시하는 사이트(page_slug 가 있는 것) 우선, 그다음 먼저 만든 사이트. 사이트가 없으면 null
  select id into v_widget from widgets where workspace_id = i.workspace_id
    order by (coalesce(show_in_app, false) and page_slug is not null) desc, created_at, id limit 1;
  v_ev := jsonb_build_object('imported', true, 'import_id', i.id, 'visibility', 'internal');

  for op in select * from jsonb_array_elements(p_ops) loop
    if op->>'t' = 'c_new' then
      insert into contacts (workspace_id, name, memo, external_id, import_id)
      values (i.workspace_id, nullif(op->>'name', ''), nullif(op->>'memo', ''), nullif(op->>'external_id', ''), i.id)
      returning id, locked_at into v_cid, v_locked;
      v_refs := v_refs || jsonb_build_object(op->>'ref', v_cid);
      for v_e in select jsonb_array_elements_text(coalesce(op->'emails', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'email', v_e) on conflict do nothing;
      end loop;
      for v_e in select jsonb_array_elements_text(coalesce(op->'phones', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'phone', v_e) on conflict do nothing;
      end loop;
      n_new := n_new + 1;
      if v_locked is not null then n_locked := n_locked + 1; end if;
      perform emit_event(i.workspace_id, 'contact.created', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid) || v_ev);

    elsif op->>'t' = 'c_upd' then
      v_cid := (op->>'id')::uuid;
      select * into v_before from contacts where id = v_cid and workspace_id = i.workspace_id and merged_into is null for update;
      if v_before.id is null then continue; end if; -- 그 사이 병합되었거나 지워진 고객
      v_fields := '{}';
      v_added := '{}';
      update contacts set name = coalesce(nullif(op->>'name', ''), name), memo = coalesce(nullif(op->>'memo', ''), memo),
        external_id = coalesce(nullif(op->>'external_id', ''), external_id) where id = v_cid;
      if nullif(op->>'name', '') is distinct from null then v_fields := array_append(v_fields, 'name'); end if;
      if nullif(op->>'memo', '') is distinct from null then v_fields := array_append(v_fields, 'memo'); end if;
      if nullif(op->>'external_id', '') is distinct from null then v_fields := array_append(v_fields, 'external_id'); end if;
      for v_e in select jsonb_array_elements_text(coalesce(op->'emails', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'email', v_e)
          on conflict do nothing returning id into v_ident;
        if v_ident is not null then v_added := v_added || v_ident; v_ident := null; end if;
      end loop;
      for v_e in select jsonb_array_elements_text(coalesce(op->'phones', '[]')) loop
        insert into contact_identities (workspace_id, contact_id, kind, value) values (i.workspace_id, v_cid, 'phone', v_e)
          on conflict do nothing returning id into v_ident;
        if v_ident is not null then v_added := v_added || v_ident; v_ident := null; end if;
      end loop;
      if cardinality(v_added) > 0 then v_fields := array_append(v_fields, 'identities'); end if;
      insert into import_changes (import_id, contact_id, before, after, added_identities)
      select i.id, v_cid,
        jsonb_build_object('name', v_before.name, 'memo', v_before.memo, 'external_id', v_before.external_id),
        jsonb_build_object('name', c.name, 'memo', c.memo, 'external_id', c.external_id), v_added
      from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set after = excluded.after,
        added_identities = import_changes.added_identities || excluded.added_identities; -- 같은 가져오기에서 두 번째로 바뀌면 이전 값은 첫 번째 것을 지킨다
      n_upd := n_upd + 1;
      perform emit_event(i.workspace_id, 'contact.updated', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid, 'fields', to_jsonb(v_fields)) || v_ev);

    elsif op->>'t' = 'conv' then
      v_cid := case when (op->>'contact') ~ '^[0-9a-f-]{36}$' then (op->>'contact')::uuid else (v_refs->>(op->>'contact'))::uuid end;
      if v_cid is null or not exists (select 1 from contacts where id = v_cid and workspace_id = i.workspace_id) then raise exception 'import_contact_missing'; end if;
      select min((x->>'at')::timestamptz) into v_first from jsonb_array_elements(op->'msgs') x;
      select x into v_last from jsonb_array_elements(op->'msgs') x where x->>'k' = 'message' order by (x->>'at')::timestamptz desc limit 1;
      insert into conversations (workspace_id, widget_id, contact_id, status, created_at, last_message_at, last_message_preview, last_message_sender, import_id)
      values (i.workspace_id, v_widget, v_cid, case when op->>'status' = 'closed' then 'closed' else 'open' end, v_first,
        coalesce((v_last->>'at')::timestamptz, v_first), preview(coalesce(v_last->>'b', '')), v_last->>'s', i.id)
      returning id into v_conv;
      n_conv := n_conv + 1;
      perform emit_event(i.workspace_id, 'conversation.opened', 'conversation', v_conv, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('conversation_id', v_conv, 'contact_id', v_cid, 'widget_id', v_widget) || v_ev);
      for m in select * from jsonb_array_elements(op->'msgs') loop
        insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, sender_account_id, kind, body, created_at, import_id)
        values (i.workspace_id, v_conv, m->>'s', case when m->>'s' = 'contact' then v_cid end,
          case when m->>'s' = 'operator' then nullif(m->>'a', '')::uuid end, m->>'k', m->>'b', (m->>'at')::timestamptz, i.id) returning id into v_msg;
        n_msg := n_msg + 1;
        perform emit_event(i.workspace_id, 'message.created', 'conversation', v_conv, jsonb_build_object('type', m->>'s', 'id', case when m->>'s' = 'contact' then v_cid else nullif(m->>'a', '')::uuid end),
          jsonb_build_object('conversation_id', v_conv, 'contact_id', v_cid, 'message_id', v_msg, 'sender_type', m->>'s', 'kind', m->>'k',
            'preview', preview(m->>'b'), 'created_at', m->>'at') || v_ev);
      end loop;
    end if;
  end loop;

  update imports set counts = jsonb_build_object(
    'contacts_new', coalesce((counts->>'contacts_new')::int, 0) + n_new, 'contacts_updated', coalesce((counts->>'contacts_updated')::int, 0) + n_upd,
    'locked', coalesce((counts->>'locked')::int, 0) + n_locked, 'conversations', coalesce((counts->>'conversations')::int, 0) + n_conv,
    'messages', coalesce((counts->>'messages')::int, 0) + n_msg, 'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'messages', n_msg);
end $$;

-- 끝내기: 건너뛴 줄 수를 적고 import.applied 를 같은 트랜잭션에서 남긴다. payload 에 개인정보는 없다.
create or replace function public.cmd_import_finish(p_account uuid, p_import uuid, p_skipped int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i imports;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if i.status <> 'running' then raise exception 'import_not_running'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  update imports set status = 'applied', applied_at = now(), counts = counts || jsonb_build_object('skipped', greatest(p_skipped, 0)) where id = i.id returning * into i;
  perform emit_event(i.workspace_id, 'import.applied', 'import', i.id, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'via', i.via, 'visibility', 'internal') || (i.counts - 'chunk'));
  return i.counts - 'chunk';
end $$;

-- 되돌리기: 가져오기 한 번 단위, 24시간 안.
-- 규칙(그 뒤에 사람이 바꾼 값은 남긴다):
--   바뀐 고객 칸: 지금 값이 가져오기가 쓴 값과 같을 때만 이전 값으로 돌린다. 달라졌으면 지금 값을 둔다. 가져오기가 더한 연락처는 확인되지 않은 것만 뺀다.
--   새 메시지: 가져온 메시지만 지운다. 새 대화: 사람이 답한 메시지가 남아 있으면 대화를 둔다.
--   새 고객: 병합되었거나, 가져온 것이 아닌 대화가 붙었거나, 다른 고객이 이 고객으로 병합되었거나, 기기가 연결되어 있으면 둔다.
create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; r record; c contacts; n_msg int; n_conv int := 0; n_con int := 0; n_rev int := 0; k_conv int := 0; k_con int := 0;
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  if i.status = 'undone' then raise exception 'import_already_undone'; end if;
  if now() - coalesce(i.applied_at, i.created_at) > interval '24 hours' then raise exception 'import_undo_expired'; end if;

  for r in select * from import_changes where import_id = i.id loop
    select * into c from contacts where id = r.contact_id for update;
    if c.id is null or c.import_id = i.id then continue; end if;
    update contacts set
      name = case when name is not distinct from r.after->>'name' then r.before->>'name' else name end,
      memo = case when memo is not distinct from r.after->>'memo' then r.before->>'memo' else memo end,
      external_id = case when external_id is not distinct from r.after->>'external_id' then r.before->>'external_id' else external_id end
    where id = c.id;
    delete from contact_identities where id = any(r.added_identities) and verified_at is null;
    n_rev := n_rev + 1;
  end loop;

  delete from messages where import_id = i.id;
  get diagnostics n_msg = row_count;
  with d as (delete from conversations v where v.import_id = i.id and not exists (select 1 from messages m where m.conversation_id = v.id) returning 1)
    select count(*) into n_conv from d;
  select count(*) into k_conv from conversations where import_id = i.id;
  with d as (delete from contacts x where x.import_id = i.id and x.merged_into is null
      and not exists (select 1 from conversations v where v.contact_id = x.id)
      and not exists (select 1 from contacts y where y.merged_into = x.id)
      and not exists (select 1 from devices dv where dv.contact_id = x.id) returning 1)
    select count(*) into n_con from d;
  select count(*) into k_con from contacts where import_id = i.id;

  update imports set status = 'undone', undone_at = now() where id = i.id;
  perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg,
      'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv, 'visibility', 'internal'));
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', n_rev, 'kept_contacts', k_con, 'kept_conversations', k_conv);
end $$;

-- 가져온 이벤트(payload.imported)는 큐에는 넣되(소비자가 건너뛴다) 운영자 방송과 워커 깨우기를 하지 않는다.
-- 목록 새로고침 신호는 import.applied, import.undone 이벤트 한 번이 맡는다(이 이벤트는 평소처럼 방송한다).
-- ponytail: 이벤트마다 conversations 조인 1회. 부하가 보이면 payload 에 locked 를 emit 시점에 싣는다.
create or replace function public.on_event_inserted() returns trigger
language plpgsql security definer set search_path = public as $function$
declare v_msg jsonb; v_op jsonb; v_locked boolean := false; v_k text; v_safe jsonb := '{}'::jsonb;
begin
  perform pgmq.send('events', jsonb_build_object('event_id', new.id, 'type', new.type));
  if coalesce((new.payload->>'imported')::boolean, false) then return new; end if;
  v_msg := jsonb_build_object('id', new.id, 'type', new.type, 'aggregate_type', new.aggregate_type,
    'aggregate_id', new.aggregate_id, 'payload', new.payload, 'at', new.created_at);
  v_op := v_msg;
  if new.type in ('message.created', 'conversation.opened', 'conversation.reopened') then
    select (c.locked_at is not null) into v_locked from conversations v join contacts c on c.id = v.contact_id where v.id = new.aggregate_id;
    if coalesce(v_locked, false) then
      foreach v_k in array array['conversation_id','contact_id','message_id','sender_type','kind','created_at','widget_id'] loop
        if new.payload ? v_k then v_safe := v_safe || jsonb_build_object(v_k, new.payload->v_k); end if;
      end loop;
      v_op := jsonb_set(v_msg, '{payload}', v_safe || jsonb_build_object('locked', true));
    end if;
  end if;
  perform realtime.send(v_op, new.type, 'op:' || new.workspace_id::text, true);
  if new.payload ? 'contact_id' and coalesce(new.payload->>'visibility', 'public') = 'public' then
    perform realtime.send(v_msg, new.type, 'contact:' || (new.payload->>'contact_id'), true);
  end if;
  perform public.wake_worker('event');
  return new;
end $function$;
