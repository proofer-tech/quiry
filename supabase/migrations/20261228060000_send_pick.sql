-- 센드 받는 사람 고르기(표, 전체 고르기, 조건 건수)를 DB 에서 한다(읽기 전용, 멱등). 적용 순서: 20261228050000_contacts_page 다음, 코드 앞.
-- 조건과 권한 범위는 contacts_page 를 그대로 부르므로 거르기 규칙이 갈라지지 않는다. 판정은 scripts/test-contacts-page.sh 가 TS 기준과 비교한다.

-- a: mode('page' 표 한 쪽, 'ids' 전체 고르기, 'cond' 조건에 맞는 고객), pick(체크한 id), q(소문자), view(all, in, out), page, per,
--    all(조건 없는 contacts_page 인자. 검색하거나 조건 밖에서 체크한 사람이 있을 때 쓴다. 조건이 없으면 null 이다)
create or replace function public.send_pick(p_ws uuid, p jsonb, a jsonb) returns jsonb
language plpgsql stable set search_path = public
set enable_nestloop = off as $$
declare
  v_every constant jsonb := '{"offset":0,"limit":1000000000}';
  v_mode text := a->>'mode';
  v_q text := nullif(a->>'q', '');
  v_view text := coalesce(a->>'view', 'all');
  v_per int := greatest(1, coalesce((a->>'per')::int, 10));
  v_page int := greatest(0, coalesce((a->>'page')::int, 0));
  v_pick uuid[] := array(select jsonb_array_elements_text(coalesce(a->'pick', '[]')))::uuid[];
  v_pii boolean := coalesce((p->>'pii')::boolean, false);
  v_send boolean := coalesce((p->>'send')::boolean, false);
  v_unnamed text := coalesce(p->>'unnamed', '');
  v_in uuid[];
  v_uni uuid[] := '{}';
  v_out jsonb;
begin
  -- 조건에 맞는 고객(잠긴 고객은 뺀다). 순서는 최근 접속
  select coalesce(array_agg(c.id order by x.n), '{}') into v_in
    from jsonb_array_elements(public.contacts_page(p_ws, p || v_every)->'rows') with ordinality x(r, n)
    join contacts c on c.id = (x.r->>'id')::uuid and c.locked_at is null;
  if v_mode = 'cond' then return to_jsonb(v_in); end if;

  -- 조건이 없으면 전체 고객이 조건에 맞는 고객과 같으므로 다시 거르지 않는다
  if jsonb_typeof(a->'all') is distinct from 'object' then v_uni := v_in;
  elsif v_q is not null or exists (select unnest(v_pick) except select unnest(v_in)) then
    select coalesce(array_agg(c.id order by x.n), '{}') into v_uni
      from jsonb_array_elements(public.contacts_page(p_ws, (a->'all') || v_every)->'rows') with ordinality x(r, n)
      join contacts c on c.id = (x.r->>'id')::uuid and c.locked_at is null;
  end if;

  with inr as (
    select id, n from unnest(v_in) with ordinality t(id, n)
  ), uni as (
    select id, n from unnest(v_uni) with ordinality t(id, n)
  ), pick as (
    select id, min(n) as n from unnest(v_pick) with ordinality t(id, n) group by id
  ), base as (
    -- 조건에 맞는 사람 뒤에, 조건 밖에서 체크한 사람을 체크한 순서로 붙인다
    select id, n from inr
    union all
    select k.id, cardinality(v_in) + k.n from pick k join uni u on u.id = k.id where not exists (select 1 from inr i where i.id = k.id)
  ), found as (
    select id, n from base where v_q is null
    union all
    select u.id, u.n from uni u
      join contacts c on c.id = u.id
      left join (
        select contact_id,
          string_agg((case when v_pii then value else '' end) || ' ' || public.contact_display(kind, value, v_pii), ' ' order by id) as text,
          (array_agg(public.contact_display(kind, value, v_pii) order by (kind <> 'email'), id))[1] as label
        from contact_identities where workspace_id = p_ws and v_q is not null group by contact_id
      ) d on d.contact_id = u.id
      where v_q is not null and strpos(lower(coalesce(nullif(c.name, ''), d.label, v_unnamed) || ' ' || coalesce(d.text, '')), v_q) > 0
  ), mail as (
    select contact_id, bool_or(bounced_at is not null) as bad, bool_or(bounced_at is null) as good
    from contact_identities where workspace_id = p_ws and kind = 'email' group by contact_id
  ), st as (
    select x.id,
      case when m.contact_id is null then 'noemail' when v_send and c.send_mail_off_at is not null then 'off'
        when v_send and m.bad and not m.good then 'bounced' else 'ok' end as state,
      k.id is not null as picked
    from (select id from base union select id from found) x
    join contacts c on c.id = x.id
    left join mail m on m.contact_id = x.id
    left join pick k on k.id = x.id
  ), list as (
    select f.id, f.n, s.state, s.state = 'ok' and s.picked as gets
    from found f join st s on s.id = f.id
    where v_view = 'all' or (v_view = 'in') = (s.state = 'ok' and s.picked)
  ), sum as (
    select count(*) as shown, count(*) filter (where state = 'ok') as pickable, count(*) filter (where gets) as picked,
      greatest(1, ceil(count(*)::numeric / v_per))::int as pages from list
  )
  select case when v_mode = 'ids' then coalesce((select jsonb_agg(id order by n) from list where state = 'ok'), '[]')
    else (select jsonb_build_object(
      'shown', m.shown, 'pickable', m.pickable, 'picked', m.picked, 'pages', m.pages, 'page', least(v_page, m.pages - 1),
      'cond', cardinality(v_in),
      'all', (select count(*) from base),
      'on', (select count(*) from base b join st s on s.id = b.id where s.state = 'ok' and s.picked),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'state', r.state, 'on', r.gets) order by r.n)
        from (select * from list order by n limit v_per offset least(v_page, m.pages - 1) * v_per) r), '[]'))
      from sum m)
  end into v_out;
  return v_out;
end $$;

-- 조건 팝오버의 선택 필드 값별 건수: { "필드 id\n값": 건수 }
create or replace function public.send_field_counts(p_ws uuid, p_fields uuid[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(field_id::text || E'\n' || value, n), '{}')
  from (select field_id, value, count(*) as n from contact_field_values where workspace_id = p_ws and field_id = any(p_fields) group by 1, 2) x
$$;

revoke all on function public.send_pick(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.send_pick(uuid, jsonb, jsonb) to service_role;
revoke all on function public.send_field_counts(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.send_field_counts(uuid, uuid[]) to service_role;
