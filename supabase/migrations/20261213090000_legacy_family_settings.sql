-- 레거시 표(티켓 c25992b2): 전체 설정(내 정보, 워크스페이스, 연동, 웹훅, 약관과 개인정보, 사이트, 멤버, 권한 그룹, API 토큰, 내 알림)은
-- app 값과 상관없이 chat 으로 보내지 않고 quiry.me 에 남긴다. ?app=family 를 붙이는 일은 src/proxy.ts(profileRedirect)가 한다.
-- priority 17 은 console-settings-profile(18), console-settings-app(19), console-chat(20) 앞이다. 운영 DB 에는 사람이 적용한다. 멱등.
insert into public.legacy_routes (id, pattern, target, mode, priority, note) values
  ('console-settings-family', '^/console/([^/]+)/settings/(profile|workspace|integrations|webhooks|legal|sites|members|groups|tokens|me/notifications)(/.*)?$', null, 'count', 17, '전체 설정: 앱과 상관없이 quiry.me 에 남김(패밀리 레일)')
on conflict (id) do update set pattern = excluded.pattern, target = excluded.target, mode = excluded.mode, priority = excluded.priority, note = excluded.note;
