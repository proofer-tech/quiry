-- 남용 상한 1 시험(티켓 96bcc880). 로컬 DB 에 plans, credit_ledger, credit_deduct_points, abuse_limits_1 마이그레이션을 적용한 뒤 psql -v ON_ERROR_STOP=1 -f 로 돌린다. 마지막에 rollback 한다.
begin;
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
create or replace function pg_temp.led() returns int language sql as $$ select count(*)::int from public.credit_ledger where reason = 'consume' and meter = 'conversation' $$;

insert into workspaces (id, slug, name, plan) values ('00000000-0000-0000-0000-0000000000a1', 't96-free', 'f', 'free');
select credit_monthly('2027-01-01 00:00+09', true);
update credit_buckets set expires_at = '2099-01-01';
insert into widgets (id, workspace_id, name, key) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'w', 't96key');

-- 링크 클릭: 같은 IP 같은 링크 10분 안 두 번째는 쓰지 않는다
insert into links (id, workspace_id, hash, name, target_url, status) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'h96aaaa', 'l', 'https://e.com', 'active');
select cmd_link_click('00000000-0000-0000-0000-0000000000e1', 'clickaaaa01', '{"visitor":"v1","ip_key":"ipA","device":"desktop"}');
select cmd_link_click('00000000-0000-0000-0000-0000000000e1', 'clickaaaa02', '{"visitor":"v2","ip_key":"ipA","device":"mobile"}');
select pg_temp.eq((select count(*)::int from link_clicks where link_id = '00000000-0000-0000-0000-0000000000e1'), 1, '같은 IP 10분 안 두 번째 클릭은 안 센다');
select cmd_link_click('00000000-0000-0000-0000-0000000000e1', 'clickaaaa03', '{"visitor":"v3","ip_key":"ipB","device":"desktop"}');
select pg_temp.eq((select count(*)::int from link_clicks where link_id = '00000000-0000-0000-0000-0000000000e1'), 2, '다른 IP 는 센다');
update link_clicks set at = now() - interval '11 minutes' where id = 'clickaaaa01';
select cmd_link_click('00000000-0000-0000-0000-0000000000e1', 'clickaaaa04', '{"visitor":"v1","ip_key":"ipA","device":"desktop"}');
select pg_temp.eq((select count(*)::int from link_clicks where link_id = '00000000-0000-0000-0000-0000000000e1'), 3, '10분이 지나면 다시 센다');

-- 위젯 대화: 같은 고객 1시간 5건까지 차감, 6번째부터 보류
insert into contacts (id, workspace_id) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1');
create or replace function pg_temp.open_conv(p_contact uuid, p_ip text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into conversations (workspace_id, widget_id, contact_id, ip_key) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', p_contact, p_ip) returning id into v;
  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body) values ('00000000-0000-0000-0000-0000000000a1', v, 'contact', p_contact, 'q');
  return v;
end $$;
select pg_temp.open_conv('00000000-0000-0000-0000-0000000000c1', null) from generate_series(1, 5);
select pg_temp.eq(pg_temp.led(), 5, '같은 고객 5건째까지 차감(상한 직전)');
select pg_temp.eq((select count(*)::int from conversations where contact_id = '00000000-0000-0000-0000-0000000000c1' and spam_state is not null), 0, '5건까지 표시 없음');
select pg_temp.open_conv('00000000-0000-0000-0000-0000000000c1', null);
select pg_temp.eq(pg_temp.led(), 5, '6번째는 차감 보류(상한 직후)');
select pg_temp.eq((select spam_state || '/' || deduct_state from conversations where contact_id = '00000000-0000-0000-0000-0000000000c1' and spam_state is not null), 'suspected/held', '6번째 스팸 의심과 held');

-- 같은 IP 한 워크스페이스 1시간 20건: 고객이 모두 다르면 고객 상한이 아니라 IP 상한이다
create or replace function pg_temp.new_contact() returns uuid language sql as $$
  insert into contacts (workspace_id) values ('00000000-0000-0000-0000-0000000000a1') returning id $$;
select pg_temp.open_conv(pg_temp.new_contact(), 'ipX') from generate_series(1, 20);
select pg_temp.eq((select count(*)::int from conversations where ip_key = 'ipX' and spam_state is null), 20, 'IP 20건째까지 정상(상한 직전)');
select pg_temp.open_conv(pg_temp.new_contact(), 'ipX');
select pg_temp.eq((select count(*)::int from conversations where ip_key = 'ipX' and spam_state = 'suspected'), 1, 'IP 21건째 스팸 의심(상한 직후)');
select pg_temp.eq(pg_temp.led(), 25, 'IP 쪽도 20건까지만 차감(5+20)');

-- 운영자 처리: 스팸은 차감 없이 none, 정상은 그때 뺀다
update conversations set spam_state = 'spam' where ip_key = 'ipX' and spam_state = 'suspected';
select pg_temp.eq((select deduct_state from conversations where ip_key = 'ipX' and spam_state = 'spam'), 'none', '스팸 처리는 차감 없음');
select pg_temp.eq(pg_temp.led(), 25, '스팸 처리 뒤 원장 그대로');
update conversations set spam_state = 'normal' where contact_id = '00000000-0000-0000-0000-0000000000c1' and spam_state = 'suspected';
select pg_temp.eq((select deduct_state from conversations where contact_id = '00000000-0000-0000-0000-0000000000c1' and spam_state = 'normal'), 'paid', '정상 처리하면 그때 뺀다');
select pg_temp.eq(pg_temp.led(), 26, '정상 처리 뒤 원장 +1건');

-- 7일 경과: 표시 없이 7일이 지난 보류는 차감하지 않는다
select pg_temp.open_conv('00000000-0000-0000-0000-0000000000c1', null);
select pg_temp.open_conv('00000000-0000-0000-0000-0000000000c1', null);
update conversations set spam_flagged_at = now() - interval '6 days 23 hours' where deduct_state = 'held';
select pg_temp.eq(credit_release_held(), 0, '6일 23시간은 그대로');
update conversations set spam_flagged_at = now() - interval '7 days 1 hour' where deduct_state = 'held';
select pg_temp.eq(credit_release_held(), 2, '7일이 지나면 none');
select pg_temp.eq(pg_temp.led(), 26, '7일 경과분은 차감 없음');
select pg_temp.eq((select count(*)::int from conversations where deduct_state = 'held'), 0, '보류가 남지 않음');
rollback;
