-- 사이트별 설치 상태: 코어를 마지막으로 본 때와 모듈(form 등)을 마지막으로 본 때. 추가만 하고 기존 데이터는 건드리지 않는다.
alter table public.widgets add column if not exists core_seen_at timestamptz;

create table if not exists public.widget_modules (
  widget_id uuid not null references public.widgets(id) on delete cascade,
  name text not null,
  version text,
  seen_at timestamptz not null default now(),
  primary key (widget_id, name)
);
alter table public.widget_modules enable row level security;
comment on table public.widget_modules is '사이트 코어가 보고한 모듈 이름과 버전, 마지막으로 본 때. 설치 상태 조회용';
