-- scripts/test-read-all-misc.sh 의 시드와 청소. 로컬 QA DB 전용
\set WS '''e1000000-0000-4000-8000-000000000001'''
\set OWNER '''e3000000-0000-4000-8000-000000000003'''
\set SITE '''e7000000-0000-4000-8000-000000000007'''
select :'step' = 'seed' as seed \gset
\if :seed
insert into auth.users (id, email) values (:OWNER, 'read-all-owner@quiry.test');
insert into accounts (id, email, name) values (:OWNER, 'read-all-owner@quiry.test', 'o') on conflict (id) do nothing;
insert into workspaces (id, slug, name, plan, owner_account_id) values (:WS, 'read-all-misc', 'R', 'partner', :OWNER);
insert into widgets (id, workspace_id, key, name, page_slug, allowed_origins) values (:SITE, :WS, 'one', 'one', 'read-all-misc', '{}');
-- 오늘 만든 진행 중 문의 1,100건. 문의마다 메시지 12건(10분 만에 첫 답장, 마지막은 메모)
insert into contacts (id, workspace_id, name, draft) select md5('read-all-c-' || n)::uuid, :WS, 'c' || n, false from generate_series(1, 1100) n;
insert into conversations (id, workspace_id, widget_id, contact_id, status, created_at, last_message_at)
select md5('read-all-v-' || n)::uuid, :WS, :SITE, md5('read-all-c-' || n)::uuid, 'open', now(), now() from generate_series(1, 1100) n;
insert into messages (workspace_id, conversation_id, sender_type, kind, body, created_at)
select :WS, md5('read-all-v-' || n)::uuid,
  case when m <= 10 then 'contact' else 'operator' end,
  case when m = 12 then 'note' else 'message' end,
  case when m = 12 then 'memo-word' else 'hi ' || m end,
  now() - interval '1 hour' + case when m <= 10 then (m - 1) * interval '1 second' else (m - 1) * interval '0' + interval '10 minutes' + (m - 11) * interval '1 second' end
from generate_series(1, 1100) n, generate_series(1, 12) m;
-- 메시지가 1,100건인 문의 하나(고객 상세)
insert into contacts (id, workspace_id, name, draft) values (md5('read-all-long')::uuid, :WS, 'long', false);
insert into conversations (id, workspace_id, widget_id, contact_id, status, created_at, last_message_at)
values (md5('read-all-long-v')::uuid, :WS, :SITE, md5('read-all-long')::uuid, 'closed', now() - interval '3 days', now() - interval '3 days');
insert into messages (workspace_id, conversation_id, sender_type, kind, body, created_at)
select :WS, md5('read-all-long-v')::uuid, 'contact', 'message', 'x' || m, now() - interval '3 days' + m * interval '1 second' from generate_series(1, 1100) m;
-- 링크 1,100개, 링크마다 클릭 1번
insert into links (id, workspace_id, hash, name, target_url)
select md5('read-all-l-' || n)::uuid, :WS, 'ra' || lpad(n::text, 6, '0'), 'l' || n, 'https://example.com/' || n from generate_series(1, 1100) n;
insert into link_clicks (id, link_id, workspace_id, visitor) select 'readall' || lpad(n::text, 6, '0'), md5('read-all-l-' || n)::uuid, :WS, 'v' from generate_series(1, 1100) n;
\else
delete from link_clicks where workspace_id = :WS;
delete from links where workspace_id = :WS;
delete from messages where workspace_id = :WS;
delete from conversations where workspace_id = :WS;
delete from contacts where workspace_id = :WS;
delete from workspaces where id = :WS;
delete from accounts where id = :OWNER;
delete from auth.users where id = :OWNER;
\endif
