-- DKIM 만 필수다. 기존 행의 mail_from, spf 레코드를 선택으로 바꾼다. 상태는 다음 check 가 판정한다.
update send_mail_domains
set dns_records = (
  select coalesce(jsonb_agg(case when e->>'purpose' in ('mail_from','spf') then jsonb_set(e, '{required}', 'false'::jsonb) else e end order by o), '[]'::jsonb)
  from jsonb_array_elements(dns_records) with ordinality as t(e, o)
)
where jsonb_typeof(dns_records) = 'array' and dns_records @> '[{"required": true}]'::jsonb;
