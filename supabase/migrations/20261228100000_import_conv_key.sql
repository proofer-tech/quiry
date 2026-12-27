-- 가져오기 3/4 DB(티켓 e8d7371e, 요구 f6ef7bb1 번호 5, 7): 다시 올린 대화 거르기, 고른 사이트에 붙이기. 계약: docs/import.md 1절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 함수 이름과 인자는 그대로라 예전 앱 코드는 그대로 돈다(예전 코드의 반영도 중복을 거른다).
-- 선행: 20261228020000_import_apply.sql, 20261228030000_import_undo.sql. 20261228090000 의 cmd_import_undo 와는 순서가 무관하다(되돌리기는 트리거로 잇는다). 운영 적용은 사용자 승인 뒤에 한다.
-- cmd_import_chunk 의 최신 정의는 이 파일이다. 다시 만들 때는 여기서 복사한다.
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌린 뒤):
--   20261228020000 의 cmd_import_chunk 를 다시 적용하고,
--   drop trigger imports_conv_key_clear on public.imports;
--   drop function public.import_conv_key_clear(), public.cmd_import_conv_existing(uuid, jsonb), public.import_conv_key(timestamptz, text[]);
--   alter table public.conversations drop column import_key;

-- 1) 열쇠. 고객은 열쇠에 넣지 않고 contact_id 로 비교한다(고객을 합치면 대화가 옮겨 가므로 그대로 맞는다).
--    고객은 반영 앞에서 이메일, 휴대폰, 회원 번호 순으로 찾는다.
alter table public.conversations add column if not exists import_key text;
create index if not exists conversations_import_key_idx on public.conversations (contact_id, import_key) where import_key is not null;

-- 첫 메시지 시각과 그 시각의 메시지 내용. 같은 시각이 여럿이면 순서와 무관하게 모두 넣는다
create or replace function public.import_conv_key(p_at timestamptz, p_bodies text[]) returns text
language sql immutable as $$
  select md5(extract(epoch from p_at)::text || E'\x1f'
    || array_to_string(array(select normalize(b, NFC) from unnest(p_bodies) b order by normalize(b, NFC) collate "C"), E'\x1f'))
$$;

-- 2) 이 변경 전에 가져온 대화. 가져온 메시지가 남아 있는 것만 채운다(되돌린 뒤 남은 대화는 빈 채로 둔다)
with f as (
  select v.id, min(m.created_at) as at from conversations v join messages m on m.conversation_id = v.id and m.import_id = v.import_id
  where v.import_id is not null and v.import_key is null group by v.id
)
update conversations v set import_key = import_conv_key(f.at,
  array(select m.body from messages m where m.conversation_id = v.id and m.import_id = v.import_id and m.created_at = f.at))
from f where v.id = f.id;

-- 3) 되돌리면 남는 대화의 열쇠를 비운다(가져온 메시지가 지워져 다시 올리면 새 대화가 된다). 지워지는 대화는 열쇠도 함께 없어진다
create or replace function public.import_conv_key_clear() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update conversations set import_key = null where import_id = new.id and import_key is not null;
  return new;
end $$;
drop trigger if exists imports_conv_key_clear on public.imports;
create trigger imports_conv_key_clear after update of status on public.imports
  for each row when (new.status = 'undone') execute function public.import_conv_key_clear();

-- 4) 미리 보기의 "이미 있는 대화" 수. p_ops 는 계획의 작업 배열(conv 가 아닌 것은 무시). 반영과 같은 판정이다:
--    있는 대화와 같거나, 같은 배열의 앞 작업과 고객, 열쇠가 같은 것을 센다
create or replace function public.cmd_import_conv_existing(p_ws uuid, p_ops jsonb) returns int
language sql stable security definer set search_path = public as $$
  with c as (
    select o->>'contact' as contact, (select min((e->>'at')::timestamptz) from jsonb_array_elements(o->'msgs') e) as at, o->'msgs' as msgs
    from jsonb_array_elements(p_ops) o where o->>'t' = 'conv'
  ), k as (
    select contact, import_conv_key(at, array(select e->>'b' from jsonb_array_elements(msgs) e where (e->>'at')::timestamptz = at)) as key from c
  ), g as (
    select contact, key, count(*) as n from k group by contact, key
  )
  select coalesce(sum(n - case when exists (select 1 from conversations v where v.workspace_id = p_ws and v.import_key = g.key
      and v.contact_id = case when g.contact ~ '^[0-9a-f-]{36}$' then g.contact::uuid end) then 0 else 1 end), 0)::int from g
$$;

-- 5) 반영: 20261228020000 의 정의에 열쇠로 거르기, 작업의 widget_id, counts.conversations_existing 을 더한다.
create or replace function public.cmd_import_chunk(p_account uuid, p_import uuid, p_chunk int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; op jsonb; m jsonb; v_refs jsonb := '{}'::jsonb; v_cid uuid; v_conv uuid; v_msg uuid; v_ident uuid; v_e text;
  v_before contacts; v_added uuid[]; v_fields text[]; v_locked timestamptz;
  n_new int := 0; n_upd int := 0; n_locked int := 0; n_conv int := 0; n_msg int := 0;
  v_last jsonb; v_first timestamptz; v_ev jsonb; v_chunk int; v_widget uuid; f forms; n_resp int := 0; v_resp uuid; v_at timestamptz;
  x jsonb; n_tags int := 0; n_fields int := 0; n_sites int := 0; n_off int := 0;
  v_fill boolean; v_memo_add text; v_memo_added text; v_cur contacts; n_grant int := 0; n_withdraw int := 0; n_exist int := 0; n_items int := 0; n_texts int := 0;
  v_setup jsonb; s jsonb; v_item uuid; v_text uuid; v_site text; v_eff date; v_seq int; v_key text; v_conv_site uuid; n_conv_exist int := 0; v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  select * into i from imports where id = p_import for update;
  if i.id is null then raise exception 'import_not_found'; end if;
  if not account_has_permission(p_account, i.workspace_id, import_perm(i.kind)) then raise exception 'forbidden:%', import_perm(i.kind); end if;
  -- 같은 조각을 다시 보내도(네트워크 재시도) 두 번 반영하지 않는다. 조각은 0번부터 차례로만 받는다.
  v_chunk := coalesce((i.counts->>'chunk')::int, -1);
  if p_chunk = v_chunk then return jsonb_build_object('replay', true); end if;
  if i.status <> 'running' then raise exception 'import_not_running'; end if;
  if p_chunk <> v_chunk + 1 then raise exception 'import_chunk_order'; end if;
  if i.kind = 'form_responses' then
    select * into f from forms where id = i.form_id and workspace_id = i.workspace_id;
    if f.id is null then raise exception 'form_not_found'; end if;
  end if;
  -- 가져온 대화가 붙을 사이트: quiry 앱에 표시하는 사이트(page_slug 가 있는 것) 우선, 그다음 먼저 만든 사이트. 사이트가 없으면 null
  select id into v_widget from widgets where workspace_id = i.workspace_id
    order by (coalesce(show_in_app, false) and page_slug is not null) desc, created_at, id limit 1;
  v_ev := jsonb_build_object('imported', true, 'import_id', i.id, 'visibility', 'internal');
  -- 같은 파일을 두 곳에서 동시에 반영해도 같은 대화가 두 번 생기지 않게 한다
  if i.kind = 'conversations' then perform pg_advisory_xact_lock(hashtext('import_conv:' || i.workspace_id::text)); end if;

  -- 약관 항목이나 동의를 쓰는 작업은 term.write 도 있어야 한다.
  if exists (select 1 from jsonb_array_elements(p_ops) o where o->>'t' = 'setup'
      or case when jsonb_typeof(o->'consents') = 'array' then jsonb_array_length(o->'consents') > 0 else false end)
    and not account_has_permission(p_account, i.workspace_id, 'term.write') then
    raise exception 'forbidden:term.write';
  end if;

  for op in select * from jsonb_array_elements(p_ops) loop
    if op->>'t' = 'setup' then
      -- 없는 항목과 문구만 만든다. 만든 것과 찾은 것의 id 를 imports.setup 에 두어 뒤 조각이 ref 로 찾는다.
      perform pg_advisory_xact_lock(hashtext('consent_setup:' || i.workspace_id::text));
      select coalesce(setup, '{}'::jsonb) into v_setup from imports where id = i.id;
      v_setup := jsonb_build_object('items', coalesce(v_setup->'items', '{}'::jsonb), 'texts', coalesce(v_setup->'texts', '{}'::jsonb), 'item_names', coalesce(v_setup->'item_names', '[]'::jsonb));
      perform set_config('quiry.consent_cmd', '1', true);
      for s in select * from jsonb_array_elements(coalesce(op->'items', '[]'::jsonb)) loop
        select key into v_site from widgets where id = (s->>'widget_id')::uuid and workspace_id = i.workspace_id;
        if not found then raise exception 'site_not_found'; end if;
        select id into v_item from consent_items where workspace_id = i.workspace_id and widget_id = (s->>'widget_id')::uuid
          and (template_key = nullif(s->>'template_key', '') or lower(btrim(name)) = lower(btrim(s->>'name')))
          order by (template_key is not distinct from nullif(s->>'template_key', '')) desc, created_at, id limit 1;
        if v_item is null then
          if coalesce(btrim(s->>'name'), '') = '' then raise exception 'bad_import_op'; end if;
          insert into consent_items (workspace_id, widget_id, template_key, name)
          values (i.workspace_id, (s->>'widget_id')::uuid, nullif(s->>'template_key', ''), btrim(s->>'name')) returning id into v_item;
          n_items := n_items + 1;
          v_setup := jsonb_set(v_setup, '{item_names}', (v_setup->'item_names') || to_jsonb(btrim(s->>'name')));
          perform emit_event(i.workspace_id, 'consent.item_created', 'consent_item', v_item, v_actor,
            jsonb_build_object('item_id', v_item, 'site', v_site, 'template_key', nullif(s->>'template_key', '')) || v_ev);
        end if;
        v_setup := jsonb_set(v_setup, array['items', s->>'ref'], to_jsonb(v_item));
      end loop;
      for s in select * from jsonb_array_elements(coalesce(op->'texts', '[]'::jsonb)) loop
        v_item := coalesce((v_setup->'items'->>(s->>'item'))::uuid,
          case when (s->>'item') ~ '^[0-9a-f-]{36}$' then (s->>'item')::uuid end);
        if v_item is null or not exists (select 1 from consent_items where id = v_item and workspace_id = i.workspace_id) then raise exception 'import_ref_missing'; end if;
        v_eff := (s->>'effective_on')::date;
        if v_eff is null or coalesce(btrim(s->>'body'), '') = '' then raise exception 'bad_import_op'; end if;
        select id into v_text from consent_texts where item_id = v_item and effective_on = v_eff and body = s->>'body' and published_at is not null order by seq limit 1;
        if v_text is null then
          select coalesce(max(seq) + 1, 1) into v_seq from consent_texts where item_id = v_item and effective_on = v_eff;
          insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note, published_at, published_by, notify)
          values (i.workspace_id, v_item, v_eff, v_seq, s->>'body', '', '가져오기로 옮긴 문구', now(), p_account, 'none') returning id into v_text;
          n_texts := n_texts + 1;
          perform emit_event(i.workspace_id, 'consent.text_created', 'consent_text', v_text, v_actor,
            jsonb_build_object('item_id', v_item, 'text_id', v_text, 'effective_on', v_eff, 'seq', v_seq) || v_ev);
          perform emit_event(i.workspace_id, 'consent.text_published', 'consent_text', v_text, v_actor,
            jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'notify', 'none', 'unfavorable', false, 'notify_at', null, 'posted_on', null) || v_ev);
        end if;
        v_setup := jsonb_set(v_setup, array['texts', s->>'ref'], to_jsonb(v_text));
      end loop;
      perform set_config('quiry.consent_cmd', '', true);
      update imports set setup = v_setup where id = i.id;

    elsif op->>'t' = 'c_same' then
      insert into import_contacts (import_id, contact_id, outcome)
      select i.id, id, 'same' from contacts where id = (op->>'id')::uuid and workspace_id = i.workspace_id and merged_into is null
      on conflict do nothing;

    elsif op->>'t' = 'c_new' then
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
      x := import_apply_extras(p_import, p_account, v_cid, op);
      n_tags := n_tags + jsonb_array_length(x->'tags'); n_fields := n_fields + jsonb_array_length(x->'changes'); n_sites := n_sites + (x->>'sites')::int; n_off := n_off + case when jsonb_typeof(x->'mail_off') = 'string' then 1 else 0 end;
      n_grant := n_grant + (x->>'consents_saved')::int; n_withdraw := n_withdraw + (x->>'withdrawals_saved')::int; n_exist := n_exist + (x->>'consents_existing')::int;
      perform emit_event(i.workspace_id, 'contact.created', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid) || v_ev);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);
      insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'new') on conflict do nothing;

    elsif op->>'t' = 'c_upd' then
      v_cid := (op->>'id')::uuid;
      select * into v_before from contacts where id = v_cid and workspace_id = i.workspace_id and merged_into is null for update;
      if v_before.id is null then continue; end if; -- 그 사이 병합되었거나 지워진 고객
      v_fields := '{}';
      v_added := '{}';
      -- fill: 지금 값이 빈 칸만 채운다(미리 보기 뒤에 값이 생겼을 수 있다). fill 이 없으면(대화, 응답, 예전 코드) 덮어쓴다.
      v_fill := coalesce((op->>'fill')::boolean, false);
      -- memo_add 가 있으면 memo(덧붙인 뒤의 글 전체)는 쓰지 않는다. 덧붙인 글이 after.memo_added 에 남아야 한다.
      v_memo_add := nullif(btrim(replace(coalesce(op->>'memo_add', ''), E'\r', ''), E' \n\t'), '');
      update contacts set
        name = case when v_fill and btrim(coalesce(name, '')) <> '' then name else coalesce(nullif(op->>'name', ''), name) end,
        memo = case when v_memo_add is not null or (v_fill and btrim(coalesce(memo, '')) <> '') then memo else coalesce(nullif(op->>'memo', ''), memo) end,
        external_id = case when v_fill and btrim(coalesce(external_id, '')) <> '' then external_id else coalesce(nullif(op->>'external_id', ''), external_id) end
      where id = v_cid returning * into v_cur;
      -- memo_add: 같은 줄 묶음이 이미 있으면 덧붙이지 않는다. 덧붙인 글은 after.memo_added 에 남긴다.
      v_memo_added := null;
      if v_memo_add is not null and position(E'\n' || v_memo_add || E'\n' in E'\n' || replace(coalesce(v_cur.memo, ''), E'\r', '') || E'\n') = 0 then
        update contacts set memo = case when btrim(coalesce(memo, '')) = '' then v_memo_add else memo || E'\n' || v_memo_add end where id = v_cid returning * into v_cur;
        v_memo_added := v_memo_add;
      end if;
      if (case when v_fill then v_cur.name is distinct from v_before.name else nullif(op->>'name', '') is not null end) then v_fields := array_append(v_fields, 'name'); end if;
      if v_memo_added is not null or (case when v_fill or v_memo_add is not null then v_cur.memo is distinct from v_before.memo else nullif(op->>'memo', '') is not null end) then v_fields := array_append(v_fields, 'memo'); end if;
      if (case when v_fill then v_cur.external_id is distinct from v_before.external_id else nullif(op->>'external_id', '') is not null end) then v_fields := array_append(v_fields, 'external_id'); end if;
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
      x := import_apply_extras(p_import, p_account, v_cid, op);
      n_tags := n_tags + jsonb_array_length(x->'tags'); n_fields := n_fields + jsonb_array_length(x->'changes'); n_sites := n_sites + (x->>'sites')::int; n_off := n_off + case when jsonb_typeof(x->'mail_off') = 'string' then 1 else 0 end;
      n_grant := n_grant + (x->>'consents_saved')::int; n_withdraw := n_withdraw + (x->>'withdrawals_saved')::int; n_exist := n_exist + (x->>'consents_existing')::int;
      if jsonb_array_length(x->'tags') > 0 then v_fields := array_append(v_fields, 'tags'); end if;
      if jsonb_array_length(x->'changes') > 0 then v_fields := array_append(v_fields, 'custom_fields'); end if;
      if (x->>'sites')::int > 0 then v_fields := array_append(v_fields, 'sites'); end if;
      if jsonb_typeof(x->'mail_off') = 'string' then v_fields := array_append(v_fields, 'send_mail'); end if;
      -- fields 키: 필드 값 되돌리기용 {필드 id: 값}. 같은 가져오기에서 두 번째로 바뀌면 이전 값은 첫 번째 것을 지키고 이후 값은 마지막 것을 쓴다
      insert into import_changes (import_id, contact_id, before, after, added_identities)
      select i.id, v_cid,
        jsonb_build_object('name', v_before.name, 'memo', v_before.memo, 'external_id', v_before.external_id, 'fields', x->'fbefore', 'mail_off', null, 'draft', v_before.draft),
        jsonb_build_object('name', c.name, 'memo', c.memo, 'external_id', c.external_id, 'fields', x->'fafter', 'mail_off', x->'mail_off')
          || case when v_memo_added is null then '{}'::jsonb else jsonb_build_object('memo_added', v_memo_added) end, v_added
      from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set
        before = import_changes.before || jsonb_build_object('fields', (excluded.before->'fields') || coalesce(import_changes.before->'fields', '{}'::jsonb)),
        after = excluded.after || jsonb_build_object('fields', coalesce(import_changes.after->'fields', '{}'::jsonb) || (excluded.after->'fields'), 'mail_off', coalesce(excluded.after->'mail_off', import_changes.after->'mail_off'))
          || case when import_changes.after ? 'memo_added' then jsonb_build_object('memo_added', concat_ws(E'\n', import_changes.after->>'memo_added', excluded.after->>'memo_added')) else '{}'::jsonb end,
        added_identities = import_changes.added_identities || excluded.added_identities;
      n_upd := n_upd + 1;
      perform emit_event(i.workspace_id, 'contact.updated', 'contact', v_cid, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('contact_id', v_cid, 'fields', to_jsonb(v_fields)) || v_ev
        || case when jsonb_array_length(x->'tags') + jsonb_array_length(x->'changes') > 0 then contact_tag_field_snapshot(v_cid) else '{}'::jsonb end);
      perform import_extras_events(i.workspace_id, p_account, v_cid, x, v_ev);
      insert into import_contacts (import_id, contact_id, outcome)
      select i.id, v_cid, case when v_before.draft and not c.draft then 'undraft' when cardinality(v_fields) > 0 then 'filled' else 'same' end from contacts c where c.id = v_cid
      on conflict (import_id, contact_id) do update set outcome = excluded.outcome where import_contacts.outcome = 'same';

    elsif op->>'t' = 'resp' then
      -- 설문 응답: 대화는 열지 않는다(conversation_id 는 null 로 둔다). 고객은 앞선 c_new, c_upd 가 만들었거나 이어 둔 고객이며 없을 수도 있다.
      if i.kind <> 'form_responses' then raise exception 'bad_import_op'; end if;
      v_cid := case when nullif(op->>'contact', '') is null then null
        when (op->>'contact') ~ '^[0-9a-f-]{36}$' then (op->>'contact')::uuid else (v_refs->>(op->>'contact'))::uuid end;
      if nullif(op->>'contact', '') is not null and (v_cid is null or not exists (select 1 from contacts where id = v_cid and workspace_id = i.workspace_id)) then raise exception 'import_contact_missing'; end if;
      v_at := (op->>'submitted_at')::timestamptz;
      if v_at is null then raise exception 'import_bad_submitted_at'; end if;
      insert into form_responses (form_id, workspace_id, widget_id, answers, draft, submitted_at, contact_id, contact_verified, import_id)
      values (f.id, f.workspace_id, f.widget_id, coalesce(op->'answers', '{}'::jsonb), false, v_at, v_cid, false, i.id) returning id into v_resp;
      n_resp := n_resp + 1;
      if v_cid is not null then insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'same') on conflict do nothing; end if;
      perform emit_event(i.workspace_id, 'form.response.created', 'form_response', v_resp, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('form_id', f.id, 'response_id', v_resp, 'contact_id', v_cid, 'submitted_at', v_at) || v_ev);

    elsif op->>'t' = 'conv' then
      v_cid := case when (op->>'contact') ~ '^[0-9a-f-]{36}$' then (op->>'contact')::uuid else (v_refs->>(op->>'contact'))::uuid end;
      if v_cid is null or not exists (select 1 from contacts where id = v_cid and workspace_id = i.workspace_id) then raise exception 'import_contact_missing'; end if;
      -- widget_id: 사람이 고른 사이트. 없으면 위의 기본 사이트(v_widget)
      v_conv_site := coalesce(nullif(op->>'widget_id', '')::uuid, v_widget);
      if nullif(op->>'widget_id', '') is not null and not exists (select 1 from widgets where id = v_conv_site and workspace_id = i.workspace_id) then
        raise exception 'site_not_found';
      end if;
      select min((e->>'at')::timestamptz) into v_first from jsonb_array_elements(op->'msgs') e;
      -- 같은 고객에게 첫 메시지 시각과 내용이 같은 대화가 있으면 만들지 않는다
      v_key := import_conv_key(v_first, array(select e->>'b' from jsonb_array_elements(op->'msgs') e where (e->>'at')::timestamptz = v_first));
      if exists (select 1 from conversations where contact_id = v_cid and import_key = v_key and workspace_id = i.workspace_id) then
        n_conv_exist := n_conv_exist + 1;
        continue;
      end if;
      select e into v_last from jsonb_array_elements(op->'msgs') e where e->>'k' = 'message' order by (e->>'at')::timestamptz desc limit 1;
      insert into conversations (workspace_id, widget_id, contact_id, status, created_at, last_message_at, last_message_preview, last_message_sender, import_id, import_key)
      values (i.workspace_id, v_conv_site, v_cid, case when op->>'status' = 'closed' then 'closed' else 'open' end, v_first,
        coalesce((v_last->>'at')::timestamptz, v_first), preview(coalesce(v_last->>'b', '')), v_last->>'s', i.id, v_key)
      returning id into v_conv;
      n_conv := n_conv + 1;
      insert into import_contacts (import_id, contact_id, outcome) values (i.id, v_cid, 'same') on conflict do nothing;
      perform emit_event(i.workspace_id, 'conversation.opened', 'conversation', v_conv, jsonb_build_object('type', 'operator', 'id', p_account),
        jsonb_build_object('conversation_id', v_conv, 'contact_id', v_cid, 'widget_id', v_conv_site) || v_ev);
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
    'messages', coalesce((counts->>'messages')::int, 0) + n_msg,
    'conversations_existing', coalesce((counts->>'conversations_existing')::int, 0) + n_conv_exist, 'responses', coalesce((counts->>'responses')::int, 0) + n_resp,
    'tags_linked', coalesce((counts->>'tags_linked')::int, 0) + n_tags, 'field_values', coalesce((counts->>'field_values')::int, 0) + n_fields,
    'sites_linked', coalesce((counts->>'sites_linked')::int, 0) + n_sites, 'mail_off', coalesce((counts->>'mail_off')::int, 0) + n_off,
    'consents_saved', coalesce((counts->>'consents_saved')::int, 0) + n_grant, 'withdrawals_saved', coalesce((counts->>'withdrawals_saved')::int, 0) + n_withdraw,
    'consents_existing', coalesce((counts->>'consents_existing')::int, 0) + n_exist,
    'items_created', coalesce((counts->>'items_created')::int, 0) + n_items, 'texts_created', coalesce((counts->>'texts_created')::int, 0) + n_texts,
    'tags_created', (select count(*) from contact_tags where import_id = i.id), 'fields_created', (select count(*) from contact_field_defs where import_id = i.id),
    'skipped', 0, 'chunk', p_chunk) where id = i.id;
  return jsonb_build_object('contacts_new', n_new, 'contacts_updated', n_upd, 'locked', n_locked, 'conversations', n_conv, 'conversations_existing', n_conv_exist, 'messages', n_msg, 'responses', n_resp, 'tags_linked', n_tags, 'field_values', n_fields, 'sites_linked', n_sites, 'mail_off', n_off,
    'consents_saved', n_grant, 'withdrawals_saved', n_withdraw, 'consents_existing', n_exist, 'items_created', n_items, 'texts_created', n_texts);
end $$;

revoke all on function public.import_conv_key(timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.import_conv_key(timestamptz, text[]) to service_role;
revoke all on function public.import_conv_key_clear() from public, anon, authenticated;
revoke all on function public.cmd_import_conv_existing(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_conv_existing(uuid, jsonb) to service_role;
revoke all on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_chunk(uuid, uuid, integer, jsonb) to service_role;
