-- 기한이 지난 임시 워크스페이스는 받은 것을 지우고(워크스페이스 삭제) 연결 기록은 남긴다. 연결 링크가 "기한 지남"을 보여 주려면 행이 남아야 한다.
alter table public.claimables add column if not exists purged_at timestamptz;
alter table public.claimables alter column workspace_id drop not null;
alter table public.claimables drop constraint if exists claimables_workspace_id_fkey;
alter table public.claimables add constraint claimables_workspace_id_fkey foreign key (workspace_id) references public.workspaces(id) on delete set null;
