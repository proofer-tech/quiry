-- 퍼널 집계(읽기 전용). 쓰기 쿼리 없음. 마이그레이션과 뷰도 만들지 않는다.
--   PGOPTIONS='-c default_transaction_read_only=on' psql "$POSTGRES_URL_NON_POOLING" -v from=2026-11-01 -v to=2026-12-01 -f scripts/funnel.sql
-- from 포함, to 미포함(KST 기준 날짜). 안 주면 전체 기간이다.
-- 제외: 이메일이 @proofer.tech 인 계정, slug 가 proofer 인 워크스페이스(와 거기서 생긴 위젯, 대화, 초대).
-- 단계: 계정 생성 > 약관 동의 > 워크스페이스 생성 > 첫 설치 > 첫 문의 > 첫 운영자 답장 > 멤버 초대 > Partner 전환
-- 유입 출처와 랜딩 CTA 클릭은 DB 에 없고 Vercel Web Analytics(cta_click, prompt_copy, signup_start, utm_source)에서 본다.
\if :{?from} \else \set from '1970-01-01' \endif
\if :{?to} \else \set to '2100-01-01' \endif

create temp view f_acc as
select a.id, a.email, a.created_at as account_at
from public.accounts a
where lower(a.email) not like '%@proofer.tech';

create temp view f_ws as
select w.id, w.owner_account_id as account_id, w.created_at
from public.workspaces w
where w.slug <> 'proofer' and w.owner_account_id in (select id from f_acc);

-- 계정별 단계 도달 시각(첫 번째 것). 워크스페이스는 계정이 소유한 것 기준이다. plan 은 가리지 않는다(Free 로 만들고 Partner 로 바뀐 것도 생성 단계에 센다).
create temp view f_stage as
select
  a.id as account_id, a.email, a.account_at,
  (select min(t.accepted_at) from public.terms_acceptances t where t.account_id = a.id) as terms_at,
  (select min(w.created_at) from f_ws w where w.account_id = a.id) as workspace_at,
  (select min(g.first_seen_at) from public.widgets g join f_ws w on w.id = g.workspace_id where w.account_id = a.id) as install_at,
  (select min(c.created_at) from public.conversations c join f_ws w on w.id = c.workspace_id where w.account_id = a.id) as conversation_at,
  (select min(m.created_at) from public.messages m join f_ws w on w.id = m.workspace_id where w.account_id = a.id and m.sender_type = 'operator') as reply_at,
  (select min(i.created_at) from public.invitations i join f_ws w on w.id = i.workspace_id where w.account_id = a.id) as invite_at,
  (select min(e.created_at) from public.events e join f_ws w on w.id = e.workspace_id where w.account_id = a.id and e.type = 'workspace.plan_changed' and e.payload->>'to' = 'partner') as partner_at
from f_acc a;

-- 1) 기간 안 단계별 도달 수(그 단계에 처음 도달한 시각이 기간 안인 계정 수)
select s.ord, s.stage, count(*) filter (where s.at >= :'from'::timestamptz and s.at < :'to'::timestamptz) as reached
from f_stage f
cross join lateral (values
  (1, 'account', f.account_at), (2, 'terms', f.terms_at), (3, 'workspace', f.workspace_at), (4, 'install', f.install_at),
  (5, 'conversation', f.conversation_at), (6, 'reply', f.reply_at), (7, 'invite', f.invite_at), (8, 'partner', f.partner_at)
) s(ord, stage, at)
group by s.ord, s.stage order by s.ord;

-- 2) 계정별 한 줄(기간 안에 가입한 계정): 단계별 도달 시각과 마지막으로 도달한 단계
select email, account_at, terms_at, workspace_at, install_at, conversation_at, reply_at, invite_at, partner_at,
  case
    when partner_at is not null then 'partner' when invite_at is not null then 'invite' when reply_at is not null then 'reply'
    when conversation_at is not null then 'conversation' when install_at is not null then 'install' when workspace_at is not null then 'workspace'
    when terms_at is not null then 'terms' else 'account'
  end as last_stage
from f_stage
where account_at >= :'from'::timestamptz and account_at < :'to'::timestamptz
order by account_at;
