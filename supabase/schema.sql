-- Aegis Academy study decks. Run this in the Supabase SQL editor.
-- The app talks to profiles, decks, cards, and quiz_attempts.
-- reviews, usage_events, subscriptions, and stripe_events are the
-- billing and audit tables. Row level security is on for every public
-- table, with no policies for anon: that is default-deny.
-- service_role bypasses RLS and is the only writer for plan,
-- subscriptions, usage_events, and stripe_events.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  streak integer not null default 0,
  last_study_date date,
  ui_language text not null default 'en' check (ui_language in ('en', 'es')),
  reviews_total integer not null default 0,
  again_count integer not null default 0,
  hard_count integer not null default 0,
  good_count integer not null default 0,
  easy_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'monthly', 'semester', 'annual')),
  status text not null default 'inactive' check (status in ('inactive', 'active', 'paused', 'canceled')),
  price_cents integer,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.decks (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  language text not null check (language in ('en', 'es')),
  source text not null check (source in ('starter', 'notes', 'pdf', 'txt', 'youtube')),
  source_label text not null default '',
  cert text not null default '',
  is_starter boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.cards (
  id text primary key,
  deck_id text not null references public.decks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  front text not null,
  back text not null,
  explanation text not null default '',
  position integer not null default 0,
  ease numeric(4, 2) not null default 2.5,
  interval_days integer not null default 0,
  repetitions integer not null default 0,
  due_on date not null default current_date,
  lapses integer not null default 0
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  deck_id text not null references public.decks (id) on delete cascade,
  card_id text not null references public.cards (id) on delete cascade,
  grade text not null check (grade in ('again', 'hard', 'good', 'easy')),
  reviewed_at timestamptz not null default now()
);

create table if not exists public.quiz_attempts (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  deck_id text references public.decks (id) on delete set null,
  correct integer not null,
  total integer not null,
  duration_ms integer not null,
  created_at timestamptz not null default now()
);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  kind text not null,
  characters integer,
  created_at timestamptz not null default now()
);

create table if not exists public.stripe_events (
  id text primary key,
  event_type text not null,
  received_at timestamptz not null default now()
);

create index if not exists decks_user_idx on public.decks (user_id, created_at desc);
create index if not exists cards_due_idx on public.cards (user_id, due_on);
create index if not exists cards_deck_idx on public.cards (deck_id, position);
create index if not exists reviews_user_idx on public.reviews (user_id, reviewed_at desc);
create index if not exists quiz_user_idx on public.quiz_attempts (user_id, created_at desc);
create index if not exists usage_user_idx on public.usage_events (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.decks enable row level security;
alter table public.cards enable row level security;
alter table public.reviews enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.usage_events enable row level security;
alter table public.stripe_events enable row level security;

alter table public.profiles force row level security;
alter table public.subscriptions force row level security;
alter table public.decks force row level security;
alter table public.cards force row level security;
alter table public.reviews force row level security;
alter table public.quiz_attempts force row level security;
alter table public.usage_events force row level security;
alter table public.stripe_events force row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.subscriptions from anon, authenticated;
revoke all on table public.decks from anon, authenticated;
revoke all on table public.cards from anon, authenticated;
revoke all on table public.reviews from anon, authenticated;
revoke all on table public.quiz_attempts from anon, authenticated;
revoke all on table public.usage_events from anon, authenticated;
revoke all on table public.stripe_events from anon, authenticated;

grant select, insert on table public.profiles to authenticated;
grant update (
  display_name,
  streak,
  last_study_date,
  ui_language,
  reviews_total,
  again_count,
  hard_count,
  good_count,
  easy_count
) on table public.profiles to authenticated;

grant select on table public.subscriptions to authenticated;
grant select, insert, update, delete on table public.decks to authenticated;
grant select, insert, update, delete on table public.cards to authenticated;
grant select, insert on table public.reviews to authenticated;
grant select, insert, update, delete on table public.quiz_attempts to authenticated;
grant select on table public.usage_events to authenticated;

grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.subscriptions to service_role;
grant select, insert, update, delete on table public.decks to service_role;
grant select, insert, update, delete on table public.cards to service_role;
grant select, insert, update, delete on table public.reviews to service_role;
grant select, insert, update, delete on table public.quiz_attempts to service_role;
grant select, insert, update, delete on table public.usage_events to service_role;
grant select, insert, update, delete on table public.stripe_events to service_role;

drop policy if exists "profiles own" on public.profiles;
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy profiles_insert on public.profiles
  for insert to authenticated with check (auth.uid() = id and plan = 'free');
create policy profiles_update on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "decks own" on public.decks;
drop policy if exists decks_select on public.decks;
drop policy if exists decks_insert on public.decks;
drop policy if exists decks_update on public.decks;
drop policy if exists decks_delete on public.decks;
create policy decks_select on public.decks
  for select to authenticated using (auth.uid() = user_id);
create policy decks_insert on public.decks
  for insert to authenticated with check (auth.uid() = user_id);
create policy decks_update on public.decks
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy decks_delete on public.decks
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "cards own" on public.cards;
drop policy if exists cards_select on public.cards;
drop policy if exists cards_insert on public.cards;
drop policy if exists cards_update on public.cards;
drop policy if exists cards_delete on public.cards;
create policy cards_select on public.cards
  for select to authenticated using (auth.uid() = user_id);
create policy cards_insert on public.cards
  for insert to authenticated with check (auth.uid() = user_id);
create policy cards_update on public.cards
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy cards_delete on public.cards
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists reviews_select on public.reviews;
drop policy if exists reviews_insert on public.reviews;
create policy reviews_select on public.reviews
  for select to authenticated using (auth.uid() = user_id);
create policy reviews_insert on public.reviews
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "quizzes own" on public.quiz_attempts;
drop policy if exists quiz_select on public.quiz_attempts;
drop policy if exists quiz_insert on public.quiz_attempts;
drop policy if exists quiz_update on public.quiz_attempts;
drop policy if exists quiz_delete on public.quiz_attempts;
create policy quiz_select on public.quiz_attempts
  for select to authenticated using (auth.uid() = user_id);
create policy quiz_insert on public.quiz_attempts
  for insert to authenticated with check (auth.uid() = user_id);
create policy quiz_update on public.quiz_attempts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy quiz_delete on public.quiz_attempts
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists usage_select on public.usage_events;
create policy usage_select on public.usage_events
  for select to authenticated using (auth.uid() = user_id);

-- stripe_events has no policy. Authenticated and anon cannot read or write it.

create or replace function public.protect_profile_plan()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if tg_op = 'INSERT' then
    if new.plan is null then
      new.plan := 'free';
    end if;
    if new.plan <> 'free' and jwt_role <> 'service_role' then
      raise exception 'profiles.plan is read-only' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.plan is distinct from old.plan and jwt_role <> 'service_role' then
    raise exception 'profiles.plan is read-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_plan_guard on public.profiles;
create trigger profiles_plan_guard
  before insert or update on public.profiles
  for each row execute function public.protect_profile_plan();

create or replace function public.enforce_free_deck_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_plan text;
  user_decks integer;
begin
  if new.is_starter then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)::bigint);
  select plan into current_plan from public.profiles where id = new.user_id;
  if current_plan is distinct from 'free' then
    return new;
  end if;
  select count(*) into user_decks
  from public.decks
  where user_id = new.user_id and is_starter = false;
  if user_decks >= 2 then
    raise exception 'free plan is limited to 2 decks' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists decks_free_limit on public.decks;
create trigger decks_free_limit
  before insert on public.decks
  for each row execute function public.enforce_free_deck_limit();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.free_decks_remaining()
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  select 2 - count(*)::integer
  from public.decks
  where user_id = auth.uid() and is_starter = false;
$$;
