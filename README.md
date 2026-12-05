# Sweety — Blood Glucose Tracker

A blood glucose tracker with a React dashboard and an Express API. Register or sign in to record glucose readings, edit or delete entries, and review daily, month-to-date, and previous-month reports. Set the client's `VITE_APP_TIMEZONE` to match the server's `APP_TIMEZONE` when overriding the default of `Asia/Kolkata`.

## Stack and structure

Node.js, Express, TypeScript, PostgreSQL, Prisma ORM, Zod, bcrypt, JWT, React, Vite, Tailwind CSS, Jest/Supertest, and Vitest/React Testing Library. npm workspaces share one root lockfile.

```text
server/src/
  auth/           Authentication routes and session middleware
  config/         Environment validation
  db/             Prisma client factory
  middleware/     Centralized error handling
  readings/       User-owned glucose readings and validation
  reports/        Calendar-based glucose reports
  app.ts          Express application factory
  index.ts        Startup and graceful shutdown
server/tests/     HTTP and configuration tests
server/prisma/    Database schema and SQL migrations
client/src/       React UI, API client, and UI tests
```

## Local setup

### Run with Docker Compose

With Docker Desktop running in Linux container mode (or Docker Engine with Compose v2), run these commands from the repository root. The first command creates a private root `.env` with a URL-safe database password and a JWT signing key. Run it once per checkout. If that file already exists, add the two variables to it manually using separate 64-character random hex values.

```sh
node -e "const fs=require('node:fs'),key=()=>require('node:crypto').randomBytes(32).toString('hex');fs.writeFileSync('.env','POSTGRES_PASSWORD='+key()+'\nJWT_SECRET='+key()+'\n',{flag:'wx',mode:0o600})"
docker compose up --build -d --wait
docker compose ps
```

The root [environment example](.env.example) lists all Compose settings. The [server](server/.env.example) and [client](client/.env.example) examples cover running the workspaces directly.

Open <http://localhost:8080>. Nginx serves the dashboard and forwards `/api` to Express. PostgreSQL stores its data in a named volume. The API applies pending migrations on startup. This local HTTP setup uses development-mode session cookies.

To populate the charts with the demo account and readings, run `docker compose exec server npm run db:seed`. To check the API through the frontend proxy, open <http://localhost:8080/api/health>. For startup errors, run `docker compose logs server db`. Stop with `docker compose down`; the named volume retains readings for the next start.

To change the browser port or timezone, set `WEB_PORT` or `APP_TIMEZONE` in the root `.env` and rerun the build/start command. Keep the database password consistent with the initialized volume.

### Run directly with Node.js

Requires Node.js 22.13+ (Node 24 LTS recommended) and npm 11. Install dependencies from the repository root and copy the environment examples if the `.env` files are missing.

```sh
npm ci
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Follow the PostgreSQL setup below, then generate a signing secret and place it in `server/.env` as `JWT_SECRET`.

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Start the API from the repository root.

```sh
npm run dev:server
```

In a second terminal, run `npm run dev:client`, then open <http://localhost:5173>. In PowerShell, use `Copy-Item` instead of `cp` if preferred, and use `npm.cmd` if execution policy blocks `npm.ps1`.

### Environment

| Variable            | Location   | Default / example          | Purpose                                                   |
| ------------------- | ---------- | -------------------------- | --------------------------------------------------------- |
| `NODE_ENV`          | server     | `development`              | development, test, or production                          |
| `PORT`              | server     | `3000`                     | HTTP port, 1–65535                                        |
| `CLIENT_ORIGIN`     | server     | `http://localhost:5173`    | Required browser origin; no path or trailing slash        |
| `APP_TIMEZONE`      | server     | `Asia/Kolkata`             | Valid IANA application timezone                           |
| `DATABASE_URL`      | server     | See `server/.env.example`  | Required PostgreSQL URL for the API and migrations        |
| `JWT_SECRET`        | server     | Generate locally           | Required 32-byte signing key encoded as 64 hex characters |
| `VITE_API_BASE_URL` | client     | `/api`                     | API prefix, root-relative or HTTP(S) URL                  |
| `VITE_APP_TIMEZONE` | client     | `Asia/Kolkata`             | Timezone used to select today's date in the dashboard     |
| `TEST_DATABASE_URL` | test shell | Database ending in `_test` | Dedicated database for integration tests                  |

The server validates its configuration before listening. Vite reads the API port from the server environment at startup and defaults to 3000. Restart Vite after changing ports. Client environment variables are public.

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

Run the authentication, readings, reports, and seed integration suites against a dedicated database with a name ending in `_test`. Create it locally and apply migrations to that database first.

```sh
export TEST_DATABASE_URL='postgresql://sweety:your-local-password@localhost:5432/sweety_auth_test'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:deploy --workspace server
npm run test:integration --workspace server
```

In a separate PowerShell terminal, set `$env:TEST_DATABASE_URL` to the test URL and set `$env:DATABASE_URL = $env:TEST_DATABASE_URL` before running the migration and tests. The suite verifies the target database name and removes only the users it creates. `npm test` runs without a live database.

## API

`GET /api/health` returns `200` with `{"data":{"status":"ok","service":"sweety-api"}}`. This is a process health check, not a database readiness check. Errors use `{"error":{"code":"...","message":"..."}}`. Unknown routes return 404; malformed JSON returns 400; oversized JSON returns 413; unexpected failures return a generic 500 without internal details.

### Authentication

| Endpoint                  | Request                          | Success                                     |
| ------------------------- | -------------------------------- | ------------------------------------------- |
| `POST /api/auth/register` | JSON `name`, `email`, `password` | `201` with the profile and a session cookie |
| `POST /api/auth/login`    | JSON `email`, `password`         | `200` with the profile and a session cookie |
| `GET /api/auth/me`        | Session cookie                   | `200` with the signed-in profile            |
| `POST /api/auth/logout`   | Trusted browser origin           | `204` with a cookie expiration header       |

Profiles contain `id`, `name`, and `email` inside the `data` field. Registration normalizes email and hashes passwords using bcrypt. Passwords must have at least eight characters and fit within bcrypt's 72-byte UTF-8 limit. Registration and login share a limit of 20 attempts per IP per 15 minutes in each API process.

The API puts a one-hour JWT in a host-only `HttpOnly`, `SameSite=Lax` cookie with scope `/api`. It adds `Secure` in production, which requires HTTPS. Use same-site frontend and API URLs, preferably serving the API under `/api` on the frontend origin. Browser requests include credentials and CORS allows the configured `CLIENT_ORIGIN`. Every auth `POST` also checks that `Origin` exactly matches `CLIENT_ORIGIN` as CSRF protection. When calling these endpoints from a command-line client, provide that header and use its cookie handling for session requests.

Sign-out clears the browser cookie. The JWT is stateless, so a previously copied token remains valid until its one-hour expiry. The web app displays a sign-out control when a session exists. The registration and login pages are part of the frontend integration feature.

### Glucose readings

All routes require the session cookie. For writes, send the configured `CLIENT_ORIGIN` as the `Origin` header. Create and update requests take three fields.

```json
{ "readingDate": "2024-02-29", "timeSlot": "AFTER_LUNCH", "glucoseValue": 115 }
```

| Method and path            | Success                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `POST /api/readings`       | `201` with the created reading                                                               |
| `GET /api/readings`        | `200` with the signed-in user's readings, newest date first and slots in chronological order |
| `GET /api/readings/:id`    | `200` with one reading                                                                       |
| `PUT /api/readings/:id`    | `200` with the updated reading. Supply all three fields.                                     |
| `DELETE /api/readings/:id` | `204`                                                                                        |

Reading dates use `YYYY-MM-DD` and may extend through today in `APP_TIMEZONE` (default `Asia/Kolkata`). Glucose values are JSON integers from 40 through 600 mg/dl. The available slots are `MORNING_FASTING`, `AFTER_BREAKFAST`, `AFTER_LUNCH`, and `AFTER_DINNER`.

Successful reads and writes with a body use the `data` field. Invalid input returns `400`. A reading belonging to another user returns the same `404` as a missing reading. Slot conflicts return `409`. When the target date already has four other readings, the response gives the daily-limit message. Editing an existing reading excludes that reading from the count.

## Daily reading reminders

Compose starts a BullMQ worker with a dedicated, persistent Redis 7 queue. By default the worker checks readings at 21:00 in `APP_TIMEZONE` (Asia/Kolkata). Set `REMINDER_TIME` in the root `.env` using 24-hour HH:mm and rerun `docker compose up --build -d`. Inspect scheduling and run summaries with `docker compose logs worker`.

For a directly launched worker, set `REMINDER_REDIS_URL`, `DATABASE_URL`, and optionally `REMINDER_TIME` and `APP_TIMEZONE` in `server/.env`. Use Redis 7 with persistence and the `noeviction` policy. From the repository root, run `npm run db:deploy --workspace server`, `npm run build --workspace server`, then `npm run worker --workspace server`.

Each scheduled check records one internal reminder per eligible account and local date when fewer than four slots are filled. Only accounts with the patient role are eligible. The worker logs the date and aggregate count, retries failed jobs up to three times with increasing delays, and finishes active work on shutdown. The reminder table enforces uniqueness across retries and concurrent workers.

### Verify without Docker

Use a development database and a Redis 7 instance reachable through `REMINDER_REDIS_URL`. Check the Redis version on that instance with `redis-cli INFO server`. The older Windows Redis 3 service is too old for BullMQ.

1. Apply migrations and build the server using the commands above. Through the app, register two test accounts. Leave one with fewer than four readings and fill all four slots for the other account on the current application date.
2. Set `REMINDER_TIME` in `server/.env` to a few minutes ahead in `APP_TIMEZONE`. Run `npm run worker --workspace server` in a separate terminal and leave it open. The first log confirms the configured schedule. Wait for the second log, `Daily reminders for YYYY-MM-DD: N new log entries.`, to confirm execution.
3. In a SQL client connected to the worker's database, run the query below for each test account. Substitute its email and the date printed by the worker. Expect a count of one for the incomplete account and zero for the complete account.

```sql
SELECT count(*) AS reminders
FROM daily_reminders r
JOIN users u ON u.id = r.user_id
WHERE u.email = 'your-test@example.test'
  AND r.reading_date = DATE '2026-12-05';
```

4. To check duplicate protection, stop the worker with Ctrl+C, change the time to a few minutes ahead on the same local date, and restart it. Repeat the query after the job fires. The incomplete account still has one row. Restore the usual time and restart the worker to resume its daily schedule.

### Verify with Docker Compose

1. Start the stack with `docker compose up --build -d --wait`. Register a fresh test account before the run and leave it with zero readings. For a comparison, use a second test account with all four slots filled for the same local date.
2. Set `REMINDER_TIME` in the root `.env` to a few minutes ahead in `APP_TIMEZONE`. Run `docker compose up -d worker`, then `docker compose logs -f --since=5m worker`. Check that the printed schedule matches the time you set.
3. After the scheduled minute, look for `Daily reminders for YYYY-MM-DD: N new log entries.` Use the database query below to check a specific test account. Substitute its email and the date printed by the worker. Expect one row in the count for the incomplete account and zero for the complete account.

```sh
docker compose exec db psql -U sweety -d sweety -c "SELECT count(*) FROM daily_reminders r JOIN users u ON u.id = r.user_id WHERE u.email = 'your-test@example.test' AND r.reading_date = DATE '2026-12-05';"
```

4. For a duplicate check, schedule a second run on the same local date and repeat the query. The incomplete account's count stays at one. Restore your usual reminder time and run `docker compose up -d worker` again. Reminder delivery in this phase consists of the internal log entry; there is no patient-facing notification channel.

## Reports API

### Doctor dashboard

Public registration creates patient accounts. Doctors can select an assigned patient and view daily, month-to-date, and previous-month reports. Assignment is checked before every report cache lookup. Reading entry, editing, deletion, and daily reminders are patient-only.

For a local demonstration, apply migrations and rerun the demo seed. Sign in as `demo+doctor@sweety.example` with password `Sweety-Demo-Only!` and use the patient selector to switch between Demo User, Asha Patel, Dev Shah, and Mira Das. Each has distinct sample readings for the current and previous month. A separately registered patient is unassigned by default. Assignments are managed through controlled database seeding. The doctor endpoints are `GET /api/doctor/patients` and `GET /api/doctor/patients/:patientId/reports/:period`, using the same query parameters as the patient reports.

Compose starts a private Redis report cache. For a directly launched API, set `REDIS_URL` in `server/.env` to enable caching (for example, `redis://localhost:6379`). Set `REPORT_CACHE_TTL_SECONDS` to a value from 1 to 86400; the default is 300 seconds. Run the committed database migrations before starting the updated API.

Each entry belongs to one user, report period, date range and response format. PostgreSQL changes the user's cache revision whenever a reading is created, edited or deleted, including changes made while Redis is offline. Previous revisions expire automatically. If Redis is unavailable, the API generates reports from PostgreSQL.

To check a running Compose stack, run `docker compose exec redis redis-cli ping` and expect `PONG`. Open the same signed-in report twice, then check `docker compose exec redis redis-cli info stats` for an increase in `keyspace_hits`. Save a reading in that report's date range and reload the report to verify the updated result.

Send an authenticated GET request with a single calendar date, for example `/api/reports/monthly?date=2026-10-15`.

| Path                         | Inclusive range for 15 October 2026 |
| ---------------------------- | ----------------------------------- |
| `/api/reports/daily`         | 15 October                          |
| `/api/reports/month-to-date` | 1–15 October                        |
| `/api/reports/monthly`       | 1–30 September                      |

The response's `data` object contains `startDate`, `endDate`, `highest`, `lowest`, `average`, and `count` for the signed-in user's readings. Averages are rounded to one decimal place. Empty periods return null for all three glucose statistics and zero for the count. Daily reports also include a `readings` array in chronological slot order with each reading's ID, time slot, and glucose value.

## Roadmap and Git workflow

1. Project initialization — complete.
2. PostgreSQL/Prisma schema and migrations — complete.
3. Cookie-based authentication and authorization — complete.
4. Validated, user-owned glucose reading CRUD — implemented.
5. Daily, month-to-date, and previous-calendar-month reports — implemented.
6. Dashboard and frontend integration — implemented.
7. Isolated PostgreSQL tests and repeatable demo seed data — implemented.
8. Setup, API reference, demo instructions, and verification steps are documented here.

Bonus work follows required features in the order defined in the project requirements.

Use feature branches from current `main`, Conventional Commits, and manual pull requests. Stage only intended files. Git ignores actual `.env` files, dependencies, and generated outputs.

## Screenshots

![Sweety registration screen with name, email, and password fields](docs/screenshots/registration.png)

![Patient dashboard after editing a reading](docs/screenshots/patient-dashboard.png)

![Doctor reviewing an assigned patient's monthly report](docs/screenshots/doctor-report.png)

### Screenshot checklist and 2–3 minute demo

Use a development database with fictional data. Before recording, seed the demo accounts, open the registration screen in a fresh browser session, and keep credentials and environment files out of the frame.

| Time      | Screen and action                                                                                        | What to capture                                                             |
| --------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 0:00–0:30 | Register a fictional patient. Submit once with a missing field, then complete the form.                  | Registration screen and validation toast                                    |
| 0:30–1:15 | Save a reading of 111 mg/dL, edit it to 123, and check the daily report.                                 | Updated reading history, count, and average                                 |
| 1:15–2:15 | Sign out and sign in as the demo doctor. Choose Previous month and switch between two assigned patients. | Patient selector, changing average, chart, and hover tooltip                |
| 2:15–2:40 | Show the worker log after a scheduled run and the corresponding aggregate reminder count.                | Scheduled time, application timezone, and completed run with fictional data |

## Notes and future improvements

Reading dates are calendar dates in the configured application timezone. A missing reading contributes nothing to the report count or average. The previous-month report always covers the full preceding calendar month, including when the selected date is in January.

With more time, I would add a CI check that starts the full Docker Compose stack on each pull request, seeds a fresh database, and runs the patient and doctor browser walkthroughs. That would catch regressions spanning the frontend, API, and database before a merge.

Reading history supports `GET /api/readings?page=1&limit=20`. Both parameters accept positive integers. The default page size is 20 and the maximum is 100. The response contains the usual `data` array and a `pagination` object with `page`, `limit`, `total`, and `totalPages`. Requests beyond the last page return the last available page. An empty history returns page 1 with zero total pages.

Select **Previous month** to see consecutive readings from the preceding calendar month. Points are spaced by reading, in date and time-slot order. Hover over the plot to see the nearest point’s date, time slot, and glucose value in mg/dL. API clients can request the same dated readings with `GET /api/reports/monthly?date=YYYY-MM-DD&include=readings`.

### Demo data

With `server/.env` pointing to your migrated local development database, run `npm run db:seed --workspace server`. Sign in with **demo@sweety.example** and password **Sweety-Demo-Only!**. These public credentials are for local demos.

The script adds fictional readings for today, the first of the current month, and the first and last days of the previous month in `APP_TIMEZONE`. Existing readings are preserved when you rerun it. Select today's date on the dashboard to see all three reports.

### Dependency audit

The root npm override pins Prisma CLI's `effect` dependency to a patched 3.x release. Revisit the override when upgrading Prisma.

The initial dependency audit reports 18 moderate findings in Jest's development-only dependency chain (`glob` and `minimatch`). `npm audit fix` did not resolve them. No production dependency findings were reported. Review upstream fixes before submission; do not process untrusted filesystem patterns through the test tooling. These findings remain a known limitation of this checkpoint.
