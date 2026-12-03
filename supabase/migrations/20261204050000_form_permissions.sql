-- quiry 폼 권한 4개: 설문 보기, 설문 관리, 응답 보기(CSV 포함), 설문 삭제. 사이트 권한이고 전체 28개가 32개가 된다. 운영 DB 에는 사람이 적용한다.
insert into public.permissions (key, area, description, scope) values
  ('form.read', 'form', '설문 보기', 'site'),
  ('form.manage', 'form', '설문 관리', 'site'),
  ('form.response.read', 'form', '응답 보기', 'site'),
  ('form.delete', 'form', '설문 삭제', 'site')
on conflict (key) do update set area = excluded.area, description = excluded.description, scope = excluded.scope;

-- 기존 '전체 권한' 그룹과 토큰: 새 키를 빼고 나머지 권한을 모두 가진 그룹(토큰)에만 새 키를 넣는다. 일부만 가진 그룹은 그대로 둔다.
insert into public.permission_group_items (group_id, permission_key)
select g.id, f.key
from public.permission_groups g
cross join (select key from public.permissions where key like 'form.%') f
where not exists (
  select 1 from public.permissions p
  where p.key not like 'form.%'
    and not exists (select 1 from public.permission_group_items i where i.group_id = g.id and i.permission_key = p.key))
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['api_tokens', 'oauth_tokens'] loop
    execute format($f$
      update public.%I set permission_keys = (select array_agg(distinct x) from unnest(permission_keys || array['form.read','form.manage','form.response.read','form.delete']) x)
      where permission_keys is not null and not exists (select 1 from public.permissions p where p.key not like 'form.%%' and not (p.key = any (permission_keys)))
    $f$, t);
  end loop;
end $$;

-- RLS: 설문과 질문은 form.read 또는 form.manage, 응답은 form.response.read 로 읽는다(기존 문의 권한 조건을 대체)
drop policy if exists member_read on public.forms;
create policy member_read on public.forms for select to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['form.read', 'form.manage']));

drop policy if exists member_read on public.form_questions;
create policy member_read on public.form_questions for select to authenticated
  using (exists (select 1 from public.forms f where f.id = form_questions.form_id
    and public.account_has_site_permission(auth.uid(), f.workspace_id, f.widget_id, array['form.read', 'form.manage'])));

drop policy if exists member_read on public.form_responses;
create policy member_read on public.form_responses for select to authenticated
  using (public.account_has_site_permission(auth.uid(), workspace_id, widget_id, array['form.response.read']));
