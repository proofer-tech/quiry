-- 기본 알림 채널 이름을 설정 화면(보내는 알림 표)의 이름으로 바꾼다. 운영 DB 에는 사람이 적용한다.
-- 이름이 옛 기본값과 정확히 같고 종류와 받는 사람도 그대로인 행만 바꾼다. 사람이 이름을 바꾼 채널은 건드리지 않는다.
update public.channel_adapters a set name = m.new_name
from (values
  ('email',    'contact',  '고객 메일',     '고객 이메일 알림'),
  ('sms',      'contact',  '고객 문자',     '고객 문자 알림'),
  ('email',    'operator', '운영자 메일',   '멤버 이메일 알림'),
  ('web_push', 'operator', '운영자 웹 푸시', '멤버 브라우저 알림')
) as m(kind, audience, old_name, new_name)
where a.kind = m.kind and a.audience = m.audience and a.name = m.old_name;

-- 새 워크스페이스의 기본 채널을 만드는 SQL 은 저장소에 없어서, 옛 이름으로 들어오는 기본 행을 새 이름으로 바꾸는 트리거를 둔다.
create or replace function public.channel_adapters_default_name() returns trigger language plpgsql as $$
begin
  new.name := case
    when new.kind = 'email'    and new.audience = 'contact'  and new.name = '고객 메일'     then '고객 이메일 알림'
    when new.kind = 'sms'      and new.audience = 'contact'  and new.name = '고객 문자'     then '고객 문자 알림'
    when new.kind = 'email'    and new.audience = 'operator' and new.name = '운영자 메일'   then '멤버 이메일 알림'
    when new.kind = 'web_push' and new.audience = 'operator' and new.name = '운영자 웹 푸시' then '멤버 브라우저 알림'
    else new.name end;
  return new;
end $$;
drop trigger if exists channel_adapters_default_name on public.channel_adapters;
create trigger channel_adapters_default_name before insert on public.channel_adapters
  for each row execute function public.channel_adapters_default_name();
