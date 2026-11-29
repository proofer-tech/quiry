-- 고객 기본 그림: 색 10종 x 동물 10종 랜덤 키. 운영 DB 에는 사람이 승인한 뒤 적용한다.
-- 키는 src/lib/avatar.ts 의 COLORS, ANIMALS 와 같다(scripts/test-avatar.ts 가 대조한다).
alter table public.contacts add column if not exists avatar_animal text;
alter table public.contacts add column if not exists avatar_color text;

-- 새 고객: 어떤 경로(cmd_* 함수, 가져오기)로 만들어도 비어 있는 값은 여기서 채운다.
-- 병합은 남는 고객을 UPDATE 하므로 이 트리거가 개입하지 않아 기존 그림이 유지된다.
create or replace function public.contacts_default_avatar() returns trigger
language plpgsql as $$
declare
  cs text[] := array['yellow','blue','red','pink','purple','green','orange','sky','lime','mint'];
  an text[] := array['otter','fox','rabbit','penguin','panda','deer','duck','seal','sparrow','giraffe'];
begin
  new.avatar_color := coalesce(new.avatar_color, cs[1 + floor(random() * 10)::int]);
  new.avatar_animal := coalesce(new.avatar_animal, an[1 + floor(random() * 10)::int]);
  return new;
end $$;

drop trigger if exists contacts_default_avatar on public.contacts;
create trigger contacts_default_avatar before insert on public.contacts
  for each row execute function public.contacts_default_avatar();

-- 기존 고객 채우기. 이미 있는 값은 바꾸지 않고 null 인 쪽만 채운다. 이름은 건드리지 않는다.
update public.contacts set
  avatar_color = coalesce(avatar_color, (array['yellow','blue','red','pink','purple','green','orange','sky','lime','mint'])[1 + floor(random() * 10)::int]),
  avatar_animal = coalesce(avatar_animal, (array['otter','fox','rabbit','penguin','panda','deer','duck','seal','sparrow','giraffe'])[1 + floor(random() * 10)::int])
where avatar_color is null or avatar_animal is null;
