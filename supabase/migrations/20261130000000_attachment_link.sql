-- messages.attachments 에 link 종류를 더한다: { type, url, title?, description?, image?, site? }
-- 되돌리기: 이 함수를 20261129130000_message_attachments.sql 의 정의로 다시 만든다(link 첨부가 남아 있으면 먼저 지운다)
create or replace function public.message_attachments_valid(a jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(a) = 'array' and jsonb_array_length(a) <= 20 and not exists (
    select 1 from jsonb_array_elements(a) e
    where not coalesce(jsonb_typeof(e) = 'object' and case e->>'type'
      when 'faq' then jsonb_typeof(e->'q') = 'string' and jsonb_typeof(e->'a') = 'string'
      when 'link' then jsonb_typeof(e->'url') = 'string'
      else false end, false))
$$;
