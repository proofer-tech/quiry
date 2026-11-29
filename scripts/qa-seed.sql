-- QA 로컬 DB 시드. 가짜 데이터라 로컬 DB 에만 쓴다(운영에 넣지 않는다).
insert into workspaces (slug, name) values ('proofer', '프루퍼') on conflict (slug) do nothing;
insert into widgets (workspace_id, key, name, page_slug, allowed_origins)
select id, 'main', '프루퍼', 'proofer', '{}' from workspaces where slug = 'proofer'
on conflict do nothing;
