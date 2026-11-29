-- Saans: Telegram link + delivery rows only. No names, ages or health data are stored server-side.
-- Run once in the Supabase SQL editor (free tier). The app talks to these tables with the
-- service-role key from the server only; RLS is ON with no policies, so anon/auth keys see nothing.

create extension if not exists pgcrypto;

create table if not exists public.telegram_links (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Za-z0-9_-]{16,64}$'),
  destination text not null check (destination in ('dm', 'group')),
  lang        text not null check (lang in ('en', 'hi', 'te')),
  chat_id     bigint,
  chat_type   text,
  status      text not null default 'pending' check (status in ('pending', 'linked', 'revoked')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  linked_at   timestamptz,
  -- Optional area + routine so the bot can work without the website. No names or health data.
  area_label  text,
  lat         double precision,
  lon         double precision,
  city        text,
  city_id     text,
  routine     jsonb
);

create index if not exists telegram_links_chat_idx on public.telegram_links (chat_id) where status = 'linked';

create table if not exists public.deliveries (
  id                  uuid primary key default gen_random_uuid(),
  link_id             uuid not null references public.telegram_links (id) on delete cascade,
  kind                text not null check (kind in ('card', 'nudge')),
  telegram_message_id bigint,
  status              text not null check (status in ('sent', 'failed', 'acknowledged')),
  ack_kind            text check (ack_kind in ('gotit', 'wait', 'later')),
  created_at          timestamptz not null default now(),
  acknowledged_at     timestamptz
);
create index if not exists deliveries_link_idx on public.deliveries (link_id, created_at desc);

alter table public.telegram_links enable row level security;
alter table public.deliveries enable row level security;
-- Intentionally no policies: only the service role (server) can read or write.
revoke all on public.telegram_links, public.deliveries from anon, authenticated;

-- Optional housekeeping: unused links older than a day.
-- delete from public.telegram_links where status = 'pending' and expires_at < now() - interval '1 day';

-- Optional daily check-in rows for the Telegram bot (no names or health data).
-- The website stores check-ins in localStorage only. This table is unused unless enabled later.
create table if not exists public.checkins (
  id            uuid primary key default gen_random_uuid(),
  chat_id       bigint not null,
  date_ist      date not null,
  advice        text not null,
  answers       text,
  avoided_cigs  numeric,
  status        text not null default 'done' check (status in ('open', 'done')),
  created_at    timestamptz not null default now(),
  unique (chat_id, date_ist)
);
alter table public.checkins enable row level security;
revoke all on public.checkins from anon, authenticated;
