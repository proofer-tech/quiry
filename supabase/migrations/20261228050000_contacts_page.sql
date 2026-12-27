-- 고객 목록의 거르기, 정렬, 쪽 넘기기, 건수를 DB 에서 한 번에 한다(읽기 전용, 멱등). 적용 순서: 이 파일 먼저, 코드 나중.
-- 판정 규칙은 src/lib/crm-data.ts 의 contactsIndex 와 같아야 한다(scripts/test-contacts-page.sh 가 비교한다).
-- 권한 판정은 TS 가 하고 결과(사이트 id, 계정 id, 불리언)를 p 로 넘긴다.

-- 연락처 열람 권한과 무관하게 이름 정렬에 쓰는 표시 문자열(src/lib/identity.ts 의 displayIdentity, fmtPhone, maskIdentity)
create or replace function public.contact_display(p_kind text, v text, p_pii boolean) returns text
language plpgsql immutable set search_path = public as $$
declare f text := v; d text; a int; c int; n text; u text;
begin
  if p_kind <> 'phone' then
    if p_pii then return v; end if;
    u := split_part(v, '@', 1);
    return left(u, 2) || repeat('*', greatest(1, length(u) - 2)) || '@' || split_part(v, '@', 2);
  end if;
  if v ~ '^\+[0-9]{8,15}$' then
    if v like '+82%' then
      d := '0' || substr(v, 4);
      a := case when d like '02%' then 2 when d ~ '^050[0-9]' then 4 else 3 end;
      n := substr(d, a + 1);
      if length(n) between 7 and 8 then f := left(d, a) || '-' || left(n, length(n) - 4) || '-' || right(n, 4); end if;
    else
      d := substr(v, 2);
      c := case when d ~ '^[17]' then 1 when d ~ '^(20|27|3[0-469]|4[0134-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])' then 2 else 3 end;
      n := substr(d, c + 1);
      f := '+' || left(d, c) || ' ' || case when length(n) > 7 then left(n, length(n) - 7) || ' ' else '' end
        || substr(n, greatest(1, length(n) - 6), greatest(0, length(n) - 4 - greatest(0, length(n) - 7))) || ' ' || right(n, 4);
    end if;
  end if;
  if p_pii then return f; end if;
  if f ~ '^[0-9]{2,4}-[0-9]{3,4}-[0-9]{4}$' then return regexp_replace(f, '-[0-9]{3,4}-', '-****-'); end if;
  return case when length(v) > 6 then left(v, length(v) - 6) || '****' || right(v, 2) else '****' end;
end $$;

-- 필드 조건 하나(crm-data.ts 의 fieldMatch). 숫자로 읽을 수 없는 값은 맞지 않는다
create or replace function public.contact_field_match(c jsonb, v text) returns boolean
language sql immutable set search_path = public as $$
  select case c->>'kind'
    when 'text' then strpos(lower(v), lower(c->>'v')) > 0
    when 'link' then strpos(lower(v), lower(c->>'v')) > 0
    when 'select' then v = c->>'v'
    when 'number' then coalesce(
      (coalesce(c->>'a', '') = '' or (case when v ~ re then v::numeric end) >= (case when c->>'a' ~ re then (c->>'a')::numeric end))
      and (coalesce(c->>'b', '') = '' or (case when v ~ re then v::numeric end) <= (case when c->>'b' ~ re then (c->>'b')::numeric end)), false)
    else (coalesce(c->>'a', '') = '' or v collate "C" >= c->>'a') and (coalesce(c->>'b', '') = '' or v collate "C" <= c->>'b')
  end
  from (select '^\s*[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]{1,3})?\s*$' as re) x
$$;

create or replace function public.contacts_page(p_ws uuid, p jsonb) returns jsonb
language plpgsql stable set search_path = public
-- 고객을 한꺼번에 가져온 직후처럼 통계가 없으면 계획기가 행 수를 1로 보고 중첩 루프를 골라 1만 명에서 60초를 넘긴다. 모든 조인이 같음 조건이라 끈다
set enable_nestloop = off as $$
declare
  -- 권한 범위. contact_sites 가 null 이면 전체, conv 가 null 이면 문의를 볼 수 없다
  v_cscope uuid[] := case when jsonb_typeof(p->'contact_sites') = 'array' then array(select jsonb_array_elements_text(p->'contact_sites'))::uuid[] end;
  v_conv boolean := jsonb_typeof(p->'conv') = 'object';
  v_call boolean := coalesce((p->'conv'->>'all')::boolean, false);
  v_csites uuid[] := array(select jsonb_array_elements_text(coalesce(p->'conv'->'sites', '[]')))::uuid[];
  v_cnull boolean := coalesce((p->'conv'->>'null')::boolean, false);
  v_msites uuid[] := array(select jsonb_array_elements_text(coalesce(p->'conv'->'mine_sites', '[]')))::uuid[];
  v_mnull boolean := coalesce((p->'conv'->>'mine_null')::boolean, false);
  v_me uuid := (p->>'account')::uuid;
  v_pii boolean := coalesce((p->>'pii')::boolean, false);
  v_send boolean := coalesce((p->>'send')::boolean, false);
  v_imp uuid := (p->>'imp')::uuid;
  -- 조건
  v_q text := nullif(p->>'q', '');
  v_phone text := p->>'phone';
  v_like text := p->>'msg_like';
  v_view text := coalesce(p->>'view', 'all');
  v_sites text[] := array(select jsonb_array_elements_text(coalesce(p->'sites', '[]')));
  v_status text[] := array(select jsonb_array_elements_text(coalesce(p->'status', '[]')));
  v_who text[] := array(select jsonb_array_elements_text(coalesce(p->'who', '[]')));
  v_contact text[] := array(select jsonb_array_elements_text(coalesce(p->'contact', '[]')));
  v_src text[] := array(select jsonb_array_elements_text(coalesce(p->'src', '[]')));
  v_mail text[] := array(select jsonb_array_elements_text(coalesce(p->'send_mail', '[]')));
  v_tags text[] := array(select jsonb_array_elements_text(coalesce(p->'tags', '[]')));
  v_tagall boolean := coalesce((p->>'tag_all')::boolean, false);
  v_fields jsonb := coalesce(p->'fields', '[]');
  v_seen timestamptz := (p->>'seen_after')::timestamptz;
  v_first timestamptz := (p->>'first_after')::timestamptz;
  v_new timestamptz := (p->>'new_after')::timestamptz;
  v_drafts boolean := coalesce((p->>'drafts')::boolean, false);
  -- 동의 조건
  v_item uuid := (p->'consent'->>'item')::uuid;
  v_channels text[] := array(select jsonb_array_elements_text(coalesce(p->'consent'->'channels', '[]')));
  v_cstat text[] := array(select jsonb_array_elements_text(coalesce(p->'consent'->'statuses', '[]')));
  v_csite text := p->'consent'->>'site';
  v_cver text := p->'consent'->>'version';
  v_channel text;
  v_latest uuid;
  -- 정렬과 쪽
  v_sort text := coalesce(p->>'sort', 'seen');
  v_ko boolean := coalesce(p->>'locale', 'ko') = 'ko';
  v_unnamed text := coalesce(p->>'unnamed', '');
  v_offset int := greatest(0, coalesce((p->>'offset')::int, 0));
  v_limit int := greatest(0, coalesce((p->>'limit')::int, 300));
  v_out jsonb;
begin
  if v_item is not null then
    select case template_key when 'marketing_email' then 'mail' when 'marketing_sms' then 'sms' when 'night_ad' then 'sms' end
      into v_channel from consent_items where workspace_id = p_ws and id = v_item;
    select id into v_latest from consent_texts where workspace_id = p_ws and item_id = v_item and published_at is not null
      order by effective_on desc, seq desc limit 1;
  end if;

  with pool as materialized (
    select c.id, c.name, c.external_id, c.draft, c.locked_at is not null as locked, c.last_seen_at, c.created_at, c.send_mail_off_at is not null as mail_off,
      case when c.source <> 'channeltalk' and c.import_id is not null then 'import' else c.source end as source
    from contacts c
    where c.workspace_id = p_ws and c.merged_into is null and c.deleted_at is null
      and (v_imp is null or c.id in (select ic.contact_id from import_contacts ic where ic.import_id = v_imp))
      and (v_cscope is null or c.id in (select s.contact_id from contact_sites s where s.workspace_id = p_ws and s.widget_id = any(v_cscope)))
  ), conv as materialized (
    select v.id, v.contact_id, v.status, v.assignee_account_id, v.last_message_at, v.last_message_sender, v.created_at
    from conversations v
    where v.workspace_id = p_ws and v_conv
      and (v_call or v.widget_id = any(v_csites) or (v_cnull and v.widget_id is null)
        or (v.assignee_account_id = v_me and (v.widget_id = any(v_msites) or (v_mnull and v.widget_id is null))))
  ), ca as (
    select contact_id, count(*) as total, count(*) filter (where status = 'open') as open, count(*) filter (where status = 'snoozed') as snoozed,
      count(*) filter (where status = 'closed') as closed, max(last_message_at) as last_at,
      min(last_message_at) filter (where status = 'open' and last_message_sender = 'contact') as waiting,
      min(least(created_at, last_message_at)) as first_at,
      array_agg(distinct assignee_account_id::text) filter (where assignee_account_id is not null) as who
    from conv group by contact_id
  ), ident as materialized (
    -- 잠긴 고객의 연락처는 읽지 않는다
    select i.contact_id, i.kind, i.value, i.verified_at, i.bounced_at
    from contact_identities i join pool c on c.id = i.contact_id and not c.locked
    where i.workspace_id = p_ws
  ), ia as (
    select contact_id, bool_or(kind = 'email') as has_email, bool_or(kind <> 'email') as has_phone, bool_or(verified_at is not null) as verified,
      bool_or(kind = 'email' and bounced_at is not null) as bad, bool_or(kind = 'email' and bounced_at is null) as good,
      bool_or(v_pii and v_q is not null and (strpos(lower(value), v_q) > 0
        or (kind = 'phone' and v_phone is not null and strpos(regexp_replace(value, '[^0-9]', '', 'g'), v_phone) > 0))) as hit
    from ident group by contact_id
  ), dup as (
    select distinct i.contact_id from ident i
    join (select kind, lower(value) as value from ident group by 1, 2 having count(distinct contact_id) > 1) d on d.kind = i.kind and d.value = lower(i.value)
  ), sa as (
    select contact_id, array_agg(widget_id::text order by widget_id) as sites from contact_sites where workspace_id = p_ws group by contact_id
  ), ta as (
    select l.contact_id, array_agg(l.tag_id::text) as tags
    from contact_tag_links l join contact_tags t on t.id = l.tag_id and t.workspace_id = p_ws
    where l.workspace_id = p_ws group by l.contact_id
  ), bymsg as (
    select distinct v.contact_id from conv v
    where v_like is not null and v.id in (select m.conversation_id from messages m where m.workspace_id = p_ws and m.body ilike v_like limit 500)
  ), base as (
    select c.id, c.draft, c.locked, c.name, c.created_at,
      case when c.locked then '' else c.source end as source,
      case when c.locked then null else c.last_seen_at end as last_seen_at,
      coalesce(ca.total, 0) as total,
      case when c.locked then 0 else coalesce(ca.open, 0) end as open,
      case when c.locked then 0 else coalesce(ca.snoozed, 0) end as snoozed,
      case when c.locked then 0 else coalesce(ca.closed, 0) end as closed,
      case when c.locked then null else ca.last_at end as last_at,
      case when c.locked then null else ca.waiting end as waiting,
      least(c.created_at, ca.first_at) as first_seen,
      case when c.locked then '{}'::text[] else coalesce(ca.who, '{}') end as who,
      coalesce(sa.sites, '{}') as sites,
      case when c.locked then '{}'::text[] else coalesce(ta.tags, '{}') end as tags,
      coalesce(ia.has_email, false) as has_email, coalesce(ia.has_phone, false) as has_phone, coalesce(ia.verified, false) as verified,
      dup.contact_id is not null as dup,
      case when not v_send or c.locked then 'on' when c.mail_off then 'off' when ia.bad and not ia.good then 'bounced' else 'on' end as mail,
      case when k.contact_id is null then 'none' when k.status = 'withdrawn' then 'withdrawn'
        when v_latest is not null and k.text_id is distinct from v_latest then 'reconfirm' else 'granted' end as cstate,
      (cardinality(v_channels) = 0 or coalesce(v_channel = any(v_channels), false))
        and (v_csite is null or v_csite = any(coalesce(sa.sites, '{}')))
        and (v_cver is null or exists (select 1 from consent_texts x where x.id = k.text_id and x.workspace_id = p_ws and x.item_id = v_item and x.published_at is not null and x.version = v_cver)) as cbase
    from pool c
    left join ca on ca.contact_id = c.id
    left join ia on ia.contact_id = c.id
    left join dup on dup.contact_id = c.id
    left join sa on sa.contact_id = c.id
    left join ta on ta.contact_id = c.id
    left join consents k on v_item is not null and k.workspace_id = p_ws and k.item_id = v_item and k.contact_id = c.id
    where v_q is null or (not c.locked and (
      strpos(lower(coalesce(c.name, '')), v_q) > 0
      or (v_pii and strpos(lower(coalesce(c.external_id, '')), v_q) > 0)
      or coalesce(ia.hit, false)
      or c.id in (select contact_id from bymsg)))
  ), flag as (
    -- 잠긴 고객은 숨긴 값이 필요한 조건이 걸리면 빠진다. 사이트, 처음 방문, 빠른 보기만 통과한다
    select b.*,
      coalesce(case v_view when 'open' then open > 0 when 'waiting' then waiting is not null when 'new' then first_seen > v_new
        when 'verified' then verified when 'dup' then dup else true end, false) as ok_view,
      cardinality(v_sites) = 0 or sites && v_sites as ok_sites,
      cardinality(v_status) = 0 or (not locked and (
        ('open' = any(v_status) and open > 0) or ('waiting' = any(v_status) and waiting is not null) or ('snoozed' = any(v_status) and snoozed > 0)
        or ('closed' = any(v_status) and total > 0 and open + snoozed = 0) or ('none' = any(v_status) and total = 0))) as ok_status,
      cardinality(v_who) = 0 or who && v_who as ok_who,
      v_seen is null or coalesce(last_seen_at > v_seen, false) as ok_seen,
      cardinality(v_contact) = 0 or (not locked and (has_email or not 'email' = any(v_contact))
        and (has_phone or not 'phone' = any(v_contact)) and (verified or not 'verified' = any(v_contact))) as ok_contact,
      cardinality(v_tags) = 0 or case when v_tagall then tags @> v_tags else tags && v_tags end as ok_tags,
      jsonb_array_length(v_fields) = 0 or (not locked and not exists (
        select 1 from jsonb_array_elements(v_fields) d where not exists (
          select 1 from contact_field_values fv where fv.contact_id = b.id and fv.field_id = (d->>'id')::uuid and fv.workspace_id = p_ws
            and public.contact_field_match(d, fv.value)))) as ok_fields,
      cardinality(v_src) = 0 or (not locked and case when source in ('channeltalk', 'import') then source else 'widget' end = any(v_src)) as ok_src,
      v_first is null or first_seen > v_first as ok_first,
      cardinality(v_mail) = 0 or (not locked and mail = any(v_mail)) as ok_mail,
      v_item is null or (not locked and cbase and (cardinality(v_cstat) = 0 or cstate = any(v_cstat))) as ok_consent
    from base b
  ), r as materialized (
    select f.*, (not ok_view)::int + (not ok_sites)::int + (not ok_status)::int + (not ok_who)::int + (not ok_seen)::int + (not ok_contact)::int
      + (not ok_tags)::int + (not ok_fields)::int + (not ok_src)::int + (not ok_first)::int + (not ok_mail)::int + (not ok_consent)::int as nfail
    from flag f
  ), shown as (
    select * from r where v_drafts or not draft
  ), hit as (
    select * from shown where nfail = 0
  ), keyed as (
    select h.*,
      date_trunc('milliseconds', case v_sort
        when 'conv' then case when locked then created_at else coalesce(last_at, 'epoch') end
        when 'first' then first_seen
        when 'name' then null
        else coalesce(case when locked then created_at else last_seen_at end, 'epoch') end) as k_at,
      case when v_sort = 'name' then
        case when locked then (case when draft then v_unnamed else '' end)
          else coalesce(nullif(name, ''),
            (select public.contact_display(i.kind, i.value, v_pii) from contact_identities i where i.workspace_id = p_ws and i.contact_id = h.id order by (i.kind <> 'email'), i.id limit 1),
            v_unnamed) end
      end as k_name
    from hit h
  ), page as (
    select * from (
      select k.*, row_number() over (order by k_at desc nulls last,
        (case when v_ko then k_name end) collate "ko-x-icu", (case when not v_ko then k_name end) collate "en-x-icu", draft, id) as n
      from keyed k
    ) x where n > v_offset and n <= v_offset + v_limit
  ), active as (
    -- 묶음별 건수: 그 묶음을 뺀 나머지 조건으로 센다. 잠긴 고객은 사이트 묶음에만 센다
    select * from shown where not locked and nfail <= 1
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'total', total, 'open', open, 'snoozed', snoozed, 'closed', closed,
      'lastConvAt', last_at, 'waitingSince', waiting, 'firstSeen', first_seen, 'sites', sites, 'assignees', who) order by n) from page), '[]'),
    'matched', (select count(*) from hit),
    'total', (select count(*) from r where not draft),
    'draftCount', (select count(*) from r where draft),
    'viewCounts', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where open > 0), 'waiting', count(*) filter (where waiting is not null),
      'new', count(*) filter (where first_seen > v_new), 'verified', count(*) filter (where verified), 'dup', count(*) filter (where dup)) from r where not draft),
    'facets', jsonb_build_object(
      'sites', coalesce((select jsonb_object_agg(s, n) from (select s, count(*) as n from shown, unnest(sites) s where nfail = 0 or (nfail = 1 and not ok_sites) group by s) x), '{}'),
      'tags', coalesce((select jsonb_object_agg(t, n) from (select t, count(*) as n from active, unnest(tags) t where nfail = 0 or not ok_tags group by t) x), '{}'),
      'who', coalesce((select jsonb_object_agg(w, n) from (select w, count(*) as n from active, unnest(who) w where nfail = 0 or not ok_who group by w) x), '{}'),
      'status', (select jsonb_build_object('open', count(*) filter (where open > 0), 'waiting', count(*) filter (where waiting is not null),
        'snoozed', count(*) filter (where snoozed > 0), 'closed', count(*) filter (where total > 0 and open + snoozed = 0), 'none', count(*) filter (where total = 0))
        from active where nfail = 0 or not ok_status),
      'contact', (select jsonb_build_object('email', count(*) filter (where has_email), 'phone', count(*) filter (where has_phone), 'verified', count(*) filter (where verified))
        from active where nfail = 0 or not ok_contact),
      'sendMail', (select jsonb_build_object('on', count(*) filter (where mail = 'on'), 'off', count(*) filter (where mail = 'off'), 'bounced', count(*) filter (where mail = 'bounced'))
        from active where nfail = 0 or not ok_mail),
      'seen', (select jsonb_build_object('today', count(*) filter (where last_seen_at > now() - interval '24 hours'),
        '7d', count(*) filter (where last_seen_at > now() - interval '168 hours'), '30d', count(*) filter (where last_seen_at > now() - interval '720 hours'))
        from active where nfail = 0 or not ok_seen),
      'src', (select jsonb_build_object('widget', count(*) filter (where source not in ('channeltalk', 'import')), 'channeltalk', count(*) filter (where source = 'channeltalk'),
        'import', count(*) filter (where source = 'import')) from active where nfail = 0 or not ok_src)),
    'consentCounts', case when v_item is null then '{}'::jsonb else (select jsonb_build_object(
      'granted', count(*) filter (where cstate = 'granted'), 'none', count(*) filter (where cstate = 'none'),
      'withdrawn', count(*) filter (where cstate = 'withdrawn'), 'reconfirm', count(*) filter (where cstate = 'reconfirm'))
      from active where (nfail = 0 or not ok_consent) and cbase) end,
    -- 동의 항목 옆 건수: 워크스페이스의 동의함 기록 수(조건과 권한 범위를 걸지 않는다)
    'consentGranted', case when v_send then coalesce((select jsonb_object_agg(item_id, n) from (select item_id, count(*) as n from consents where workspace_id = p_ws and status = 'granted' group by item_id) x), '{}') else '{}'::jsonb end
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.contact_display(text, text, boolean) from public, anon, authenticated;
grant execute on function public.contact_display(text, text, boolean) to service_role;
revoke all on function public.contact_field_match(jsonb, text) from public, anon, authenticated;
grant execute on function public.contact_field_match(jsonb, text) to service_role;
revoke all on function public.contacts_page(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.contacts_page(uuid, jsonb) to service_role;
