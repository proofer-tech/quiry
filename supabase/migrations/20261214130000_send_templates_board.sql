-- 발송 템플릿 목록(시안 SendTemplates)의 종류, 사이트, 쓴 횟수, 마지막 수정 작성자 열.
-- site_key 가 null 이면 모든 사이트에서 쓰는 템플릿이다.
alter table public.send_templates
  add column if not exists purpose text check (purpose in ('general', 'ad')),
  add column if not exists site_key text,
  add column if not exists used_count integer not null default 0,
  add column if not exists updated_by uuid;
