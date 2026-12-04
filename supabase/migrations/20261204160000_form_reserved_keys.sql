-- 설문 질문의 예약 키(name, email, phone)로 옮긴다. reply_contact 열은 코드 배포 뒤 20261204160002 가 지운다.
-- 옮기는 대상: reply_contact 질문(이메일 종류 -> email, 전화 종류 -> phone), 이름 종류 질문(그 설문에 키 name 이 없을 때, 이름 종류 중 첫 질문 하나).
-- 그 설문에 목표 키가 이미 다른 질문에 있으면 옮기지 않는다(충돌 목록은 아래 dry-run 조회로 뽑는다). 멱등.
-- 응답(form_responses.answers)의 옛 키도 새 키로 바꾼다. 운영 DB 에는 사람이 적용한다(scripts/qa-local.sh 로 먼저 시험).
--
-- dry-run: 옮길 질문과 충돌 목록
--   select q.form_id, q.id, q.kind, q.key, t.target, exists (select 1 from form_questions x where x.form_id = q.form_id and x.key = t.target) as conflict
--   from form_questions q, lateral (select case when q.kind = 'name' then 'name' else q.kind end as target) t
--   where q.key <> t.target and ((q.reply_contact and q.kind in ('email','phone')) or q.kind = 'name');

do $$
declare r record;
begin
  for r in
    select distinct on (q.form_id, q.kind) q.form_id, q.id, q.key as old_key, q.kind as new_key
    from form_questions q
    where q.key <> q.kind
      and ((q.reply_contact and q.kind in ('email','phone')) or q.kind = 'name')
      and not exists (select 1 from form_questions x where x.form_id = q.form_id and x.key = q.kind)
    order by q.form_id, q.kind, (q.reply_contact) desc, q.position
  loop
    update form_questions set key = r.new_key where id = r.id;
    update form_responses set answers = (answers - r.old_key) || jsonb_build_object(r.new_key, answers -> r.old_key)
    where form_id = r.form_id and answers ? r.old_key;
  end loop;
end $$;
