-- 내 알림 > 받을 이벤트를 방법(구독)별이 아니라 멤버 단위로 둔다. 받는 방법(이메일, 브라우저)은 subscriptions 가 그대로 갖는다.
-- 기존 값 보존: 멤버의 켠 구독들이 받던 이벤트의 합집합. 켠 구독이 없으면 모든 구독의 합집합이다(구독 자체가 없으면 행을 만들지 않고, 행이 없으면 두 종류 모두 받는다).
-- 멱등: 이미 행이 있는 멤버는 건드리지 않는다. 운영 적용은 사람이 한다(적용 명령은 티켓 2c8b81e1 의 ## 결과).
create table if not exists public.notify_member_prefs (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  types text[] not null default array['conversation.opened','message.from_contact'],
  updated_at timestamptz not null default now(),
  primary key (workspace_id, account_id)
);
-- 서버(service role)만 읽고 쓴다. 정책이 없으면 authenticated 는 막힌다
alter table public.notify_member_prefs enable row level security;

insert into public.notify_member_prefs (workspace_id, account_id, types)
select s.workspace_id, s.account_id,
  coalesce(
    array(select distinct t from public.subscriptions x, unnest(x.notification_types) t
          where x.workspace_id = s.workspace_id and x.account_id = s.account_id and x.enabled
            and t in ('conversation.opened','message.from_contact') order by t),
    '{}'
  ) as types
from (select distinct workspace_id, account_id from public.subscriptions where account_id is not null) s
on conflict (workspace_id, account_id) do nothing;

-- 켠 구독이 하나도 없던 멤버: 꺼진 구독들의 합집합으로 선택을 남긴다
update public.notify_member_prefs p set types = array(
  select distinct t from public.subscriptions x, unnest(x.notification_types) t
  where x.workspace_id = p.workspace_id and x.account_id = p.account_id and t in ('conversation.opened','message.from_contact') order by t)
where cardinality(p.types) = 0
  and not exists (select 1 from public.subscriptions x where x.workspace_id = p.workspace_id and x.account_id = p.account_id and x.enabled)
  and exists (select 1 from public.subscriptions x where x.workspace_id = p.workspace_id and x.account_id = p.account_id);
