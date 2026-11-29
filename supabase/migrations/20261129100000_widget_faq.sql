-- 위젯별 FAQ: 최대 5개, 순서 있음, 항목 {q, a}, 질문 60자, 답변 500자
create or replace function public.widget_faq_valid(f jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(f) = 'array'
    and jsonb_array_length(f) <= 5
    and not exists (
      select 1 from jsonb_array_elements(f) e
      where jsonb_typeof(e) <> 'object'
        or jsonb_typeof(e -> 'q') is distinct from 'string'
        or jsonb_typeof(e -> 'a') is distinct from 'string'
        or char_length(e ->> 'q') not between 1 and 60
        or char_length(e ->> 'a') not between 1 and 500
    );
$$;

alter table public.widgets add column if not exists faq jsonb not null default '[]'::jsonb;
alter table public.widgets drop constraint if exists widgets_faq_valid;
alter table public.widgets add constraint widgets_faq_valid check (public.widget_faq_valid(faq));
