-- 워크스페이스 첨부 사용 용량(바이트). 첨부 용량 한도(plans.attach_gb)로 올리기를 막는 판정에 쓴다(티켓 af07c9d5).
-- 경로 규칙은 <워크스페이스 id>/<대화 id>/<파일>이라 객체 이름 첫 조각으로 모은다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 되돌리기: drop function if exists public.attach_bytes(uuid);
create or replace function public.attach_bytes(p_ws uuid) returns bigint language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0)::bigint
  from storage.objects o where o.bucket_id = 'attachments' and o.name like p_ws::text || '/%'
$$;
revoke all on function public.attach_bytes(uuid) from public, anon, authenticated;
grant execute on function public.attach_bytes(uuid) to service_role;
