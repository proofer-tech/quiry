-- 사이트 설치 출처(core.js data-ref): 코어가 처음 연결될 때의 값과 시각을 한 번만 남긴다. 추가만 하고 기존 데이터는 건드리지 않는다.
alter table public.widgets add column if not exists install_ref text;
alter table public.widgets add column if not exists install_ref_at timestamptz;
