-- 앱 즐겨찾기에 약관과 동의(term) 앱을 허용한다. 옛 행은 그대로 유효하다. 운영 DB 에는 사람이 적용한다.
alter table public.app_favorites drop constraint if exists app_favorites_app_check;
alter table public.app_favorites add constraint app_favorites_app_check check (app in ('inbox', 'form', 'link', 'send', 'term'));
