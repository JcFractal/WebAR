-- PROPOSED MIGRATION (NOT YET APPLIED TO PRODUCTION)
-- Additive schema support for Wishroom animated_card greetings alongside existing video greetings.
-- Review and apply only after hosted Supabase (webar-greetings) is restored and approved by Juan.

alter table public.greetings
  add column if not exists greeting_type text not null default 'video'
    check (greeting_type in ('video', 'animated_card')),
  add column if not exists template_id text,
  add column if not exists scene_variant text not null default 'standard'
    check (scene_variant in ('standard', 'grand')),
  add column if not exists card_payload jsonb;

-- Allow video columns to be null ONLY when greeting_type = 'animated_card'
alter table public.greetings
  alter column video_path drop not null,
  alter column video_format drop not null,
  alter column video_mime drop not null,
  alter column video_bytes drop not null;

-- Enforce strict completeness for both greeting types
alter table public.greetings
  drop constraint if exists greetings_type_fields_check;

alter table public.greetings
  add constraint greetings_type_fields_check check (
    (
      greeting_type = 'video'
      and video_path is not null
      and video_format is not null
      and video_mime is not null
      and video_bytes is not null
    )
    or (
      greeting_type = 'animated_card'
      and template_id is not null
      and char_length(template_id) between 1 and 64
      and card_payload is not null
      and jsonb_typeof(card_payload) = 'object'
    )
  );

comment on column public.greetings.greeting_type is
  'video (existing video cutout greetings) or animated_card (Wishroom 3D animated greeting cards)';
comment on column public.greetings.card_payload is
  'JSON object { recipient, message, sender } for animated_card greetings';
