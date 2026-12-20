-- forms 보관 열(archived_at, archived_by)을 status 와 맞추는 백필과 트리거. 운영 DB 에는 사람이 적용한다.
-- 정본은 status 다. status='archived' 인데 archived_at 이 null 이거나, 그 밖의 상태인데 보관 열이 남은 행이 생겨 목록과 필터가 어긋났다.
-- 트리거 forms_archive_sync 가 insert 와 update 때마다 맞춘다: archived 이면 archived_at 이 null 일 때 now() 를 채우고, 아니면 archived_at 과 archived_by 를 null 로 만든다.
-- 백필은 과거 사실 보정이라 conversations 를 건드리지 않고 이벤트도 새로 남기지 않는다. 다시 실행해도 결과가 같다.
-- 되돌리기: drop trigger forms_archive_sync on public.forms; drop function public.forms_archive_sync(); (백필한 값은 되돌리지 않는다)

-- 1) 보관인데 시각이 없는 행: 마지막 form.status_changed(status=archived) 이벤트 시각, 없으면 updated_at 열(있을 때), 그래도 없으면 now()
update public.forms f
set archived_at = coalesce(
  (select max(e.created_at) from public.events e
    where e.aggregate_id = f.id and e.type = 'form.status_changed' and e.payload->>'status' = 'archived'),
  nullif(to_jsonb(f)->>'updated_at', '')::timestamptz,
  now())
where f.status = 'archived' and f.archived_at is null;

-- 2) 보관이 아닌데 보관 열이 남은 행
update public.forms
set archived_at = null, archived_by = null
where status <> 'archived' and (archived_at is not null or archived_by is not null);

-- 3) 앞으로는 DB 가 맞춘다
create or replace function public.forms_archive_sync() returns trigger
language plpgsql as $$
begin
  if new.status = 'archived' then
    new.archived_at := coalesce(new.archived_at, now());
  else
    new.archived_at := null;
    new.archived_by := null;
  end if;
  return new;
end $$;

drop trigger if exists forms_archive_sync on public.forms;
create trigger forms_archive_sync before insert or update on public.forms
  for each row execute function public.forms_archive_sync();
