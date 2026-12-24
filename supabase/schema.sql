-- Run this in Supabase SQL Editor (Dashboard → SQL Editor) for project sat-tricks-db
-- Creates the tricks table and enables read access for the service role (used by the API)

create table if not exists public.tricks (
  id uuid primary key default gen_random_uuid(),
  trick_name text not null,
  title text,
  source_link text,
  "timestamp" text,
  timestamp_link text,
  subject text not null,
  category text not null,
  subcategory text,
  is_spoiler boolean not null default false,
  is_premium boolean not null default true,
  created_at timestamptz not null default now()
);

-- Notes and a related video for a removed or private original. Setting this
-- field to null restores the original link without losing the attribution.
alter table public.tricks add column if not exists alternate_lesson jsonb;

-- Optional: index for filtering by subject/category
create index if not exists tricks_subject_idx on public.tricks (subject);
create index if not exists tricks_category_idx on public.tricks (subject, category);

-- The API verifies Clerk entitlements before returning videos. The browser
-- never needs direct access to this table, even when the user is signed in.
alter table public.tricks enable row level security;

drop policy if exists "Anon can read all tricks" on public.tricks;
drop policy if exists "Anon can insert tricks" on public.tricks;
revoke all on public.tricks from anon, authenticated;
grant select, insert, update, delete on public.tricks to service_role;

drop policy if exists "Service role can read all tricks" on public.tricks;
create policy "Service role can read all tricks"
  on public.tricks for select to service_role using (true);
