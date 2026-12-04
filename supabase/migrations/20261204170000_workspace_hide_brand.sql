-- quiry 표시 숨김 설정. Partner 요금제에서만 효력이 있고(판정은 src/lib/brand.ts), 기본은 표시한다.
alter table public.workspaces add column if not exists hide_brand boolean not null default false;
