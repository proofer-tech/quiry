-- 설문 응답 가져오기의 권한은 form.manage 다(20261204120000 은 else 가지라 workspace.settings 로 판정했다).
-- 사이트 범위(form.manage 가 그 설문의 사이트에 있는지)는 콘솔 라우트가 canSite 로 한 번 더 확인한다.
create or replace function public.import_perm(p_kind text) returns text language sql immutable as $$
  select case when p_kind = 'contacts' then 'contact.edit' when p_kind = 'form_responses' then 'form.manage' else 'workspace.settings' end $$;
