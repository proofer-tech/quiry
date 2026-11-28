-- 웹훅 설정 구조 확장. 운영 DB 에는 사람이 적용한다.
-- 1) deliveries 에 응답 코드, 걸린 시간, 시험 표시 열을 더한다
alter table public.deliveries add column if not exists response_status integer;
alter table public.deliveries add column if not exists duration_ms integer;
alter table public.deliveries add column if not exists test boolean not null default false;

-- 2) 웹훅 config 에 preset, events, 보내기 설정을 채운다. 이미 값이 있으면 건드리지 않는다.
--    body 는 일부러 넣지 않는다: body 가 없는 custom 은 코드가 예전 고정 JSON 으로 보낸다.
--    events 는 그 웹훅을 쓰던 구독들의 notification_types 합집합이고, 구독이 없으면 두 종류 모두.
update public.channel_adapters a set config = a.config
  || jsonb_build_object(
    'preset', coalesce(a.config->>'preset', case when a.config->>'url' like 'https://hooks.slack.com/%' then 'slack' else 'custom' end),
    'include_contact', coalesce((a.config->'include_contact')::boolean, false),
    'method', coalesce(a.config->>'method', 'POST'),
    'query', coalesce(a.config->'query', '[]'::jsonb),
    'headers', coalesce(a.config->'headers', '[]'::jsonb),
    'events', coalesce(a.config->'events', (
      select coalesce(jsonb_agg(distinct t), '["conversation.opened","message.from_contact"]'::jsonb)
      from public.subscriptions s, unnest(s.notification_types) t
      where s.adapter_id = a.id and t in ('conversation.opened','message.from_contact')
    ))
  )
where a.kind = 'webhook';
