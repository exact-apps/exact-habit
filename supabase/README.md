# Exact Habit shared backend setup

Exact Habit uses Supabase Auth and stores each user's app data in the shared `public.app_data` table. The app identifies its row with `app_key = 'exact-habit'`.

## Database

Run `shared-app-data.sql` in the Supabase project's SQL Editor. Row Level Security is enabled; authenticated users can only read and write rows whose `user_id` matches `auth.uid()`.

## Frontend configuration

The website uses the Supabase Project URL and publishable key (or legacy anon key). These are public client configuration values. Never put a service-role key or secret key in browser code.

## Sign-in and cloud sync

The app includes email/password sign-in and account creation. After a user signs in, it loads their `exact-habit` row from `public.app_data`. If no row exists yet, it backs up the current device data. Subsequent app changes are saved to the cloud.

Email confirmation may need to be completed before a newly created account can sign in, depending on the Supabase Auth settings.
