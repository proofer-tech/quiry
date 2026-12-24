-- 발신 도메인 소유 확인 키(워크스페이스와 도메인 쌍마다 하나)와 TXT 확인 상태. 더하기만, nullable 이라 옛 코드는 이 열을 몰라도 돈다.
alter table public.send_mail_domains add column if not exists ownership_key text;
alter table public.send_mail_domains add column if not exists txt_status text;
alter table public.send_mail_domains add column if not exists txt_verified_at timestamptz;

-- 키: uuid v4 둘을 이어 만든 난수(244비트). 이미 있는 행은 건드리지 않는다.
update public.send_mail_domains
   set ownership_key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where ownership_key is null;

-- 이미 verified 인 행은 TXT 확인됨으로 채운다. pending 과 failed 는 미확인.
update public.send_mail_domains
   set txt_status = 'success', txt_verified_at = coalesce(verified_at, now())
 where status = 'verified' and txt_status is null;
update public.send_mail_domains set txt_status = 'pending' where txt_status is null;

-- 안내 표에 소유 확인 TXT 를 더한다(없는 행만).
update public.send_mail_domains
   set dns_records = coalesce(dns_records, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'type', 'TXT', 'name', '_quiry.' || domain, 'value', 'quiry-verify=' || ownership_key, 'purpose', 'ownership', 'required', true))
 where not exists (select 1 from jsonb_array_elements(coalesce(dns_records, '[]'::jsonb)) e where e->>'purpose' = 'ownership');
