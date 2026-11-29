# Exact Apps shared backend

A self-hostable Node.js + Express + PostgreSQL API for all your apps. No Supabase or vendor-specific backend service.

## What it provides

- Email/password registration and login (bcrypt password hashing).
- Signed JWT access tokens (7-day expiry).
- Per-user, per-app JSON data storage.
- Health endpoint and basic rate limiting.
- Helmet security headers, CORS allow-list, request size limits.
- Docker Compose deployment with a private PostgreSQL network and persistent database volume.

## API

- `GET /health` — service and database health.
- `POST /api/auth/register` — `{ "email": "...", "password": "at-least-10-characters" }`.
- `POST /api/auth/login` — same body; returns `{ user, token }`.
- `GET /api/auth/me` — authenticated account.
- `GET /api/apps/:appKey/data` — fetch the signed-in user's data for an app.
- `PUT /api/apps/:appKey/data` — save `{ "data": { ... } }`.
- `DELETE /api/apps/:appKey/data` — delete only that user's data for that app.

Send authenticated requests with `Authorization: Bearer <token>`. App keys are lowercase slugs such as `exact-habit`, `project-two`.

## Deploy on your own cloud VPS

1. Provision an Ubuntu 24.04 VPS from a cloud provider. Start with 2 vCPU / 2 GB RAM for a small test deployment; size up as real usage grows.
2. Install Docker Engine and the Docker Compose plugin using Docker's official Ubuntu instructions.
3. Clone this repository, then enter the `backend` directory.
4. Copy `.env.example` to `.env`. Set a long random `JWT_SECRET`, a strong unique `POSTGRES_PASSWORD`, and your real frontend origins in `ALLOWED_ORIGINS`.
5. Set `POSTGRES_PASSWORD` in `.env` too. Keep `.env` private; never commit it.
6. Run `docker compose up -d --build`.
7. Point your domain's DNS A record at the VPS public IPv4 address and set `DOMAIN` in `.env` to that hostname.
8. Run `docker compose up -d --build`. Caddy in the Compose stack obtains and renews HTTPS certificates automatically. Only ports 80 and 443 are published; PostgreSQL and the API are not exposed directly.
9. Configure automated encrypted off-server database backups and test restoring them before using real customer data.

The compose file is a starter deployment. For a public production service, use HTTPS, a firewall, SSH keys, OS/security updates, monitoring, backups, and a domain name. Do not open port 3000 directly to the internet without TLS.

## Local development

Requires Node.js 20+ and PostgreSQL 16+.

1. Create a database and run `psql "$DATABASE_URL" -f db/schema.sql`.
2. Copy `.env.example` to `.env`, update the database URL, and set a random JWT secret.
3. Run `npm install` then `npm run dev`.

## Shared use by multiple apps

All apps point to the same API URL and use a distinct `appKey`. The API stores one JSON document per user and app. A user account can therefore use multiple apps, while each app's data remains separately keyed. All data endpoints are authenticated and scoped to the token's user ID.

This repository does not automatically connect a frontend: each app must be updated to register/login and call the API. Existing browser localStorage data is not automatically uploaded.
