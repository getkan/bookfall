# Bookfall

Bookfall is a web page that shows when the members of our bookclub started and
finished each book they have read.

## Goals

- The main page displays, for each book, when a reader began it and, further
  down the page, when they finished it.
- The timeline uses calendar-day rows with fixed-size event labels. Empty
  days have uniform height; event types and collision stacking can expand a
  day's row. Rank-based columns keep event pairs associated, with spill/stack
  resolution to prevent label overlap. There is no pixels-per-day slider.
- The site is built with an Express/TypeScript API backend and a Vite/React
  single-page-app frontend and targets Vercel after both subprojects are completed. The
  SPA deploys as static files with a catch-all rewrite (`frontend/vercel.json`); the Express API deployment (native
  Vercel Node.js function or container image) is to be confirmed during
  deployment planning (see [Express on Vercel](https://vercel.com/docs/frameworks/backend/express)).

Product details are being re-established in the
[backend specification](docs/backend/SPEC.md) and
[frontend specification](docs/frontend/SPEC.md), using the accepted
[timeline layout](docs/BOOKEVENT_TIMELINE_LAYOUT_PLAN.md).

## Stack

- Backend: Node.js 22 or newer, Express 5, TypeScript, Kysely query builder
- Frontend: Vite, React 19, React Router, TypeScript, Tailwind CSS 4 with the shared
  [getkan-css](https://github.com/getkan/getkan-css) theme, Node.js 22 or newer
- Databases: SQLite for local development and test; PostgreSQL (Neon via
  Vercel) in production, read from `DATABASE_URL`. Timeline revisions and
  login counters use a database-backed `cache_entries` table.

## Requirements

- Node.js 22 or newer and npm

## Run locally

In one terminal:

```sh
cd backend
npm ci
npm run migrate
npm run dev
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

The frontend is available at <http://localhost:3000>. The Express API listens on
<http://localhost:3001>. Login, book CRUD, admin authorization and the public
timeline endpoint are implemented;
book routes reject missing or
invalid credentials with 401 and authenticated non-admin users with 403.

### Initial admin and login

After migrations, set `ADMIN_USERNAME` and a strong `ADMIN_PASSWORD` in the
backend environment (locally, the gitignored `.env` is supported), then run:

```sh
cd backend
npm run admin:provision
```

Provisioning is explicit and one-time: it fails if an admin already exists or
the username is taken, and never replaces passwords or promotes existing users.
It is not run at server boot or by staging seeds.
`POST /login` returns a password-bound bearer token valid for 12 hours.
Changing the password revokes existing tokens; book requests check the current
admin role. No refresh token or cookie session is issued.

Login permits 10 attempts per IP per 3 minutes, counting successful and failed
credentials. Further attempts return 429 with a conservative `Retry-After: 180`.
The limiter uses the database-backed cache table in every environment; database migrations must be applied before login.
Cache unavailability raises an error rather than disabling the limit.

`TRUSTED_PROXY_CIDRS` defaults to empty: forwarded IP headers are ignored for
rate limiting unless the direct peer belongs to an explicitly configured range.
For deployment, configure only verified proxy IPs/CIDRs and ensure the ingress
sanitizes client forwarding headers. Invalid CIDRs fail application boot.
Without that configuration, clients behind a proxy share the proxy's limit.

### Manual API requests

Open [backend/requests.http](backend/requests.http) with the VS Code REST Client
extension and send requests individually against the local API. Set
`ADMIN_USERNAME` and `ADMIN_PASSWORD` in the environment inherited by the
client; never put real credentials or tokens in the tracked file.
Run `npm run admin:provision` before login can succeed on a fresh database.

Run login first to capture the bearer token, then create the disposable sample
book before its read/update/delete requests. The delete request targets that
sample's returned ID. Timeline requests are public; send continuation requests
only when the preceding named response has a non-null `next_cursor`.
Book and timeline requests support the documented success/error statuses.
Book edits update existing associated event dates without replacing their IDs
or ranks; clearing completion removes the FINISH event, and deletion removes
the Book and its events atomically. New events remain the responsibility of sync.
Create missing events after seeding or book changes with:

```sh
cd backend
npm run book-events:sync
```

The first run processes all Books; subsequent runs use an inclusive updated_at
checkpoint and a captured run-start bound. Event writes and checkpoint updates
are atomic; failed runs log/raise and retain the prior watermark for retry.
The task records status, counts, times and sanitized failure class in
`task_checkpoints` under `book_events_sync`. Run one sync at a time; advanced
concurrent-write/overlap coordination remains deferred.

New books receive a random rank in 1..12 unused by STARTs on their UTC start
day and FINISHes on their UTC finish day. When all ranks are occupied, choose
randomly among the least-used ranks across those groups. Both events share the
rank; existing ranks survive edits, added completion and reruns. Frontend
spill/stack handles collisions. Unfinished books consider only the start day.
Every sync also publishes a fresh timeline revision, including no-op runs so
hard deletions are reflected. Event reconciliation, cache publication
and successful checkpoint advancement commit in one primary-database transaction.
Publication failure rolls all three back; older pinned revisions stay usable.
External invocation scheduling remains deployment work.

### Public book events and cache refresh

`GET /book-events` returns 30-day UTC spans with timeline bounds, revision and
next_cursor. Use one of `after`, `before` (full timestamp with timezone), or
the returned opaque `cursor`; do not combine them. Each day is returned whole,
including dense dates. Empty spans still advance until next_cursor is null.

Events join Books for title, author, nullable opaque user_id and nullable
rating. Reviews and User credentials are never included. There is no User
join because Books.user_id is a string placeholder, not a foreign key.

Serialized revisions are immutable for up to 24 hours; pinned cursors retain
their original event and Book values after edits or refresh. Missing/expired
revisions return 410 revision_expired and require an explicit initial restart.
Initial requests build a revision if the current one is unavailable.

After sync or Book edits/deletions, publish updated committed data explicitly:

```sh
cd backend
npm run book-events:refresh-cache
```

Refresh preserves older available revisions and does not advance the sync
checkpoint. Development and production use the shared database-backed cache,
so the task publishes to the running API process. Cache write failures raise;
there is no successful empty-data fallback.

## Validation

```sh
cd backend
npm run check   # typecheck, lint and tests (SQLite)
```

To run the backend suite against a disposable PostgreSQL database, set
`TEST_DATABASE_URL` (the test schema is dropped and recreated) and run
`npx vitest run --no-file-parallelism`.

```sh
cd frontend
npm run lint
npm run build
npm test
```

## Planning documents

| Subproject | Requirements | Lifecycle and approvals | Tasks and validation |
| --- | --- | --- | --- |
| Backend | [SPEC](docs/backend/SPEC.md) | [ROADMAP](docs/backend/ROADMAP.md) | [TASKS](docs/backend/TASKS.md) |
| Frontend | [SPEC](docs/frontend/SPEC.md) | [ROADMAP](docs/frontend/ROADMAP.md) | [TASKS](docs/frontend/TASKS.md) |
| Deployment, after both complete | [SPEC](docs/SPEC.md) | [ROADMAP](docs/ROADMAP.md) | [TASKS](docs/TASKS.md) |

The backend was rewritten from Rails to Express/TypeScript with the same HTTP
contract (see the backend [ROADMAP](docs/backend/ROADMAP.md)); the rewrite
awaits review and commit/publication authorization. Frontend remains in
requirements planning (Stage 1).
Both retain completed foundation history. Backend timeline pagination,
explicit cache publication, sync event projection and completed-book reviews
in timeline events are implemented. Timeline event reviews remain null for
unfinished books.
`npm run db:seed` idempotently creates staging Books only; it creates no
users or BookEvents (run `npm run book-events:sync` afterward).
Direct-browser CORS permits only `FRONTEND_ORIGIN`, including Authorization and
JSON preflights for GET/POST/PATCH/DELETE/OPTIONS/HEAD, without cookie credentials.
Set an exact HTTP(S) origin without a path, trailing slash or wildcard; production
requires it, while development/test default to `http://localhost:3000`.
Invalid values stop application boot. Restart the API after changing this setting.
CORS does not replace admin authentication.
The rewritten backend suite (58 tests) passes on SQLite and disposable
PostgreSQL 17. Initial-admin provisioning serializes
concurrent calls before checking/creating an admin. See
[backend validation evidence](docs/backend/TASKS.md) for disposable checks.
Every subproject has independent approvals. The top-level documents cover
deployment, not application tasks.

## Learning resources

- [Express documentation](https://expressjs.com/) and the
  [Kysely documentation](https://kysely.dev/)
- [Vite](https://vite.dev/guide/) and [React Router](https://reactrouter.com/)
- [React Learn](https://react.dev/learn)
