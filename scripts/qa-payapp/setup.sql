create role authenticated; create role anon; create role service_role;
create table plans (code text primary key, monthly_credits bigint, rank int);
insert into plans values ('free', 100000, 0), ('business', 1000000, 10);
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz, plan text not null default 'free', plan_override jsonb);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select p.monthly_credits from workspaces w join plans p on p.code = w.plan where w.id = ws $$;
create table unlock_calls (ws uuid); create table evs (ws uuid, type text, payload jsonb, at timestamptz default clock_timestamp());
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls values (p_ws); return 0; end $$;
create function emit_event(ws uuid, t text, a text, b uuid, c jsonb, d jsonb) returns void language sql as $$ insert into evs values (ws, t, d) $$;
create table app_packs (code text primary key, app text not null, price_won int not null, monthly_credits bigint not null);
insert into app_packs values ('form', 'form', 14900, 400000), ('link', 'link', 9900, 250000);
create table workspace_app_packs (workspace_id uuid not null references workspaces(id) on delete cascade, pack text not null references app_packs(code), enabled_at timestamptz not null default now(), primary key (workspace_id, pack));
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
\i supabase/migrations/20261223020000_app_pack_credits.sql
