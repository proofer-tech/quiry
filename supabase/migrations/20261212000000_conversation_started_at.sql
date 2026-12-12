-- 설문으로 시작한 대화의 시작됨 표시. 멤버 답장이나 고객 추가 메시지가 생기면 그 시각을 적는다.
-- 진행 중 숫자는 form_id 가 있고 started_at 이 비어 있는 대화(시작 안 된 설문 응답)를 뺀다.
-- 운영 DB 에는 사람이 적용한다(scripts/qa-local.sh 로 먼저 시험). 재실행해도 안전하다.

alter table public.conversations add column if not exists started_at timestamptz;

create or replace function public.mark_conversation_started() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.kind = 'message' and new.sender_type in ('operator', 'contact') then
    update conversations c set started_at = new.created_at
    where c.id = new.conversation_id and c.form_id is not null and c.started_at is null
      and (new.sender_type = 'operator' or exists (select 1 from messages o where o.conversation_id = c.id and o.id <> new.id and o.kind = 'message' and o.sender_type = 'contact'));
  end if;
  return new;
end $$;

drop trigger if exists messages_mark_started on public.messages;
create trigger messages_mark_started after insert on public.messages for each row execute function public.mark_conversation_started();

-- 기존 대화 백필: 설문 대화 중 멤버 답장이 있거나 고객 메시지가 둘 이상이거나 진행 중이 아닌 것
update public.conversations c set started_at = coalesce((select min(m.created_at) from messages m where m.conversation_id = c.id and m.kind = 'message'
    and (m.sender_type = 'operator')), c.last_message_at)
where c.form_id is not null and c.started_at is null
  and (c.status <> 'open'
    or exists (select 1 from messages m where m.conversation_id = c.id and m.kind = 'message' and m.sender_type = 'operator')
    or (select count(*) from messages m where m.conversation_id = c.id and m.kind = 'message' and m.sender_type = 'contact') > 1);
