-- 레거시 표(티켓 eccbd3b9): 내 정보(/console/{ws}/settings/profile)는 app 값과 상관없이 chat 으로 보내지 않고 quiry.me 에 남긴다.
-- quiry.me 에서 ?app=family 가 없으면 같은 주소의 ?app=family 로 보내는 일은 src/proxy.ts(profileRedirect)가 한다.
-- priority 18 은 console-settings-app(19), console-chat(20) 앞이다. 운영 DB 에는 사람이 적용한다. 멱등.
insert into public.legacy_routes (id, pattern, target, mode, priority, note) values
  ('console-settings-profile', '^/console/([^/]+)/settings/profile/?$', null, 'count', 18, '내 정보: 앱과 상관없이 quiry.me 에 남김(패밀리 설정)')
on conflict (id) do nothing;
