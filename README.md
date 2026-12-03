# Sweety — Blood Glucose Tracker

A blood glucose tracking assessment built in small, reviewable stages. This checkpoint implements **Feature 1: project initialization**. Accounts, persistent readings, and reports are pending; the landing page displays a live API connection check.

## Stack and structure

Node.js, Express, TypeScript, Zod, React, Vite, Tailwind CSS, Jest/Supertest, and Vitest/React Testing Library. npm workspaces share one root lockfile.

```text
server/src/
  config/         Environment validation
  middleware/     Centralized error handling
  app.ts          Express application factory
  index.ts        Startup and graceful shutdown
server/tests/     HTTP and configuration tests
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

| Variable            | Location | Default / example       | Purpose                                            |
| ------------------- | -------- | ----------------------- | -------------------------------------------------- |
| `NODE_ENV`          | server   | `development`           | development, test, or production                   |
| `PORT`              | server   | `3000`                  | HTTP port, 1–65535                                 |
| `CLIENT_ORIGIN`     | server   | `http://localhost:5173` | Required browser origin; no path or trailing slash |
| `APP_TIMEZONE`      | server   | `Asia/Kolkata`          | Valid IANA application timezone                    |
| `VITE_API_BASE_URL` | client   | `/api`                  | API prefix, root-relative or HTTP(S) URL           |

Server configuration is validated before listening. Vite proxies `/api` to port 3000 locally. If changing the backend port, update the Vite proxy too. Client environment variables are public and must never contain secrets. Application timezone will govern calendar-date business rules in later features; it does not change the operating system timezone.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
```

`npm run format` applies formatting. The server production entry point is `npm start --workspace server` after building. Serve `client/dist` using a static host with `/api` routed to the backend, or configure an absolute API URL before building. `npm run preview --workspace client` previews the frontend build locally.

## API

`GET /api/health` returns `200` with `{"data":{"status":"ok","service":"sweety-api"}}`. This is a process health check, not a database readiness check. Errors use `{"error":{"code":"...","message":"..."}}`. Unknown routes return 404; malformed JSON returns 400; oversized JSON returns 413; unexpected failures return a generic 500 without internal details.

## Roadmap and Git workflow

1. Project initialization — implemented in this checkpoint.
2. PostgreSQL/Prisma schema and migrations.
3. Cookie-based authentication and authorization.
4. Validated, user-owned glucose reading CRUD.
5. Daily, month-to-date, and previous-calendar-month reports.
6. Dashboard and frontend integration.
7. Isolated PostgreSQL tests and repeatable demo seed data.
8. Complete submission documentation and verification.

Bonus work follows required features in the order defined in PRD.md. Database services, authentication dependencies, router, charting, Redis, and jobs are intentionally introduced in their respective stages.

The workspace initially had no Git repository. Manually initialize `main`, connect your GitHub repository, and record the PRD baseline before creating `chore/project-setup`. Stage only intended files; actual `.env` files, dependencies, and generated outputs are ignored. Use feature branches from current `main`, Conventional Commits, and manual pull requests. No commits, pushes, or merges are performed by the agent. Continue to the database feature after this checkpoint is reviewed and merged.

No demo credentials exist yet. No real patient data is included. Browser verification and deployment are separate from automated build and test checks.

### Dependency audit

The initial dependency audit reports 18 moderate findings in Jest's development-only dependency chain (`glob` and `minimatch`). `npm audit fix` did not resolve them. No production dependency findings were reported. Review upstream fixes before submission; do not process untrusted filesystem patterns through the test tooling. These findings remain a known limitation of this checkpoint.
