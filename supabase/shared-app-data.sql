-- Exact Apps: shared multi-app data table
-- Run once in Supabase Dashboard > SQL Editor.
-- Each GitHub app uses a distinct app_key (for example: exact-habit, app-two).
-- Every row is private to its signed-in owner through row-level security.

create table if not exists public.app_data (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_key text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_data_user_app_key_unique unique (user_id, app_key)
);

create index if not exists app_data_app_key_idx on public.app_data (app_key);

create or replace function public.set_app_data_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists app_data_updated_at on public.app_data;
create trigger app_data_updated_at
before update on public.app_data
for each row execute function public.set_app_data_updated_at();

alter table public.app_data enable row level security;

drop policy if exists "Users can read their own app data" on public.app_data;
create policy "Users can read their own app data"
on public.app_data for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own app data" on public.app_data;
create policy "Users can insert their own app data"
on public.app_data for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own app data" on public.app_data;
create policy "Users can update their own app data"
on public.app_data for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own app data" on public.app_data;
create policy "Users can delete their own app data"
on public.app_data for delete to authenticated
using (auth.uid() = user_id);

grant select, insert, update, delete on public.app_data to authenticated;
