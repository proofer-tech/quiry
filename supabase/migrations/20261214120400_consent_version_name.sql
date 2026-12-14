-- 동의 문구 버전 이름을 시행일 기준 YYYYMMDD-N 으로 통일한다(D22). 앱의 versionName 과 같은 형식이다.
-- 1) consent_texts_guard 가 새 형식으로 저장한다. 2) 이미 저장된 행(배포한 행 포함)의 version 만 고친다.
-- 배포한 행은 수정 금지 트리거를 끄지 않고 풀지도 않는다: 이 마이그레이션이 켠 표지(quiry.version_fix)가 있고 version 외 모든 열이 그대로일 때만 version 변경을 통과시킨다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214080000_consent_publish_note.sql.

create or replace function public.consent_texts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null and pg_trigger_depth() < 2 then
      raise exception '배포한 동의 문구는 지울 수 없어요' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.published_at is not null then
    if coalesce(current_setting('quiry.version_fix', true), '') = '1'
       and (new.id, new.workspace_id, new.item_id, new.effective_on, new.seq, new.body, new.body_sha256, new.deploy_note, new.published_at, new.published_by, new.created_at)
           is not distinct from
           (old.id, old.workspace_id, old.item_id, old.effective_on, old.seq, old.body, old.body_sha256, old.deploy_note, old.published_at, old.published_by, old.created_at) then
      new.version := to_char(new.effective_on, 'YYYYMMDD') || '-' || new.seq::text;
      return new;
    end if;
    raise exception '배포한 동의 문구는 고칠 수 없어요' using errcode = 'P0001';
  end if;
  if new.published_at is not null and coalesce(btrim(new.deploy_note), '') = '' then
    raise exception '배포 메모가 비었어요' using errcode = 'P0001';
  end if;
  new.version := to_char(new.effective_on, 'YYYYMMDD') || '-' || new.seq::text;
  new.body_sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
  return new;
end $$;

do $$ begin
  perform set_config('quiry.consent_cmd', '1', true);
  perform set_config('quiry.version_fix', '1', true);
  update public.consent_texts set version = to_char(effective_on, 'YYYYMMDD') || '-' || seq::text
    where version is distinct from to_char(effective_on, 'YYYYMMDD') || '-' || seq::text;
  perform set_config('quiry.version_fix', '', true);
  perform set_config('quiry.consent_cmd', '', true);
end $$;
