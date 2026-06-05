# Covalent

A visual workflow builder for testing and chaining HTTP APIs. Drag request
nodes onto a canvas, wire one response into the next request, reference values
with `{{...}}` templates, store API keys as encrypted per-workflow secrets, and
run the whole graph with live, step-by-step results.

> **Status:** pre-launch. The public build ships behind a waitlist gate
> (`WAITLIST_ONLY`); the full editor lives behind it. See
> [Configuration](#configuration) to run the app unsealed locally.

## Features

- **Visual canvas** — build request flows as a node graph ([React Flow](https://reactflow.dev)).
- **Chained execution** — runs in topological order; later requests read earlier
  responses via `{{node.field}}` templates.
- **Encrypted secrets** — per-workflow API keys, AES-256-GCM at rest, never
  serialized into the saved graph.
- **OpenAPI import** — scaffold nodes from an OpenAPI/Swagger spec.
- **SSRF-guarded runner** — all outbound calls go server-side through a guard
  that blocks requests to private/loopback addresses.
- **Auth** — email + password and Google OAuth via [Better Auth](https://better-auth.com).

## Tech stack

| | |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 |
| Database  | PostgreSQL · Prisma |
| Auth      | Better Auth |
| State     | Zustand |
| Canvas    | @xyflow/react (React Flow) |
| Styling   | Tailwind CSS 4 |
| Validation| Zod |

## Quick start

**Prerequisites:** [Node.js](https://nodejs.org) 20+, [pnpm](https://pnpm.io),
and (optional) [Docker](https://www.docker.com) for a zero-config local Postgres.

```bash
git clone https://github.com/safdaraliniazi/covalent.git
cd covalent
pnpm install
pnpm setup     # creates .env, generates a secret, starts Postgres, pushes the schema
pnpm dev
```

Then open <http://localhost:3001>.

`pnpm setup` is idempotent — re-run it any time. It won't overwrite an existing
`.env` or a secret you've already set. If you don't use Docker, it skips the
database step and prints what to run once your own Postgres is reachable.

<details>
<summary>Manual setup (without <code>pnpm setup</code>)</summary>

```bash
cp .env.example .env                 # then set BETTER_AUTH_SECRET + DATABASE_URL
docker compose up -d                 # or point DATABASE_URL at your own Postgres
pnpm run db:push                     # create the tables
pnpm dev
```

Generate a secret with `openssl rand -base64 32`. The `.env.example` comments
walk through every variable.
</details>

## Configuration

All configuration is environment variables; see [.env.example](.env.example)
for the annotated list. The ones you'll actually touch locally:

| Variable | What it does |
|---|---|
| `DATABASE_URL` | Postgres connection string. |
| `BETTER_AUTH_SECRET` | Required. Also derives the secret-encryption key. |
| `WAITLIST_ONLY` | `on` seals everything but `/`; `off` opens the full app. Unset = on in prod, off in dev. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Only needed for Google sign-in. |
| `PORT` | Dev server port (defaults to 3001 in `.env.example`). |

By default `WAITLIST_ONLY` is **off in development**, so `pnpm dev` gives you the
full editor. Set `WAITLIST_ONLY=on` to preview the sealed landing page locally.

## Scripts

| Command | Description |
|---|---|
| `pnpm setup` | One-command local bootstrap (env, secret, DB, schema). |
| `pnpm dev` | Start the dev server (Turbopack). |
| `pnpm build` / `pnpm start` | Production build / serve. |
| `pnpm lint` | ESLint. |
| `pnpm run db:push` | Apply the Prisma schema to the database. |
| `pnpm run db:studio` | Open Prisma Studio. |

## Project structure

```
src/
  app/            Routes (App Router): landing, dashboard, workflows, auth, API
  components/     Canvas, nodes, landing, auth, and UI components
  lib/            Auth, crypto, DB, execution engine, OpenAPI parsing
  stores/         Zustand canvas store
prisma/           Prisma schema
scripts/          setup.mjs and other dev tooling
```

## Deployment

See [DEPLOY.md](DEPLOY.md) for a full walkthrough (Vercel + managed Postgres,
the waitlist gate, and flipping to the full app at launch).

## Contributing

Issues and pull requests are welcome. Before opening a PR, run `pnpm lint` and
make sure `pnpm build` succeeds.

## License

[MIT](LICENSE) © Safdar Ali Niazi
