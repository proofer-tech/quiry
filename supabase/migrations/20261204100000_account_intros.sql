-- 계정별 첫 안내(quiry.me 폼 바로가기, 폼 콘솔 받은 문의) 본 기록. 로컬 저장소 대신 서버에 두어 기기를 바꿔도 한 번만 띄운다.
-- 종류는 text[] 에 담아서 안내가 늘어도 컬럼을 더하지 않는다. 운영 DB 에는 사람이 적용한다.
alter table public.accounts add column if not exists seen_intros text[] not null default '{}';
comment on column public.accounts.seen_intros is '이미 본 첫 안내 종류(form_shortcut, form_inbox). 앱 서버만 mark_intro_seen 으로 쓴다';

-- 같은 안내를 다시 기록해도 그대로 둔다(멱등). 갱신된 목록을 돌려준다
create or replace function public.mark_intro_seen(p_account uuid, p_kind text)
 returns text[] language sql security definer set search_path to 'public'
as $$
  update accounts set seen_intros = case when p_kind = any(seen_intros) then seen_intros else array_append(seen_intros, p_kind) end
  where id = p_account returning seen_intros;
$$;
revoke all on function public.mark_intro_seen(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_intro_seen(uuid, text) to service_role;
