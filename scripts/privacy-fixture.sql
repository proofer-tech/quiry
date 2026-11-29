-- scripts/test-privacy.ts 용 로컬 시험 스키마. 운영 스키마를 코드에서 거꾸로 짠 근사치이고, 운영에 적용하는 파일이 아니다.
-- 하위 행은 일부러 cascade 없이 두어 지우는 순서가 맞는지 본다(워크스페이스 아래는 cascade).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator noinherit login password 'x';
grant anon, authenticated, service_role to authenticator;
create table workspaces (id uuid primary key default gen_random_uuid(), slug text unique, name text, theme jsonb, settings jsonb default '{}', owner_account_id uuid);
create table accounts (id uuid primary key, email text, name text);
create table memberships (workspace_id uuid references workspaces on delete cascade, account_id uuid references accounts, status text, primary key (workspace_id, account_id));
create table permission_groups (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade);
create table membership_groups (workspace_id uuid references workspaces on delete cascade, account_id uuid references accounts, group_id uuid references permission_groups);
create table permissions (key text primary key, area text, description text);
create table invitations (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, email text, group_ids uuid[] default '{}', invited_by uuid references accounts, created_at timestamptz default now(), expires_at timestamptz, accepted_at timestamptz);
create table events (id bigint generated always as identity primary key, workspace_id uuid references workspaces on delete cascade, type text, aggregate_type text, aggregate_id uuid, payload jsonb);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, name text, external_id text, memo text, source text, created_at timestamptz default now(), last_seen_at timestamptz, merged_into uuid references contacts);
create table contact_identities (workspace_id uuid references workspaces on delete cascade, contact_id uuid references contacts, kind text, value text, notify boolean default true, verified_at timestamptz);
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, contact_id uuid references contacts);
create table verification_codes (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, device_id uuid references devices, kind text, value text, code_hash text, attempts int default 0, created_at timestamptz default now(), expires_at timestamptz default now() + interval '10 minutes', consumed_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, contact_id uuid references contacts, assignee_account_id uuid references accounts);
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, conversation_id uuid references conversations, sender_type text, sender_account_id uuid references accounts, kind text default 'message', body text, event_id bigint references events, created_at timestamptz default now());
create table channel_adapters (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, kind text);
create table notifications (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, conversation_id uuid references conversations, recipient_account_id uuid references accounts, created_at timestamptz default now());
create table deliveries (id uuid primary key default gen_random_uuid(), notification_id uuid references notifications, adapter_id uuid references channel_adapters);
create table subscriptions (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, account_id uuid references accounts, adapter_id uuid references channel_adapters, enabled boolean default true);
create table api_tokens (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, created_by uuid references accounts);
create table saved_searches (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade, account_id uuid);
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces on delete cascade);
alter table deliveries add constraint deliveries_notification_fk2 foreign key (notification_id) references notifications;
-- 아래는 운영 마이그레이션 원본을 그대로 적용한다(psql -f 로 이어서 실행)
