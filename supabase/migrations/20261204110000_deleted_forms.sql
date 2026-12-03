-- 지운 설문 id 기록. 설문은 행을 지우므로 없는 id 와 지운 id 를 가르려면 id 만 남겨 둔다(이름은 남기지 않는다).
-- 워크스페이스를 지울 때 cascade 로 지워지는 설문도 남지만 FK 는 걸지 않는다. 운영 DB 에는 사람이 적용한다.
create table if not exists public.deleted_forms (
  id uuid primary key,
  workspace_id uuid not null,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_forms enable row level security;
comment on table public.deleted_forms is '지운 설문 id. 공개 설문 조회와 응답 제출이 없는 id(404)와 지운 설문(닫힘)을 가른다. 앱 서버(서비스 키)만 읽는다.';

create or replace function public.trg_forms_deleted() returns trigger language plpgsql as $$
begin
  insert into public.deleted_forms (id, workspace_id) values (old.id, old.workspace_id) on conflict do nothing;
  return old;
end $$;
drop trigger if exists forms_deleted on public.forms;
create trigger forms_deleted after delete on public.forms for each row execute function public.trg_forms_deleted();
