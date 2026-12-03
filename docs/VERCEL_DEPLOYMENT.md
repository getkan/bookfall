# Deploy Miss Micros Bookfall to Vercel

This guide covers one production Miss Micros Bookfall site on Vercel. Its reading data
comes directly from the Discord bot's `reading` table.
Sample books are for local development only. This guide does not create
resources, run database commands, or deploy anything.

The existing Vercel project remains named `bookfall`; renaming the GitHub
repository does not rename or redeploy that project.

The recommendations below were checked against the linked official
documentation on 2026-12-02. The repository includes Vercel packaging, but
it has not been tested on Vercel.

**Current readiness:** The local SQLite database was rebuilt and verified with
20 sample readings (20 START and 19 FINISH events); its existing local admin
account was retained. The approved production support-table migration has
been applied, and runtime access to those tables was checked. Vercel routing
and hosted login remain unverified; the production checks below are still
necessary before launch.

## 1. Recommended arrangement

Use **one Bookfall Vercel project**, deploying `main` to its production
domain. Do not create a staging site, branch, or database. Keep tests and
[sample data](../README.md#run-locally) local.

You own the production Vercel project and its billing. Connect it using
database credentials your friend authorizes; sharing a database does not
require transferring its ownership or sharing their account.

Disable feature-branch Preview deployments if you do not need them. If
enabled, keep them build-only: do not give them database URLs, migration
credentials, production signing secrets, or sample data.

## 2. Confirm access to the bot database

The [Discord bot](https://github.com/spenaustin/bookclub-bot) is configured
for Neon through the Vercel Marketplace. It inserts and updates rows in
`reading`. Bookfall uses that same table, including nullable authors and
reading format. There is no import, second catalog, or event-sync job.

The owner supplied Neon connection details for PostgreSQL 18.7 and a
`public.reading` column and index listing. The listed columns, types,
nullability, and indexes match the local
[PostgreSQL test schema](../dev/compose/reading.sql). Pooled runtime and direct
migration connection details were supplied, but have not been independently
verified to reach the intended database and schema.

The user reports that both credentials exposed in chat were rotated and the
owner confirmed a restorable backup. The runtime and direct connections were
checked against matching database names and the `public` schema; reading ID
generation and the permissions needed by the migration and runtime were
checked. Do not record passwords or connection strings in this guide.

The user also reports that the owner approved the support-table migration and
public display of the timeline's book details. On 2026-12-02, the approved
`001_bookfall_support` migration was applied and recorded. Runtime permissions
on the new user and cache tables were verified. With explicit user approval,
the migration role was used once to provision the initial admin; the credentials
were verified through the runtime role. Hosted login has not been tested.

Ask your friend to confirm:

1. The database owner, region, and intended production database and schema.
2. That `reading.id` is automatically generated for inserts, and that the
   remaining database constraints match the bot's schema.
3. Authorization for the site's admins to create, edit and delete actual bot rows.
4. That the replacement pooled runtime and direct migration connections reach
   that same database and schema, with the required role privileges and TLS.
5. Who will approve/run migrations, administer users, pay for resources,
   manage backups, rotate credentials, and respond to failures.

Bookfall uses `pg`/Kysely and expects a PostgreSQL connection string. A Redis
database, Blob store, HTTP-only database token, or unrelated schema is not a
drop-in replacement.

### Scope the roles before running migrations

The bot owns the `reading` schema. Bookfall's PostgreSQL migration checks
that the expected columns can be selected, but does not validate their types
or constraints and does not create, alter, populate, or drop that table.
It installs `bookfall_users`, `bookfall_cache_entries`, `bookfall_migrations`,
and `bookfall_migration_lock` in the connection's current schema. Confirm the
bot's table is in that schema, the search path is correct, and the names are available.
Legacy Bookfall data and admin accounts are not automatically adopted.

Use a dedicated Bookfall runtime role, not the bot owner's credentials.
It needs SELECT/INSERT/DELETE on `reading`, UPDATE on editable columns (not
`id` or `user_id`), schema access, and any sequence privileges required for
inserts. Grant SELECT on `bookfall_users` and SELECT/INSERT/UPDATE/DELETE on
`bookfall_cache_entries`. The migration role also needs SELECT on `reading`
for the preflight and permission to create Bookfall's tables and indexes.
For one-time admin provisioning, use a separate operator role with access to
`bookfall_users`, including the privileges needed for its PostgreSQL
`SHARE ROW EXCLUSIVE` lock, inserts, and identity sequence. Verify the exact
grants against a disposable PostgreSQL database before using them in production.
The runtime does not need bot DDL or any Discord client secrets.

If the Marketplace integration and Vercel project are in the same team,
connect the existing resource through that integration and review which
environments receive its variables. Across accounts, the owner can provide
authorized connection strings through a secure secret-sharing channel and
you can enter them in project settings. Do not paste credentials into Git,
issues, screenshots, chat, or a browser-exposed variable.

The public event list omits Discord user IDs and reviews. FINISH details also
omit Discord user IDs but include reviews, ratings and formats when present.
The timeline is **not** membership-gated yet. Confirm that the club approves
publishing reviews as well as titles, dates, authors, ratings and formats.
If membership is required before launch, wait for the Discord-linked access feature.

## 3. Prepare the repository for Vercel

The repository includes a function entry point and routing configuration.
These have local checks but **have not been verified on Vercel**. The current
`npm start` starts a normal Express listener, and Vite's development proxy
does not run in production.

Local recheck on 2026-12-02: `npm run build` and `npm exec -- vitest run
test/server/vercel.test.ts` passed. The function test uses a local test
database and does not exercise Vercel rewrites or hosted database access.
The Vercel CLI is authenticated and the `bookfall` project is connected to
the GitHub repository with `main` as its production branch. This worktree is
not linked to the CLI project, and the project has no production deployment.
The project now reports Node.js 22.x, matching the local 22.x checks; repeat
validation on the release revision before deployment.
The user selected `bookfall.vercel.app` as the production domain; its hosted
behavior has not yet been verified.
The user reports configuring the pooled runtime URL, frontend origin, signing
secret, and pool limit in Vercel. Their variable names were verified in
Production, and the database URL, migration URL, and signing-secret names
were absent from Preview. Their values were not inspected.

The deployment guide, `api/index.ts`, and `vercel.json` were included in local
commit `2daec98`; that commit has not been pushed. A Git-connected deployment
cannot include uncommitted changes. Confirm the intended release revision is
on the production branch before deploying.

Vercel supports native Express deployment, but its documented entry-point
locations do not include our nested `src/server/server.ts`. Its Express
integration also does not serve files through `express.static()`. Do not
assume importing the repository with automatic defaults will serve both
halves correctly.

The selected packaging is **static Vite output plus one Node.js API function
in the same Vercel project**:

```text
Browser -> Vercel static output: dist/client/
        -> /login, /readings, /reading_events, /up
           -> one Express Node.js function -> PostgreSQL
```

React remains a traditional SPA; no Next.js or second frontend project is
necessary.

### Function entry point

[`api/index.ts`](../api/index.ts) exports the Express app and creates the
database at module scope for warm invocations. It does not listen, migrate,
seed, or provision an admin. It uses the Node.js runtime and is included in
typecheck and lint coverage.

### Routing configuration

[`vercel.json`](../vercel.json) selects the static Vite build and routes the
API and SPA paths. It is an initial implementation, not hosted acceptance.

The root `/` serves the generated index. Vite copies the existing `public/`
assets, including the book icon, into its output. API rewrites must preserve
the original URL, method, body, query parameters, and authorization header.
Never add an SPA rewrite ahead of API routing that turns JSON failures into
HTTP 200 HTML responses.

Validate this configuration against the current Vercel build and routing behavior
before enabling production traffic. In particular:

- Confirm the function can resolve this project's ESM `.js` imports of
  TypeScript sources; give Vercel a compatible TypeScript configuration if
  required. The repo currently has separate server/client tsconfigs, not a
  root `tsconfig.json`.
- Confirm the bundled `pg` and imported `better-sqlite3` dependency build/load
  correctly on Vercel's Linux Node.js runtime, even though production uses
  PostgreSQL. Do not ship SQLite files as persistent storage.
- Check `/`, direct `/timeline`, `/timeline/<reading-event-id>`, `/admin`,
  `/admin/reading/add`, `/admin/reading/<id>`, and hashed JS/CSS/icon assets.
- Check all API methods, including JSON 401s from `/readings`, `If-Match`
  forwarding on PATCH/DELETE, and pagination queries through the rewrites.
- Select the same supported Node.js major locally and in the Vercel project
  (for example 22.x). Choose a function region near the database.
- Review pool lifecycle under Fluid compute before load testing. The current
  pool is bounded but has no Vercel-specific suspension hook; evaluate
  `attachDatabasePool` from `@vercel/functions` during implementation.

Do not run schema-changing or seeding commands in the Vercel build command.
Builds can run concurrently, be retried, or never become the live deployment.

## 4. Configure the production project

1. Import the Bookfall Git repository with the repository root as Root Directory.
2. Use the repository packaging/configuration from section 3, not the Next.js preset.
3. Set the Production Branch to `main`.
4. Record the assigned stable domain before setting `FRONTEND_ORIGIN`.
5. Configure these values in the project's **Production** scope only:

| Variable | Value / purpose |
| --- | --- |
| `DATABASE_URL` | Shared bot database's pooled URL, using Bookfall's role and TLS |
| `SECRET_KEY_BASE` | Long random secret, never reused from local development |
| `FRONTEND_ORIGIN` | Exact production origin, e.g. `https://bookfall.vercel.app`; no trailing slash |
| `DB_POOL_MAX` | Start with `3`, then check the provider's total connection budget |
| `NODE_ENV` | Must resolve to `production` for hosted runtime and administrative commands |
| `TRUSTED_PROXY_CIDRS` | Configure only after verifying Vercel's actual proxy/client-IP behavior; see below |

Keep `DATABASE_URL_UNPOOLED` and the migration-role credentials in the trusted
migration environment, not the app or Preview deployments. Keep
`ADMIN_USERNAME` and `ADMIN_PASSWORD` in the one-time provisioning environment;
the running app does not need the plaintext admin password.

Marketplace variables might have names such as `POSTGRES_URL`. This app reads
**`DATABASE_URL`** and, for migrations only, **`DATABASE_URL_UNPOOLED`**.
Map the correct values explicitly rather than assuming the integration's names
match. Do not rely on shell-style `$OTHER_VARIABLE` expansion in dashboard
values. Runtime and migration connections must target the same database.

Generate the signing secret privately, for example:

```sh
openssl rand -hex 64
```

Store it securely and keep it stable across redeployments. Rotating it
invalidates existing bearer tokens and timeline cursors. Never use a `VITE_`
prefix for a secret: Vite exposes those variables to browser code.

Vercel environment changes affect **new deployments**, not already-running
ones. Redeploy after changing them.

### Client IPs and login limits: a production gate

The app trusts no forwarded IP headers by default. It limits login attempts
to 10 per IP per three minutes. Behind a platform proxy this can incorrectly
group visitors under one IP.

Before sharing the site, establish the supported Vercel client-IP mechanism and
verify that users cannot spoof it. The current config only accepts explicit
proxy IPs/CIDRs. If a static trusted-proxy configuration cannot safely express
Vercel's behavior, implement a platform-aware solution and test it rather than
setting trust proxy to `true`, `0.0.0.0/0`, or `::/0`. Use an owner-approved test
account to prove both normal sign-in and rate limiting from independent
clients, and confirm spoofed forwarding headers cannot bypass the limiter.

## 5. Initialize Bookfall's support tables

Run administrative commands from a trusted workstation or a protected CI job.
Check out the exact revision you plan to release and run `npm ci`. Have the
owner verify a restorable backup or provider restore point and approve the
migration window. Verify this is the intended bot database and schema.

If running from a workstation, use a gitignored `.env.production.local` with
permissions `600`. Set `NODE_ENV=production`, `DATABASE_URL`,
`DATABASE_URL_UNPOOLED`, `SECRET_KEY_BASE`, and `FRONTEND_ORIGIN` explicitly.
Both database URLs must target the same bot database and schema. Check the
non-secret host and database name without logging passwords. Use trusted
Bash-compatible values and do not enable shell tracing.

```sh
chmod 600 .env.production.local
git check-ignore .env.production.local
```

Stop if the file is not ignored. After confirming the backup and database
identity, run the migration:

```sh
(
  set -a
  . ./.env.production.local
  set +a

  npm run migrate
)
```

Run `npm run admin:provision` only if the owner confirms an initial admin is
needed. Unlike migrations, provisioning uses `DATABASE_URL`, not
`DATABASE_URL_UNPOOLED`. In a separate trusted production command environment,
set `DATABASE_URL` to the authorized provisioning-role connection to the same
database and schema, together with `NODE_ENV`, `SECRET_KEY_BASE`,
`FRONTEND_ORIGIN`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD`. The restricted
runtime role described above cannot provision the account. Provisioning is not
a password reset and fails if an admin already exists or the username is taken.
Do not put the provisioning URL or plaintext admin credentials in Vercel
runtime settings. Remove local credential files when no longer needed.

Obtain approval for the public fields **before deployment**: existing bot
history appears on the first timeline request. No import is needed.
Never put `db:seed`, `dev:setup`, or `db:seed:compose` in hosted workflows.
The first two are restricted to SQLite in local development; the last is
restricted to the verified local Podman Compose PostgreSQL container.
Never run the test suite on the shared database;
use only a disposable local PostgreSQL database for `TEST_DATABASE_URL`.

For the local gate without a hosted test database:

```sh
env -u TEST_DATABASE_URL npm run check
```

This uses isolated SQLite tests; it does not establish PostgreSQL or Vercel
acceptance by itself.

## 6. Reading events and freshness

Fresh timeline requests derive `reading_events` from `started_at` and
`finished_at`. Bot and Bookfall changes are visible without a scheduler.
An existing pagination cursor intentionally keeps its original snapshot for
up to 24 hours. Admin changes and deletes target the bot's actual data;
rolling back the website does not undo those writes.

## 7. Verify locally and before sharing production

Verify sample reviews, same-day completions, short-reading dotted connections,
and add/edit/delete with the desktop and mobile layouts against local data.
Use synthetic records: start without an author, finish the same row, then
edit and delete it through the admin UI. Verify fresh timeline and detail
requests reflect each change and stale edits are refused. Verify that public
JSON and HTML omit Discord owners, FINISH details show the review and format,
and START details and paginated event lists omit reviews.

The local database rebuild and its retained account apply only to that
development machine. Do not copy its SQLite file or local admin credentials to
production. `dev:setup` is idempotent setup and seeding, not a clean rebuild
or a legacy-data migration; back up local data before any manual rebuild.
The optional [local Compose suite](../README.md#local-compose-suite) uses its
own PostgreSQL database and does not verify Vercel's runtime or routing.

For hosted checks, use the actual production domain:

```sh
SITE=https://bookfall.vercel.app
curl -fsS "$SITE/up"
curl -fsS "$SITE/reading_events"
curl -i "$SITE/readings"
curl -I "$SITE/timeline"
curl -I "$SITE/miss-micros-bookfall.svg"
```

Expected: `/up` returns `OK`; events return a JSON revision/span envelope;
`/readings` returns JSON 401 without a bearer token; the timeline and SVG return
200. `/up` alone does not check database health. A 200 response containing the
SPA HTML at `/reading_events` means routing is wrong.

If Deployment Protection is enabled, run browser checks while authenticated
or use the platform's authorized automation mechanism for these requests;
an access-control page is not evidence that the app itself is broken.

In a real browser, verify:

- Landing assets and falling icons load; reduced-motion mode hides motion.
- Direct navigation and refresh work for timeline, details, and admin routes.
- Older months load by scrolling, and the initial view is the current UTC month.
- Sign-in and login rate limits work as described in section 4.
- The timeline shows the expected bot records
  and only the approved public fields. No sample books appear.
- Logs contain no startup, routing, native-module, TLS, or database errors.

For production, verify with an owner-approved real or disposable record;
do not import sample fixtures to make the smoke test pass. Review complete
build/runtime logs, not just the first successful `/up` request.

## 8. Updates and rollback

1. Run the local gate and rehearse migrations and admin CRUD on local,
   disposable databases using the release revision.
2. Obtain the database owner's approval for production schema changes and
   confirm the restore point.
3. Apply compatible production migrations in a serialized, protected job.
   The existing `npm run migrate` reports applied migrations or that the
   database is up to date; there is no `db:migrate:status` command.
4. Release the same tested revision and perform the production checks.

Git-connected Vercel projects can deploy on every push. Until migration CI
and release gating exist, control production deployments in project settings
and do not push a schema-dependent release to the live production branch
before its migration is approved and complete. Keep migration failure from
promoting the new application.

Vercel deployment rollback restores application code, **not PostgreSQL data
or schema**. Keep schema changes backward-compatible with the previous app
(expand/migrate/contract). The current migration set has no defined rollback
implementation; do not assume there is a safe down command.

For a data incident, pause writes/jobs and coordinate a provider restore or
recovery with your friend. Confirm the recovery point and potential loss of
newer data before restoring. Recheck timeline data and credentials after
recovery; old deployments retain their environment configuration, so verify
database and secret compatibility before promoting one.

## 9. Deployment checklist

- [ ] Rotate the exposed database credentials and receive replacements securely.
- [ ] Confirm generated reading IDs, remaining constraints, database identity,
  and scoped Bookfall role privileges.
- [ ] Confirm who manages database backups; the site owner manages Vercel billing.
- [ ] Choose the production domain and nearby function/database regions.
- [ ] Include the deployment files in the release revision; verify the function
  entry point, routing, and build packaging on Vercel.
- [ ] Verify serverless pool lifecycle and login client-IP/rate-limit behavior.
- [ ] Configure one Bookfall project without database credentials in Preview.
- [ ] Keep sample seeds local and rehearse bot updates and admin CRUD with synthetic records.
- [x] Obtain owner approval for the support-table migration and public timeline fields.
- [ ] Confirm club approval to publish finished-book reviews.
- [x] Apply and verify the support-table migration.
- [x] Provision the initial admin and verify its credentials through the runtime role.
- [ ] Verify the hosted public API.
- [ ] Test rollback expectations and agree the ongoing release procedure.

## Official references

- [Express on Vercel](https://vercel.com/docs/frameworks/backend/express)
- [Node.js functions](https://vercel.com/docs/functions/runtimes/node-js)
- [Project configuration](https://vercel.com/docs/project-configuration)
- [Environment variables and scopes](https://vercel.com/docs/projects/environment-variables)
- [Postgres on Vercel / Marketplace](https://vercel.com/docs/storage/vercel-postgres)
- [Neon pooled versus direct connections](https://neon.com/docs/connect/connection-pooling)
- [Vercel cron jobs](https://vercel.com/docs/cron-jobs)
