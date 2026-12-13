-- 레거시 표(티켓 830616e2): /console/{ws}/settings/* 를 ?app= 이 문의가 아닐 때(lead, form, link, send, family) quiry.me 에 남긴다.
-- 줄은 count 로 두고(301 하지 않음), 쿼리를 보고 가르는 일은 src/lib/legacy-routes.ts 가 한다: app 이 없거나 inquiry 이면 이 줄을 건너뛰어 console-chat 으로 간다.
-- priority 19 는 console-chat(20) 앞이다. 주간 감시는 count 줄을 끄지 않고 센다. 운영 DB 에는 사람이 적용한다. 멱등.
insert into public.legacy_routes (id, pattern, target, mode, priority, note) values
  ('console-settings-app', '^/console/([^/]+)/settings(/.*)?$', null, 'count', 19, '문의 아닌 앱의 설정(app 쿼리가 있고 inquiry 가 아님): 옮기지 않음')
on conflict (id) do nothing;
