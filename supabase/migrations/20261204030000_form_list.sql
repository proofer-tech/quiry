-- quiry 폼 설문 목록: 보관 기록(언제, 누가)과 설문별 응답 수와 마지막 응답 시각. 운영 DB 에는 사람이 적용한다.
alter table public.forms add column if not exists archived_at timestamptz;
alter table public.forms add column if not exists archived_by uuid references public.accounts(id) on delete set null;

-- 사이트의 설문별 제출된 응답 수와 마지막 응답 시각(임시 저장은 세지 않는다)
create or replace function public.form_response_stats(p_widget uuid)
returns table (form_id uuid, n bigint, last_at timestamptz)
language sql stable as $$
  select r.form_id, count(*), max(r.submitted_at)
  from public.form_responses r
  where r.widget_id = p_widget and not r.draft
  group by r.form_id
$$;
revoke all on function public.form_response_stats(uuid) from public, anon, authenticated;
