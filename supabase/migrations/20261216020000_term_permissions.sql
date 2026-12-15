-- term.read, term.write 권한 신설. 동의 테이블 조회 정책과 약관과 동의 화면, 동의 이력, 동의 API는 send 권한이 아니라 이 권한으로 판정한다.
-- 기존 권한 그룹과 토큰은 send.read 를 가졌으면 term.read, send.write 를 가졌으면 term.write 를 같은 값으로 받는다(추가만, 기존 키는 지우지 않는다).
-- 프로덕션 적용은 사용자 승인 뒤에 한다.
insert into public.permissions (key, area, description, scope) values
  ('term.read', 'term', '약관과 동의 보기', 'workspace'),
  ('term.write', 'term', '약관과 동의 작성', 'workspace')
on conflict (key) do update set area = excluded.area, description = excluded.description, scope = excluded.scope;

insert into public.permission_group_items (group_id, permission_key)
select i.group_id, 'term.' || split_part(i.permission_key, '.', 2)
from public.permission_group_items i
where i.permission_key in ('send.read', 'send.write')
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['api_tokens', 'oauth_tokens'] loop
    execute format($f$
      update public.%1$I set permission_keys = (select array_agg(distinct x) from unnest(permission_keys
        || case when 'send.read' = any (permission_keys) then array['term.read'] else array[]::text[] end
        || case when 'send.write' = any (permission_keys) then array['term.write'] else array[]::text[] end) x)
      where permission_keys is not null and (('send.read' = any (permission_keys) and not 'term.read' = any (permission_keys)) or ('send.write' = any (permission_keys) and not 'term.write' = any (permission_keys)))
    $f$, t);
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['consent_items', 'consent_texts', 'consent_events', 'consents'] loop
    execute format('drop policy if exists ws_read on public.%I', t);
    execute format($p$create policy ws_read on public.%I for select to authenticated using (public.account_has_site_permission(auth.uid(), workspace_id, null, array['term.read', 'term.write']))$p$, t);
  end loop;
end $$;
