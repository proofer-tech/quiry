-- i18n: 콘솔 언어(계정), 고객 언어(연락처). 위젯 언어는 workspaces.settings.widget_locale 에 두므로 컬럼이 필요 없다.
-- 기본은 모두 ko 라서 지금 화면은 바뀌지 않는다. 운영 DB 에는 사람이 승인한 뒤 적용한다.
alter table public.accounts add column if not exists locale text not null default 'ko' check (locale in ('ko','en'));
alter table public.contacts add column if not exists locale text check (locale in ('ko','en'));
update public.workspaces set settings = jsonb_set(settings, '{widget_locale}', '"ko"') where not (settings ? 'widget_locale');
