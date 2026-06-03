# Deploying Covalent (pre-launch waitlist)

You deploy the **whole app**, but it ships sealed: the `WAITLIST_ONLY` gate
(see [src/lib/flags.ts](src/lib/flags.ts)) makes every route except the public
landing page `/` redirect to the waitlist. At launch you flip one env var to
open the full app — no second deploy target, no data migration.

This guide covers **Vercel + a managed Postgres** (the recommended setup).

---

## 1. Provision a Postgres database

Any managed Postgres works ([Neon](https://neon.tech),
[Supabase](https://supabase.com), Vercel Postgres). Neon's free tier is the
quickest:

1. Create a project → it gives you a connection string.
2. Copy the **pooled** connection string (it has `-pooler` in the host). Keep
   `?sslmode=require`. This is your production `DATABASE_URL`.

## 2. Create the tables in that database

From your machine, point Prisma at the production URL once and push the schema:

```bash
# PowerShell
$env:DATABASE_URL="postgresql://...your prod url..."; npx prisma db push
```

This creates all tables (including `Waitlist`) in the Postgres database. You can
re-run it after schema changes.

> Prefer versioned migrations? Run `npx prisma migrate dev --name init` locally
> to generate a migration, commit it, and use `npx prisma migrate deploy` in
> prod instead of `db push`.

## 3. Deploy to Vercel

1. Push this repo to GitHub.
2. In Vercel: **New Project → import the repo.** Framework auto-detects Next.js.
   The build runs `prisma generate` automatically via the `postinstall` script.
3. Add the environment variables below (Project → Settings → Environment
   Variables), then **Deploy**.

### Required environment variables

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | your Postgres pooled URL | from step 1 |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` | required; also keys secret encryption |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` | your real deployed origin |
| `BETTER_AUTH_URL` | `https://yourdomain.com` | same origin |
| `WAITLIST_ONLY` | *(leave unset)* | defaults to ON in production |

`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are **not** needed for the waitlist —
add them only when you open the full app and want Google sign-in.

## 4. Verify it's locked down

After the deploy:

- `https://yourdomain.com/` → the waitlist landing page ✅
- `https://yourdomain.com/login`, `/dashboard`, `/workflows/...` → all redirect
  to `/` ✅
- Submit an email → it should land in the `Waitlist` table (check with
  `npx prisma studio` pointed at the prod URL).

---

## Launching the full app (later)

When you're ready to open Covalent to users:

1. Set `WAITLIST_ONLY=off` in Vercel's env vars.
2. Add the Google OAuth vars if you want social login.
3. Redeploy.

That's it — the gate lifts, login/signup/dashboard/workflows all become
reachable, and the emails you collected are already in the same database.

> `WAITLIST_ONLY` is read at build time for the proxy, so changing it requires a
> redeploy (not just a restart).

---

## Local development

Local now uses Postgres too (for dev/prod parity). One-time setup:

```bash
cp .env.example .env        # then fill in DATABASE_URL + BETTER_AUTH_SECRET
npm install
npm run db:push             # create tables
npm run dev
```

For the database, pick whichever you already have:

- **Postgres already installed** (your case): create a database and point
  `DATABASE_URL` at it:
  ```bash
  psql -U postgres -c "CREATE DATABASE covalent;"
  # DATABASE_URL="postgresql://postgres:<your-password>@localhost:5432/covalent?schema=public"
  ```
- **No local Postgres:** `docker compose up -d` spins one up on `localhost:5432`
  with the credentials already in `.env.example`.

To preview the locked-down experience locally, set `WAITLIST_ONLY=on` in `.env`
and restart the dev server.

### Viewing waitlist signups

```bash
npm run db:studio           # opens Prisma Studio → Waitlist table
```
