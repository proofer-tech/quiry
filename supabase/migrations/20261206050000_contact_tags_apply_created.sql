-- cmd_contact_tags_apply: 이번 호출로 새로 만든 태그가 created: true 로 나오게, 태그 확보 결과를 모아 돌려준다
create or replace function public.cmd_contact_tags_apply(p_account uuid, p_ws uuid, p_contacts uuid[], p_add text[], p_remove uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c uuid; v_name text; v_t jsonb; v_ids uuid[] := '{}'; v_out jsonb := '[]'::jsonb; v_names jsonb := '{}'::jsonb; v_added jsonb; v_removed jsonb; v_changed int := 0; v_actor jsonb := jsonb_build_object('type','operator','id',p_account);
begin
  if not account_has_permission(p_account, p_ws, 'contact.edit') then raise exception 'forbidden:contact.edit'; end if;
  if coalesce(array_length(p_contacts, 1), 0) = 0 or coalesce(array_length(p_contacts, 1), 0) > 1000 then raise exception 'invalid_value:contacts'; end if;
  foreach v_c in array p_contacts loop perform contact_edit_check(p_account, p_ws, v_c); end loop;
  foreach v_name in array coalesce(p_add, '{}') loop
    v_t := contact_tag_ensure(p_account, p_ws, v_name);
    v_out := v_out || v_t;
    if not (v_ids @> array[(v_t->>'id')::uuid]) then v_ids := v_ids || (v_t->>'id')::uuid; end if;
  end loop;
  if exists (select 1 from unnest(coalesce(p_remove, '{}')) r where not exists (select 1 from contact_tags t where t.id = r and t.workspace_id = p_ws)) then raise exception 'not_found'; end if;
  foreach v_c in array (select array_agg(distinct x) from unnest(p_contacts) x) loop
    with a as (
      insert into contact_tag_links (contact_id, tag_id, workspace_id) select v_c, t, p_ws from unnest(v_ids) t
      on conflict do nothing returning tag_id),
    r as (
      delete from contact_tag_links where contact_id = v_c and tag_id = any (coalesce(p_remove, '{}')) and tag_id <> all (v_ids) returning tag_id)
    select
      coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)) from a join contact_tags t on t.id = a.tag_id), '[]'::jsonb),
      coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)) from r join contact_tags t on t.id = r.tag_id), '[]'::jsonb)
    into v_added, v_removed;
    if jsonb_array_length(v_added) + jsonb_array_length(v_removed) > 0 then
      v_changed := v_changed + 1;
      perform emit_event(p_ws, 'contact.tags_changed', 'contact', v_c, v_actor,
        jsonb_build_object('contact_id', v_c, 'added', v_added, 'removed', v_removed, 'visibility', 'internal'));
      perform emit_event(p_ws, 'contact.updated', 'contact', v_c, v_actor,
        jsonb_build_object('contact_id', v_c, 'fields', jsonb_build_array('tags'), 'visibility', 'internal') || contact_tag_field_snapshot(v_c));
    end if;
  end loop;
  return jsonb_build_object('changed', v_changed, 'tags', v_out);
end $$;
