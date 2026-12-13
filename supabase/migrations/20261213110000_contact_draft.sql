-- 고객 임시(draft) 상태(티켓 cd7c7ffe, 요청 d9ba277a). 이름, 이메일, 휴대폰, 회원 ID(external_id)가 모두 비어 있으면 draft=true.
-- 빈 문자열과 공백만 있는 값도 비어 있는 것으로 본다. 이메일과 휴대폰은 contact_identities 에 있어 생성 열로 못 만들고 트리거로 갱신한다.
-- 적용 순서: 이 마이그레이션을 먼저 적용하고 그 뒤에 목록과 MCP 코드를 배포한다.
alter table public.contacts add column if not exists draft boolean not null default true;
comment on column public.contacts.draft is '임시 고객: 이름, 이메일, 휴대폰, 회원 ID 가 모두 비어 있음. 트리거가 갱신한다';

-- 저장된 값으로 계산한다(트리거와 검증이 같은 정의를 쓴다).
create or replace function public.contact_is_draft(p_id uuid, p_name text, p_external_id text) returns boolean
language sql stable set search_path = public as $$
  select btrim(coalesce(p_name, '')) = '' and btrim(coalesce(p_external_id, '')) = ''
    and not exists (select 1 from contact_identities i where i.contact_id = p_id and btrim(coalesce(i.value, '')) <> '')
$$;

-- 고객 쓰기: 이름이나 회원 ID 가 바뀌면 다시 계산한다.
create or replace function public.contacts_draft_trg() returns trigger
language plpgsql set search_path = public as $$
begin
  new.draft := contact_is_draft(new.id, new.name, new.external_id);
  return new;
end $$;
drop trigger if exists contacts_draft_ins on public.contacts;
create trigger contacts_draft_ins before insert on public.contacts for each row execute function public.contacts_draft_trg();
drop trigger if exists contacts_draft_upd on public.contacts;
create trigger contacts_draft_upd before update of name, external_id on public.contacts for each row execute function public.contacts_draft_trg();

-- 식별자 쓰기: 추가, 값 변경, 삭제, 병합으로 다른 고객에게 옮김. 영향받는 고객(이전과 이후)을 모두 맞춘다.
create or replace function public.contact_identities_draft_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  for v_id in select distinct x from unnest(array[
    case when tg_op <> 'INSERT' then old.contact_id end,
    case when tg_op <> 'DELETE' then new.contact_id end]) x where x is not null
  loop
    update contacts set draft = contact_is_draft(id, name, external_id)
    where id = v_id and draft is distinct from contact_is_draft(id, name, external_id);
  end loop;
  return null;
end $$;
drop trigger if exists contact_identities_draft on public.contact_identities;
create trigger contact_identities_draft after insert or delete or update of contact_id, value on public.contact_identities
  for each row execute function public.contact_identities_draft_trg();

-- 기존 고객 채우기.
update public.contacts set draft = public.contact_is_draft(id, name, external_id)
where draft is distinct from public.contact_is_draft(id, name, external_id);

create index if not exists contacts_ws_draft on public.contacts (workspace_id, draft);
