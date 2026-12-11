-- 설문 위쪽 표시(맨 위 이름과 아이콘)를 사이트 응대 표시에서 떼어 설문마다 고른다.
-- header_source: workspace 는 워크스페이스 이름과 로고, site 는 사이트 이름과 파비콘, form 은 header_name 과 header_icon.
-- header_icon 은 주소 문자열 칸이다(저장 방식은 다른 티켓이 정한다).
-- 운영 DB 에는 사람이 적용한다.

alter table public.forms
  add column if not exists header_source text not null default 'site',
  add column if not exists header_name text,
  add column if not exists header_icon text;

alter table public.forms drop constraint if exists forms_header_source_valid;
alter table public.forms add constraint forms_header_source_valid check (header_source in ('workspace', 'site', 'form'));
alter table public.forms drop constraint if exists forms_header_name_valid;
alter table public.forms add constraint forms_header_name_valid check (header_name is null or char_length(header_name) <= 40);

-- 이미 있는 설문: 그 사이트의 실제 응대 표시가 workspace 면 workspace, 아니면 site 로 옮긴다.
-- 실제 응대 표시는 lib/site-view.ts effectiveSite 와 같다: responder 섹션이 overrides 에 있으면 사이트 값, 없으면 워크스페이스 값.
-- 기본값 site 인 행만 건드려 다시 돌려도 사람이 고른 값을 덮지 않는다.
update public.forms f set header_source = 'workspace'
from public.widgets w, public.workspaces ws
where f.widget_id = w.id and ws.id = w.workspace_id and f.header_source = 'site'
  and case when 'responder' = any(coalesce(w.overrides, '{}')) then w.agent_source else ws.agent_source end = 'workspace';

notify pgrst, 'reload schema';
