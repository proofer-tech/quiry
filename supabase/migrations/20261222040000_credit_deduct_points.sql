-- 차감 지점 2(설계/크레딧과-플랜.md 5절, 티켓 9a097a4d). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222010000_plans_table.sql, 20261222030000_credit_ledger.sql.
-- 같은 트랜잭션: 대화(방문자 첫 문의 90), 설문 응답(30), 동의 기록(1)은 INSERT 트리거가 consume_credit 을 부른다.
-- 모아서 나중에: 링크 클릭(이동 화면을 끈 링크만 1)은 link_clicks 에 쌓고 1분 잡이 워크스페이스별로 묶어 뺀다.
-- 위젯 방문자, API, MCP 는 단가 0 이라 부르지 않는다.
--
-- deduct_state: 원천 행이 차감을 어디까지 거쳤는지. 다음 티켓(차감 보류와 잠금)이 얹히는 자리다.
--   null     링크 클릭만. 아직 잡이 보지 않음
--   none     차감 대상 아님(이 마이그레이션 이전 행, 3초 화면 링크, Free 링크)
--   paid     차감함(원장에 한 줄 이상)
--   held     스팸 의심으로 차감을 보류한 대화(20261222060000). 운영자 처리나 7일 뒤에 none, paid, pending 이 된다
--   pending  잔액이 모자라거나 차감이 실패해 못 뺌. 장부는 그대로이고 행은 정상으로 받는다. 보류 처리는 다음 티켓
-- 기존 행은 기본값 'none' 의 빠른 열 추가(메타데이터만 바뀜)로 'none' 이 되고, 곧바로 기본값을 null 로 바꿔 새 행은 트리거가 채운다.

alter table public.conversations add column if not exists deduct_state text default 'none';
alter table public.conversations alter column deduct_state set default null;
alter table public.form_responses add column if not exists deduct_state text default 'none';
alter table public.form_responses alter column deduct_state set default null;
alter table public.consent_events add column if not exists deduct_state text default 'none';
alter table public.consent_events alter column deduct_state set default null;
alter table public.link_clicks add column if not exists deduct_state text default 'none';
alter table public.link_clicks alter column deduct_state set default null;

do $$ declare t text; begin
  foreach t in array array['conversations', 'form_responses', 'consent_events', 'link_clicks'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_deduct_state_check') then
      execute format('alter table public.%I add constraint %I check (deduct_state in (''none'', ''paid'', ''pending'', ''held''))', t, t || '_deduct_state_check');
    end if;
  end loop;
end $$;

create index if not exists link_clicks_undeducted on public.link_clicks (workspace_id) where deduct_state is null;

-- 트리거 공통. 차감이 예외로 실패해도 고객 행동(대화, 응답, 동의)은 받아야 하므로 pending 으로 남긴다.
create or replace function public.credit_deduct(p_ws uuid, p_meter text, p_ref_type text, p_ref_id text, p_qty int default 1)
returns text language plpgsql security definer set search_path = public as $$
begin
  if consume_credit(p_ws, p_meter, p_qty, p_ref_type, p_ref_id) = 0 then return 'paid'; end if;
  return 'pending';
exception when others then
  raise warning 'credit_deduct % % %: %', p_meter, p_ref_type, p_ref_id, sqlerrm;
  return 'pending';
end $$;
revoke all on function public.credit_deduct(uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function public.credit_deduct(uuid, text, text, text, int) to service_role;

-- 대화: 방문자(contact)가 보낸 메시지로 시작될 때 1회. 가져온 대화(source 가 quiry 가 아니거나 import_id)는 세지 않는다.
-- 설문 대화(form_id 있음)는 첫 메시지가 설문 응답(30)이라, mark_conversation_started 와 같이 방문자의 두 번째 메시지에서 시작으로 본다.
create or replace function public.credit_on_message() returns trigger language plpgsql security definer set search_path = public as $$
declare c record; v_n int;
begin
  if new.kind <> 'message' or new.sender_type <> 'contact' then return new; end if;
  select id, workspace_id, form_id, source, import_id into c from conversations where id = new.conversation_id;
  if not found or c.source <> 'quiry' or c.import_id is not null then return new; end if;
  select count(*) into v_n from messages where conversation_id = c.id and kind = 'message' and sender_type = 'contact' and id <> new.id;
  if v_n <> (case when c.form_id is null then 0 else 1 end) then return new; end if;
  update conversations set deduct_state = credit_deduct(c.workspace_id, 'conversation', 'conversation', c.id::text) where id = c.id and deduct_state is null;
  return new;
end $$;
drop trigger if exists messages_credit on public.messages;
create trigger messages_credit after insert on public.messages for each row execute function public.credit_on_message();

-- 설문 응답: 제출된 행(초안 아님)이 생기거나 초안이 제출로 바뀔 때 1회(30).
create or replace function public.credit_on_form_response() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.draft or new.deduct_state is not null then return new; end if;
  if tg_op = 'UPDATE' and not old.draft then return new; end if;
  if tg_op = 'INSERT' then
    new.deduct_state := credit_deduct(new.workspace_id, 'form_response', 'form_response', new.id::text);
  else
    update form_responses set deduct_state = credit_deduct(new.workspace_id, 'form_response', 'form_response', new.id::text) where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists form_responses_credit_ins on public.form_responses;
drop trigger if exists form_responses_credit_upd on public.form_responses;
-- INSERT 는 행을 바로 채우려 BEFORE 라 FK(form_responses.id)가 아직 없는 ref 로 부른다. ref 는 문자열이라 문제없다.
create trigger form_responses_credit_ins before insert on public.form_responses for each row execute function public.credit_on_form_response();
create trigger form_responses_credit_upd after update of draft on public.form_responses for each row when (old.draft and not new.draft) execute function public.credit_on_form_response();

-- 동의 기록: 동의(granted) 이벤트 한 건에 1. 철회(withdrawn)는 세지 않는다.
create or replace function public.credit_on_consent_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'granted' then
    new.deduct_state := credit_deduct(new.workspace_id, 'consent', 'consent_event', new.id::text);
  else
    new.deduct_state := 'none';
  end if;
  return new;
end $$;
drop trigger if exists consent_events_credit on public.consent_events;
create trigger consent_events_credit before insert on public.consent_events for each row execute function public.credit_on_consent_event();

-- 링크 클릭 1분 잡. deduct_state 가 null 인 클릭을 워크스페이스별로 본다.
--   이동 화면을 끈 링크(links.skip_screen 이고 그 워크스페이스가 skip_link_screen 을 쓸 수 있음)만 1, 그 밖은 0(none).
--   묶음 한 번이 원장 한 줄(들)이다. ref 는 ('link_click_batch', 묶음의 첫 클릭 id)이고 묶은 행은 같은 트랜잭션에서 상태를 바꾸므로 다시 세지 않는다.
--   모자라면 묶음 전체를 pending 으로 남긴다(장부 그대로). 보류와 재시도는 다음 티켓.
create or replace function public.credit_link_clicks(p_limit int default 20000)
returns table (ws uuid, n int, st text) language plpgsql security definer set search_path = public as $$
declare w uuid; v_ids text[]; v_state text;
begin
  for w in select distinct lc.workspace_id from link_clicks lc where lc.deduct_state is null loop
    update link_clicks lc set deduct_state = 'none'
      where lc.workspace_id = w and lc.deduct_state is null
        and not exists (select 1 from links l where l.id = lc.link_id and l.skip_screen and can_use(w, 'skip_link_screen'));
    select array_agg(x.id order by x.id) into v_ids from (
      select lc.id from link_clicks lc where lc.workspace_id = w and lc.deduct_state is null order by lc.id limit p_limit for update skip locked) x;
    if v_ids is null then continue; end if;
    v_state := credit_deduct(w, 'link_click', 'link_click_batch', v_ids[1], cardinality(v_ids));
    update link_clicks lc set deduct_state = v_state where lc.id = any (v_ids);
    ws := w; n := cardinality(v_ids); st := v_state;
    return next;
  end loop;
end $$;
revoke all on function public.credit_link_clicks(int) from public, anon, authenticated;
grant execute on function public.credit_link_clicks(int) to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'credit_link_clicks';
    perform cron.schedule('credit_link_clicks', '* * * * *', 'select public.credit_link_clicks()');
  end if;
end $$;
