-- 메일용 파비콘. 어떤 형식이든 32px PNG data URL 로 바꿔 둔다. 운영 DB 에는 사람이 적용한다.
alter table public.widgets add column if not exists favicon_png text;
