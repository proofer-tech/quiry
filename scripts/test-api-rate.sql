create role anon; create role authenticated; create role service_role;
create table api_tokens (id uuid primary key default gen_random_uuid(), workspace_id uuid default gen_random_uuid(), name text default 't', revoked_at timestamptz);
\i supabase/migrations/20261222070000_api_calls.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare a uuid; b uuid; i int; r int; n int;
begin
  insert into api_tokens default values returning id into a;
  insert into api_tokens default values returning id into b;
  for i in 1..60 loop perform api_call_take(a, '/api/mcp'); end loop;
  perform pass((select count(*) from api_calls where token_id = a and status = 200) = 60, '60번째까지 통과(200 기록)');
  r := api_call_take(a, '/api/mcp');
  perform pass(r between 1 and 60, '61번째는 429, 남은 초 ' || r);
  perform pass((select count(*) from api_calls where token_id = a and status = 429) = 1, '막힌 호출도 기록(429)');
  perform pass(api_call_take(b, '/api/v1/consents') = 0, '다른 토큰은 영향 없음');
  -- 다음 분: 기록을 61초 전으로 당긴다
  update api_calls set at = at - interval '61 seconds';
  perform pass(api_call_take(a, '/api/mcp') = 0, '61초 뒤 다시 통과');
  -- 하루 상한: 소유자가 올린 값(열)을 따른다
  update api_tokens set rate_per_min = 100000, rate_per_day = 20 where id = b;
  delete from api_calls;
  for i in 1..20 loop perform api_call_take(b, '/x'); end loop;
  perform pass(api_call_take(b, '/x') > 60, '하루 상한 초과는 429');
  update api_tokens set rate_per_day = 30 where id = b;
  perform pass(api_call_take(b, '/x') = 0, '상한을 올리면 바로 통과');
  -- 급증: 직전 24시간 평균 1/h, 최근 1시간 150회
  delete from api_calls;
  update api_tokens set rate_per_min = 100000, rate_per_day = 100000;
  insert into api_calls (token_id, at, path, status) select a, now() - interval '5 hours', '/p', 200 from generate_series(1,24);
  insert into api_calls (token_id, at, path, status) select a, now() - interval '10 minutes', '/p', 200 from generate_series(1,150);
  insert into api_calls (token_id, at, path, status) select b, now() - interval '10 minutes', '/p', 200 from generate_series(1,50);
  perform pass((select count(*) from api_call_surges()) = 1 and (select token_id from api_call_surges()) = a, '급증 쿼리는 a 만 잡는다');
end $$;
