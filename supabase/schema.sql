-- Exact Habit: per-user cloud backup
-- Run this in the Supabase SQL Editor.
create table if not exists public.exact_habit_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{"habits":[],"opts":{"sound":true,"tone":"chime","sortDone":false},"colors":{}}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.exact_habit_data enable row level security;

drop policy if exists "Users can read their own Exact Habit data" on public.exact_habit_data;
create policy "Users can read their own Exact Habit data"
  on public.exact_habit_data for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own Exact Habit data" on public.exact_habit_data;
create policy "Users can create their own Exact Habit data"
  on public.exact_habit_data for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Exact Habit data" on public.exact_habit_data;
create policy "Users can update their own Exact Habit data"
  on public.exact_habit_data for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on public.exact_habit_data to authenticated;
