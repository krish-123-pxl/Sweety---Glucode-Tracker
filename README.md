# Sweety — Blood Glucose Tracker

A blood glucose tracking assessment built in small, reviewable stages. The project includes the client and server scaffold and an initial PostgreSQL schema. Authentication, reading entry, and reports are upcoming features.

## Stack and structure

Node.js, Express, TypeScript, PostgreSQL, Prisma ORM, Zod, React, Vite, Tailwind CSS, Jest/Supertest, and Vitest/React Testing Library. npm workspaces share one root lockfile.

```text
server/src/
  config/         Environment validation
  db/             Prisma client factory
  middleware/     Centralized error handling
  app.ts          Express application factory
  index.ts        Startup and graceful shutdown
server/tests/     HTTP and configuration tests
server/prisma/    Database schema and SQL migrations
client/src/       React UI, API client, and UI tests
```

## Local setup

Requires Node.js 22.13+ (Node 24 LTS recommended) and npm 11. From the repository root:

```sh
npm ci
cp server/.env.example server/.env
cp client/.env.example client/.env
npm run dev:server
```

In a second terminal, run `npm run dev:client`, then open <http://localhost:5173>. In PowerShell, use `Copy-Item` instead of `cp` if preferred, and use `npm.cmd` if execution policy blocks `npm.ps1`.

### Environment

| Variable            | Location | Default / example         | Purpose                                            |
| ------------------- | -------- | ------------------------- | -------------------------------------------------- |
| `NODE_ENV`          | server   | `development`             | development, test, or production                   |
| `PORT`              | server   | `3000`                    | HTTP port, 1–65535                                 |
| `CLIENT_ORIGIN`     | server   | `http://localhost:5173`   | Required browser origin; no path or trailing slash |
| `APP_TIMEZONE`      | server   | `Asia/Kolkata`            | Valid IANA application timezone                    |
| `DATABASE_URL`      | server   | See `server/.env.example` | PostgreSQL connection URL for Prisma migrations    |
| `VITE_API_BASE_URL` | client   | `/api`                    | API prefix, root-relative or HTTP(S) URL           |

Server configuration is validated before listening. Vite proxies `/api` to port 3000 locally. If changing the backend port, update the Vite proxy too. Client environment variables are public and must never contain secrets. Application timezone will govern calendar-date business rules in later features; it does not change the operating system timezone.

## PostgreSQL setup

Use PostgreSQL 16 for local development. In `psql`, connected as a local database administrator, create the application role and database once.

```sql
CREATE ROLE sweety LOGIN;
\password sweety
CREATE DATABASE sweety OWNER sweety;
```

Set `DATABASE_URL` in `server/.env` using your local password. Percent-encode any reserved URL characters in the username or password. From the repository root, apply the committed migration and generate the client.

```sh
npm run db:deploy --workspace server
npm run db:status --workspace server
npm run db:generate --workspace server
```

For future schema changes, `npm run db:migrate --workspace server -- --name <migration-name>` creates and applies a migration against a development database. Prisma uses a shadow database during this command. Use a local development role with permission to create databases when authoring migrations. Builds and type checks generate the client automatically and can run without a database connection.

The initial migration creates users and glucose readings. Reading dates use PostgreSQL `DATE`. The unique index on `(user_id, reading_date, time_slot)` enforces one reading per slot and supports querying a user's date range. The four slots cap each user's readings at four per date. A SQL `CHECK` constraint enforces glucose values from 40 through 600 mg/dl, inclusive.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
npm run db:validate --workspace server
```

`npm run format` applies formatting. The server production entry point is `npm start --workspace server` after building. Serve `client/dist` using a static host with `/api` routed to the backend, or configure an absolute API URL before building. `npm run preview --workspace client` previews the frontend build locally.

## API

`GET /api/health` returns `200` with `{"data":{"status":"ok","service":"sweety-api"}}`. This is a process health check, not a database readiness check. Errors use `{"error":{"code":"...","message":"..."}}`. Unknown routes return 404; malformed JSON returns 400; oversized JSON returns 413; unexpected failures return a generic 500 without internal details.

## Roadmap and Git workflow

1. Project initialization — complete.
2. PostgreSQL/Prisma schema and migrations — complete.
3. Cookie-based authentication and authorization.
4. Validated, user-owned glucose reading CRUD.
5. Daily, month-to-date, and previous-calendar-month reports.
6. Dashboard and frontend integration.
7. Isolated PostgreSQL tests and repeatable demo seed data.
8. Complete submission documentation and verification.

Bonus work follows required features in the order defined in the project requirements.

Use feature branches from current `main`, Conventional Commits, and manual pull requests. Stage only intended files. Git ignores actual `.env` files, dependencies, and generated outputs. Authentication is the next feature after the database branch is reviewed and merged.

No demo credentials exist yet. No real patient data is included. Browser verification and deployment are separate from automated build and test checks.

### Dependency audit

The root npm override pins Prisma CLI's `effect` dependency to a patched 3.x release. Revisit the override when upgrading Prisma.

The initial dependency audit reports 18 moderate findings in Jest's development-only dependency chain (`glob` and `minimatch`). `npm audit fix` did not resolve them. No production dependency findings were reported. Review upstream fixes before submission; do not process untrusted filesystem patterns through the test tooling. These findings remain a known limitation of this checkpoint.
