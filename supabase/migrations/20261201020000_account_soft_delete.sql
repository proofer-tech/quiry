-- 계정 탈퇴를 soft delete 로: 탈퇴를 누르면 deleted_at 을 찍고, 30일 뒤 runPurge 가 지운다.
-- 운영 적용은 사람 승인 뒤에 한다.
alter table public.accounts add column if not exists deleted_at timestamptz;
