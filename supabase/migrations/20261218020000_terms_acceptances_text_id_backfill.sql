-- 기존 동의 기록(terms_acceptances)에 동의한 약관 버전(text_id)을 채운다(요구 ab575a02, 티켓 b6b18d0b). 행을 지우거나 edition 을 바꾸지 않고, text_id 가 null 인 칸만 채운다.
-- edition 이 날짜(예 2026-12-02)인 행은 quiry 사이트의 같은 항목에서 posted_on 이 그 날짜인 버전에 잇는다(겹치면 seq 가 가장 큰 버전). 이어지지 않는 행은 null 로 남는다.
-- 항목 id 는 src/lib/legal.ts 의 QUIRY_LEGAL_ITEMS 와 같다.
-- 되돌리는 SQL: update public.terms_acceptances set text_id = null where edition ~ '^\d{4}-\d{2}-\d{2}$';
update public.terms_acceptances a set text_id = (
  select t.id from public.consent_texts t
  where t.item_id = case a.doc when 'terms' then 'd08bb04a-be7c-4c06-8c8c-0cc02d6ef4d5'::uuid else 'a9879f9f-21c2-44ff-8880-8ba3e2c09f51'::uuid end
    and t.published_at is not null and t.posted_on::text = a.edition
  order by t.seq desc limit 1)
where a.text_id is null and a.edition ~ '^\d{4}-\d{2}-\d{2}$';
