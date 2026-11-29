# Exact Habit backend setup

Exact Habit uses Supabase Auth plus a per-user JSONB row in `public.exact_habit_data`.

## Database

Run `schema.sql` in the Supabase project's SQL Editor. Row Level Security is enabled; authenticated users can only read and write the row whose `user_id` matches `auth.uid()`.

## Required project details

The website needs the Supabase project URL and the publishable (or legacy anon) key. These are public client configuration values; never put a service-role key in the website.

## Frontend integration status

The current `index.html` remains the original localStorage-only app. It must be wired to Supabase Auth and this table after a Supabase project is connected and its URL/key are available. Do not claim cloud sync is active until sign-in, read, and write flows have been tested.
