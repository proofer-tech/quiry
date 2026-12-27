-- 지난 발송 가져오기(티켓 8fc23786, 요구 736ffb4d 번호 8, 12-14, 16, 17). 계약: docs/import.md 5절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 함수 이름과 인자는 그대로라 예전 앱 코드는 그대로 돈다.
-- 선행: 20261228030000_import_undo.sql, 20261207010000_send.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- import_perm, cmd_import_undo, imports_kind_check 를 다시 만드는 뒤 마이그레이션은 이 파일의 'sends' 갈래를 옮겨 적는다
-- (scripts/test-import-sends.sh 가 확인한다).
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌리고, 가져온 발송을 지운 뒤):
--   delete from public.sends where import_id is not null; delete from public.imports where kind = 'sends';
--   20261228030000 의 cmd_import_undo, 20261204130000 의 import_perm, 20261207010000 의 cmd_send_create 와 cmd_send_test_sent 를 다시 적용하고,
--   drop function public.cmd_import_sends(uuid, uuid, text, jsonb, int, text, uuid, text, int);
--   alter table public.sends drop column import_id, drop column imported_recipients, drop column imported_open_rate, drop column imported_click_rate;
--   imports_kind_check 를 20261204120000 의 값으로 다시 만든다.

-- 1) 열. 가져온 발송은 import_id 가 있는 발송이다. 수치는 실제 열람 기록(send_recipients)과 섞지 않고 따로 둔다
alter table public.sends add column if not exists import_id uuid references public.imports(id) on delete cascade;
alter table public.sends add column if not exists imported_recipients int check (imported_recipients >= 0);
alter table public.sends add column if not exists imported_open_rate numeric(5, 2) check (imported_open_rate between 0 and 100);
alter table public.sends add column if not exists imported_click_rate numeric(5, 2) check (imported_click_rate between 0 and 100);
comment on column public.sends.import_id is '지난 발송 가져오기. 값이 있으면 본문과 받는 사람이 없는 가져온 발송이다.';
create index if not exists sends_import_idx on public.sends (import_id) where import_id is not null;

alter table public.imports drop constraint if exists imports_kind_check;
alter table public.imports add constraint imports_kind_check check (kind in ('contacts', 'conversations', 'form_responses', 'sends'));

create or replace function public.import_perm(p_kind text) returns text language sql immutable as $$
  select case when p_kind = 'contacts' then 'contact.edit' when p_kind = 'form_responses' then 'form.manage'
    when p_kind = 'sends' then 'send.write' else 'workspace.settings' end $$;

-- 2) 반영. 요청 하나, 트랜잭션 하나다(5,000줄까지). p_rows: 계획이 건너뛰지 않은 줄
--   [{subject, date: 'YYYY-MM-DD', time: 'HH:MM' | null, recipients, open_rate, click_rate}]. 날짜와 시각은 한국 시각이다.
-- 같은 제목과 보낸 날의 가져온 발송이 n 개 있으면 파일의 같은 줄 가운데 앞의 n 개를 건너뛴다.
-- 새로 넣을 것이 없으면 imports 에 남기지 않고 import_id 를 null 로 돌려준다(되돌릴 것이 없는 기록이 "가장 최근 것"이 되지 않게).
create or replace function public.cmd_import_sends(p_account uuid, p_ws uuid, p_file text, p_rows jsonb, p_skipped int default 0,
  p_via text default 'console', p_token uuid default null, p_sha256 text default null, p_file_rows int default null) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v_id uuid; v_new jsonb; v_n int; v_counts jsonb;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  if not account_has_permission(p_account, p_ws, import_perm('sends')) then raise exception 'forbidden:%', import_perm('sends'); end if;
  -- 같은 워크스페이스의 동시 반영은 차례로 한다. 뒤의 것은 앞의 것이 넣은 발송을 "이미 있음"으로 센다
  perform pg_advisory_xact_lock(hashtext('import_sends:' || p_ws::text));
  if p_token is not null then -- 응답을 못 받고 다시 보낸 요청
    select id, counts into v_id, v_counts from imports where workspace_id = p_ws and kind = 'sends' and plan_token = p_token and status = 'applied';
    if found then return v_counts || jsonb_build_object('import_id', v_id); end if;
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r
      where btrim(coalesce(r->>'subject', '')) = '' or r->>'date' is null or (r->>'date')::date > v_today) then
    raise exception 'bad_import_row';
  end if;

  with f as (
    select r.n, left(btrim(r.v->>'subject'), 200) as subject, (r.v->>'date')::date as day, r.v
    from jsonb_array_elements(p_rows) with ordinality as r(v, n)
  ), ranked as (
    select f.*, row_number() over (partition by subject, day order by n) as k from f
  ), had as (
    select subject, (sent_at at time zone 'Asia/Seoul')::date as day, count(*) as c from sends
    where workspace_id = p_ws and import_id is not null and deleted_at is null group by 1, 2
  )
  -- 시각이 없으면 정오. 오늘인데 아직 안 된 시각이면 가져온 시각
  select coalesce(jsonb_agg(x.v || jsonb_build_object('subject', x.subject,
      'sent_at', least((x.day + coalesce((x.v->>'time')::time, time '12:00')) at time zone 'Asia/Seoul', now())) order by x.n), '[]')
    into v_new
  from ranked x left join had h using (subject, day) where x.k > coalesce(h.c, 0);

  v_n := jsonb_array_length(v_new);
  v_counts := jsonb_build_object('sends_created', v_n, 'sends_existing', jsonb_array_length(p_rows) - v_n, 'skipped', greatest(p_skipped, 0));
  if v_n = 0 then return v_counts || jsonb_build_object('import_id', null); end if;

  insert into imports (workspace_id, kind, file_name, account_id, via, status, counts, applied_at, plan_token, file_sha256, file_rows)
  values (p_ws, 'sends', left(p_file, 200), p_account, p_via, 'applied', v_counts, now(), p_token, p_sha256, p_file_rows)
  returning id into v_id;

  with ins as (
    insert into sends (workspace_id, status, subject, sent_at, created_by, import_id, imported_recipients, imported_open_rate, imported_click_rate)
    select p_ws, 'sent', r.v->>'subject', (r.v->>'sent_at')::timestamptz, p_account, v_id,
      (r.v->>'recipients')::int, (r.v->>'open_rate')::numeric, (r.v->>'click_rate')::numeric
    from jsonb_array_elements(v_new) with ordinality as r(v, n) order by r.n
    returning id, sent_at
  )
  select count(emit_event(p_ws, 'send.imported', 'send', ins.id, v_actor,
      jsonb_build_object('send_id', ins.id, 'import_id', v_id, 'sent_at', ins.sent_at, 'imported', true, 'visibility', 'internal')))
    into v_n from ins;

  perform emit_event(p_ws, 'import.applied', 'import', v_id, v_actor,
    jsonb_build_object('import_id', v_id, 'kind', 'sends', 'via', p_via, 'visibility', 'internal') || v_counts);
  return v_counts || jsonb_build_object('import_id', v_id);
end $$;
revoke all on function public.cmd_import_sends(uuid, uuid, text, jsonb, int, text, uuid, text, int) from public, anon, authenticated;
grant execute on function public.cmd_import_sends(uuid, uuid, text, jsonb, int, text, uuid, text, int) to service_role;

-- 3) 되돌리기: 20261228030000 의 정의에 'sends' 갈래만 더한다. 24시간과 권한은 import_undo_check 가 본다
create or replace function public.cmd_import_undo(p_account uuid, p_import uuid) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  i imports; r record; c contacts; k text; v_remove uuid[]; v_revert uuid[]; v_ids bigint[]; v_memo text; v_add text; p int;
  n_msg int; n_conv int := 0; n_con int := 0; k_conv int := 0; k_con int := 0; n_resp int := 0; n_links int := 0; n_vals int := 0; n_sites int := 0; n_tags int := 0; n_defs int := 0; n_off int := 0; n_void int := 0;
  v_actor jsonb := jsonb_build_object('type', 'operator', 'id', p_account);
begin
  select * into i from imports where id = p_import for update;
  perform import_undo_check(p_account, i);
  if i.kind = 'sends' then
    delete from sends where import_id = i.id and workspace_id = i.workspace_id;
    get diagnostics p = row_count;
    update imports set status = 'undone', undone_at = now() where id = i.id;
    perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
      i.counts || jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_sends', p, 'visibility', 'internal'));
    return jsonb_build_object('removed_sends', p);
  end if;
  -- 새 고객을 잠근 뒤 판정한다. 그 사이 대화나 응답이 붙지 않는다.
  perform 1 from contacts where import_id = i.id for update;
  v_remove := import_undo_remove(i);
  v_revert := import_undo_revert(i);

  -- 동의: 지우지 않고 되돌린 시각을 채운 뒤 남은 이력으로 상태를 다시 계산한다. 약관 항목과 문구는 남긴다.
  select coalesce(array_agg(id), '{}') into v_ids from import_undo_events(i);
  perform set_config('quiry.import_undo', '1', true);
  perform set_config('quiry.consent_cmd', '1', true);
  update consent_events set undone_at = now() where id = any(v_ids);
  get diagnostics n_void = row_count;
  perform set_config('quiry.import_undo', '', true);
  perform set_config('quiry.consent_cmd', '', true);
  -- 고객과 항목마다 한 번 다시 계산하고, 되돌린 이력마다 이벤트를 낸다. 상태를 jsonb 에 쌓으면 건수의 제곱으로 느려진다
  with s as materialized (
    select x.contact_id, x.item_id, coalesce(consent_recompute(i.workspace_id, x.contact_id, x.item_id), 'none') as status
    from (select distinct contact_id, item_id from consent_events where id = any(v_ids)) x
  )
  select count(emit_event(i.workspace_id, 'consent.voided', 'contact', q.contact_id, v_actor,
      jsonb_build_object('item_id', q.item_id, 'event_id', q.id, 'import_id', i.id, 'status', q.status, 'imported', true, 'visibility', 'internal')))
    into p
    from (select e.id, e.contact_id, e.item_id, s.status from consent_events e join s using (contact_id, item_id) where e.id = any(v_ids) order by e.id) q;

  -- 이미 있던 고객: 가져오기가 바꾼 값만, 지금도 그 값일 때 이전 값으로 돌린다. 임시 저장은 값이 비면 트리거가 되돌린다.
  for r in select * from import_changes where import_id = i.id loop
    select * into c from contacts where id = r.contact_id for update;
    if c.id is null or c.import_id = i.id then continue; end if;
    -- 메모: 가져온 뒤 그대로면 이전 값, 사람이 글을 더했으면 덧붙인 부분만 뺀다.
    v_memo := c.memo;
    v_add := r.after->>'memo_added';
    if c.memo is not distinct from r.after->>'memo' then
      v_memo := r.before->>'memo';
    elsif v_add is not null then
      v_memo := E'\n' || replace(coalesce(c.memo, ''), E'\r', '');
      p := position(E'\n' || v_add in v_memo);
      if p > 0 then
        v_memo := substr(v_memo, 1, p - 1) || substr(v_memo, p + length(v_add) + 1);
        v_memo := nullif(case when left(v_memo, 1) = E'\n' then substr(v_memo, 2) else v_memo end, '');
      else
        v_memo := c.memo;
      end if;
    end if;
    update contacts set
      name = case when name is not distinct from r.after->>'name' then r.before->>'name' else name end,
      memo = v_memo,
      external_id = case when external_id is not distinct from r.after->>'external_id' then r.before->>'external_id' else external_id end
    where id = c.id;
    delete from contact_identities where id = any(r.added_identities) and verified_at is null;
    -- 발송 메일 안 받음: 가져오기가 끈 고객만, 지금도 그 시각 그대로일 때 되돌린다
    if r.after->>'mail_off' is not null then
      update contacts set send_mail_off_at = (r.before->>'mail_off')::timestamptz, send_mail_off_via = null
        where id = c.id and send_mail_off_at = (r.after->>'mail_off')::timestamptz;
      if found then n_off := n_off + 1; end if;
    end if;
    -- 필드 값: 지금 값이 가져오기가 쓴 값과 같을 때만 이전 값으로(없었으면 지운다). 사람이 고친 값은 가져온 표시만 뗀다
    for k in select jsonb_object_keys(coalesce(r.after->'fields', '{}'::jsonb)) loop
      if exists (select 1 from contact_field_values where contact_id = c.id and field_id = k::uuid and value = r.after->'fields'->>k) then
        if r.before->'fields'->>k is null then delete from contact_field_values where contact_id = c.id and field_id = k::uuid;
        else update contact_field_values set value = r.before->'fields'->>k, import_id = null, updated_at = now() where contact_id = c.id and field_id = k::uuid;
        end if;
      end if;
    end loop;
    update contact_field_values set import_id = null where contact_id = c.id and import_id = i.id;
  end loop;

  -- 가져오기가 단 태그, 이은 사이트, 쓴 필드 값. 남는 새 고객의 것은 그대로 둔다. 그 다음 아무도 안 쓰는 새 태그와 새 필드
  delete from contact_tag_links where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_links = row_count;
  delete from contact_sites where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_sites = row_count;
  delete from contact_field_values where import_id = i.id
    and contact_id not in (select id from contacts where import_id = i.id and not (id = any(v_remove)));
  get diagnostics n_vals = row_count;
  with d as (delete from contact_tags t where t.import_id = i.id and not exists (select 1 from contact_tag_links l where l.tag_id = t.id) returning 1) select count(*) into n_tags from d;
  with d as (delete from contact_field_defs f where f.import_id = i.id and not exists (select 1 from contact_field_values v where v.field_id = f.id) returning 1) select count(*) into n_defs from d;

  delete from form_responses where import_id = i.id;
  get diagnostics n_resp = row_count;
  delete from messages where import_id = i.id;
  get diagnostics n_msg = row_count;
  with d as (delete from conversations v where v.import_id = i.id and not exists (select 1 from messages m where m.conversation_id = v.id) returning 1)
    select count(*) into n_conv from d;
  select count(*) into k_conv from conversations where import_id = i.id;
  delete from contacts where id = any(v_remove);
  get diagnostics n_con = row_count;
  select count(*) into k_con from contacts where import_id = i.id;

  update imports set status = 'undone', undone_at = now() where id = i.id;
  perform emit_event(i.workspace_id, 'import.undone', 'import', i.id, v_actor,
    jsonb_build_object('import_id', i.id, 'kind', i.kind, 'removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg,
      'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv, 'voided_consents', n_void, 'visibility', 'internal',
      'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off)
      || case when i.kind = 'form_responses' then jsonb_build_object('form_id', i.form_id, 'removed_responses', n_resp) else '{}'::jsonb end);
  return jsonb_build_object('removed_contacts', n_con, 'removed_conversations', n_conv, 'removed_messages', n_msg, 'reverted_contacts', cardinality(v_revert), 'kept_contacts', k_con, 'kept_conversations', k_conv,
    'removed_tag_links', n_links, 'removed_sites', n_sites, 'removed_field_values', n_vals, 'removed_tags', n_tags, 'removed_fields', n_defs, 'reverted_mail_off', n_off, 'voided_consents', n_void);
end $$;

-- 4) 가져온 발송은 본문이 없다. 복사하거나 테스트로 보낼 수 없다
create or replace function public.cmd_send_create(p_ws uuid, p_actor jsonb, p_subject text default '', p_blocks jsonb default '[]', p_from uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_src sends;
begin
  if p_from is not null then
    select * into v_src from sends where id = p_from and workspace_id = p_ws and deleted_at is null;
    if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
    if v_src.import_id is not null then raise exception 'send_imported' using errcode = 'P0001'; end if;
  end if;
  insert into sends (workspace_id, subject, preheader, blocks, audience, created_by)
  values (p_ws, left(coalesce(nullif(p_subject, ''), v_src.subject, ''), 200), coalesce(v_src.preheader, ''),
    case when p_from is not null then v_src.blocks else coalesce(p_blocks, '[]') end, coalesce(v_src.audience, '{}'),
    case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
  returning id into v_id;
  perform emit_event(p_ws, 'send.created', 'send', v_id, p_actor, jsonb_build_object('send_id', v_id, 'kind', 'mail', 'copied_from', p_from));
  return v_id;
end $$;

create or replace function public.cmd_send_test_sent(p_ws uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from sends where id = p_id and workspace_id = p_ws and import_id is not null) then
    raise exception 'send_imported' using errcode = 'P0001';
  end if;
  update sends set test_sent_at = now() where id = p_id and workspace_id = p_ws and deleted_at is null;
end $$;
