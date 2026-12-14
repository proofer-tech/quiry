-- 동의 기록 테이블 4개. 항목(consent_items), 문구 버전(consent_texts), 추가만 되는 이력(consent_events), 지금 상태(consents).
-- 접근은 앱 서버(service_role)가 하고, 콘솔 조회용으로 send.read 권한 정책만 둔다. 프로덕션 적용은 사용자 승인 뒤에 한다.
create table if not exists public.consent_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  template_key text,
  name text not null,
  created_at timestamptz not null default now(),
  constraint consent_items_ws_id_key unique (workspace_id, id),
  constraint consent_items_template_key check (template_key is null or template_key in ('privacy', 'marketing_email', 'marketing_sms', 'night_ad'))
);
-- 기본 템플릿은 워크스페이스마다 한 번만 만들어지고, 직접 만든 항목(template_key null)은 제한이 없다.
create unique index if not exists consent_items_template_idx on public.consent_items (workspace_id, template_key) where template_key is not null;

create table if not exists public.consent_texts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  item_id uuid not null,
  effective_on date not null,
  seq int not null default 1,
  version text not null default '',
  body text not null,
  body_sha256 text not null,
  deploy_note text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint consent_texts_ws_id_key unique (workspace_id, id),
  constraint consent_texts_item_fk foreign key (workspace_id, item_id) references public.consent_items (workspace_id, id) on delete cascade,
  constraint consent_texts_version_key unique (item_id, effective_on, seq),
  constraint consent_texts_seq check (seq >= 1)
);

create table if not exists public.consent_events (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid not null,
  item_id uuid not null,
  text_id uuid,
  kind text not null check (kind in ('granted', 'withdrawn')),
  source text not null default 'operator',
  meta jsonb not null default '{}',
  occurred_at timestamptz not null default now(),
  constraint consent_events_item_fk foreign key (workspace_id, item_id) references public.consent_items (workspace_id, id) on delete cascade,
  constraint consent_events_text_fk foreign key (workspace_id, text_id) references public.consent_texts (workspace_id, id) on delete cascade
);
create index if not exists consent_events_contact_idx on public.consent_events (workspace_id, contact_id, item_id, id desc);

create table if not exists public.consents (
  workspace_id uuid not null,
  contact_id uuid not null,
  item_id uuid not null,
  status text not null check (status in ('granted', 'withdrawn')),
  text_id uuid,
  event_id bigint references public.consent_events(id),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, contact_id, item_id),
  constraint consents_item_fk foreign key (workspace_id, item_id) references public.consent_items (workspace_id, id) on delete cascade
);
create index if not exists consents_item_idx on public.consents (workspace_id, item_id, status);

-- 원문 해시는 항상 본문에서 계산해 저장한다. 배포(published_at)한 행은 바꾸지도 지우지도 못한다.
create or replace function public.consent_texts_guard() returns trigger language plpgsql as $$
begin
  -- 워크스페이스와 항목 삭제의 연쇄 삭제(트리거 깊이 2 이상)만 통과시킨다.
  if tg_op = 'DELETE' then
    if old.published_at is not null and pg_trigger_depth() < 2 then
      raise exception '배포한 동의 문구는 지울 수 없어요' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.published_at is not null then
    raise exception '배포한 동의 문구는 고칠 수 없어요' using errcode = 'P0001';
  end if;
  new.version := to_char(new.effective_on, 'YYYY-MM-DD') || '-' || new.seq::text;
  new.body_sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
  return new;
end $$;
drop trigger if exists consent_texts_guard on public.consent_texts;
create trigger consent_texts_guard before insert or update or delete on public.consent_texts
  for each row execute function public.consent_texts_guard();

create or replace function public.consent_events_append_only() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() < 2 then
    raise exception '동의 이력은 추가만 할 수 있어요' using errcode = 'P0001';
  end if;
  return coalesce(old, new);
end $$;
drop trigger if exists consent_events_append_only on public.consent_events;
create trigger consent_events_append_only before update or delete on public.consent_events
  for each row execute function public.consent_events_append_only();

-- 기본 템플릿 4개: 개인정보 수집과 이용, 이메일 광고성 정보, 문자 광고성 정보, 야간 광고성 정보.
create or replace function public.consent_seed_items(ws uuid) returns void language sql as $$
  insert into public.consent_items (workspace_id, template_key, name) values
    (ws, 'privacy', '개인정보 수집과 이용'),
    (ws, 'marketing_email', '이메일 광고성 정보 수신'),
    (ws, 'marketing_sms', '문자 광고성 정보 수신'),
    (ws, 'night_ad', '야간 광고성 정보 수신')
  on conflict do nothing;
$$;
create or replace function public.consent_seed_on_workspace() returns trigger language plpgsql as $$
begin perform public.consent_seed_items(new.id); return new; end $$;
drop trigger if exists consent_seed on public.workspaces;
create trigger consent_seed after insert on public.workspaces
  for each row execute function public.consent_seed_on_workspace();
select public.consent_seed_items(id) from public.workspaces;
revoke all on function public.consent_seed_items(uuid) from public, anon, authenticated;

alter table public.consent_items enable row level security;
alter table public.consent_texts enable row level security;
alter table public.consent_events enable row level security;
alter table public.consents enable row level security;
do $$ declare t text; begin
  foreach t in array array['consent_items', 'consent_texts', 'consent_events', 'consents'] loop
    execute format('drop policy if exists ws_read on public.%I', t);
    execute format($p$create policy ws_read on public.%I for select to authenticated using (public.account_has_site_permission(auth.uid(), workspace_id, null, array['send.read', 'send.write']))$p$, t);
  end loop;
end $$;
