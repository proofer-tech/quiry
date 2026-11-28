-- 내 정보: 운영자 기본 그림 키와 배경색 키, 사진 올리기 버킷. 운영 DB 에는 사람이 승인한 뒤 적용한다.
alter table public.accounts add column if not exists avatar_animal text;
alter table public.accounts add column if not exists avatar_color text;

-- 사진 올리기는 새 공개 버킷 avatars 에 둔다(png, jpg, webp, 2MB). 파일 이름은 <account id>/<시각>.<확장자>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- 기존 계정 채우기. 이름이 없거나 이메일과 같으면 "색 동물" 이름을, 그림 키가 없으면 랜덤 그림을 준다.
-- 이미 있는 이름과 사진(avatar_url)은 덮어쓰지 않는다.
do $$
declare
  r record;
  cs text[] := array['yellow','blue','red','pink','purple','green','orange','sky','lime','mint'];
  cn text[] := array['노란','파란','빨간','분홍','보라','초록','주황','하늘','연두','민트'];
  an text[] := array['otter','fox','rabbit','penguin','panda','deer','duck','seal','sparrow','giraffe'];
  ak text[] := array['수달','여우','토끼','펭귄','판다','사슴','오리','물개','참새','기린'];
  c int; a int;
begin
  for r in select id, email, name, avatar_url, avatar_animal, avatar_color from public.accounts
    where avatar_animal is null or avatar_color is null or name is null or btrim(name) = '' or lower(name) = lower(email) loop
    c := 1 + floor(random() * 10)::int; a := 1 + floor(random() * 10)::int;
    update public.accounts set
      avatar_animal = coalesce(r.avatar_animal, an[a]),
      avatar_color = coalesce(r.avatar_color, cs[c]),
      name = case when r.name is null or btrim(r.name) = '' or lower(r.name) = lower(r.email) then cn[c] || ' ' || ak[a] else r.name end
    where id = r.id;
  end loop;
end $$;
