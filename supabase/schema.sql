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

-- Optional: index for filtering by subject/category
create index if not exists tricks_subject_idx on public.tricks (subject);
create index if not exists tricks_category_idx on public.tricks (subject, category);

-- RLS: allow service_role and anon to read all (API can use either key)
alter table public.tricks enable row level security;

create policy "Service role can read all tricks"
  on public.tricks for select to service_role using (true);

create policy "Anon can read all tricks"
  on public.tricks for select to anon using (true);

-- Allow anon to insert (for seed script; optional: drop after seeding)
create policy "Anon can insert tricks"
  on public.tricks for insert to anon with check (true);
