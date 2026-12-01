-- 계정 탈퇴를 soft delete 로: 탈퇴를 누르면 deleted_at 을 찍고, 30일 뒤 runPurge 가 지운다.
-- 운영 적용은 사람 승인 뒤에 한다.
alter table public.accounts add column if not exists deleted_at timestamptz;

-- 탈퇴 예약은 멤버십 status 를 withdrawn 으로 바꾼다. 원래 제약은 active, suspended 만 허용했다(운영은 적용됨).
alter table public.memberships drop constraint if exists memberships_status_check;
alter table public.memberships add constraint memberships_status_check check (status = any (array['active'::text, 'suspended'::text, 'withdrawn'::text]));
