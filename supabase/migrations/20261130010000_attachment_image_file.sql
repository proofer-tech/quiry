-- messages.attachments 에 image, file 종류를 더한다.
--   image: { type, path, name, size, mime, width?, height? }
--   file:  { type, path, name, size, mime }
-- 되돌리기: 이 함수를 20261130000000_attachment_link.sql 의 정의로 다시 만든다(image, file 첨부가 남아 있으면 먼저 지운다).
--   버킷과 정책은 drop policy attachments_member_read on storage.objects; 로 정책을 지우고, 올린 파일을 지운 뒤 storage.buckets 의 attachments 행을 지운다.
create or replace function public.message_attachments_valid(a jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(a) = 'array' and jsonb_array_length(a) <= 20 and not exists (
    select 1 from jsonb_array_elements(a) e
    where not coalesce(jsonb_typeof(e) = 'object' and case e->>'type'
      when 'faq' then jsonb_typeof(e->'q') = 'string' and jsonb_typeof(e->'a') = 'string'
      when 'link' then jsonb_typeof(e->'url') = 'string'
      when 'image' then jsonb_typeof(e->'path') = 'string' and jsonb_typeof(e->'name') = 'string' and jsonb_typeof(e->'size') = 'number'
      when 'file' then jsonb_typeof(e->'path') = 'string' and jsonb_typeof(e->'name') = 'string' and jsonb_typeof(e->'size') = 'number'
      else false end, false))
$$;

-- 비공개 버킷 attachments. 경로는 <워크스페이스 id>/<대화 id>/<uuid>-<파일 이름>.
-- 운영자는 자기 워크스페이스 폴더만 읽는다. 고객은 정책이 없어 서버(service_role)를 거쳐서만 올리고 읽는다.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

drop policy if exists attachments_member_read on storage.objects;
create policy attachments_member_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.account_has_site_permission(auth.uid(), ((storage.foldername(name))[1])::uuid, null,
      array['conversation.read.all', 'conversation.read.assigned', 'conversation.reply', 'conversation.note']));
