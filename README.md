# Bookfall

Bookfall is a web page that shows when the members of our bookclub started and
finished each book they have read.

## Goals

- The timeline displays when each book was started and finished, opening at
  the current UTC month with newer dates above older dates.
- The standalone landing page has no header. It centers the Bookfall
  introduction and timeline link over three depth layers of falling book
  icons. The animation respects reduced-motion settings.
- The timeline uses calendar-day rows with fixed-size event labels. Empty
  days have uniform height; event types and collision stacking can expand a
  day's row. Rank-based columns keep event pairs associated, with spill/stack
  resolution to prevent label overlap. Month and year headings separate
  months without horizontal rules. Scroll down for older records or up for
  newer records. There is no pixels-per-day slider.
- Reading pairs have neutral dotted connectors; readings up to two weeks
  connect continuously and longer reads fade at each end. Event cards are
  larger on desktop while retaining their mobile size. Each card keeps its
  full UTC date on a separate line from the reader name.
- The timeline header links home through the Bookfall wordmark and falling-book
  icon and shows the Started/Finished legend instead of a timeline link.
  Other non-landing pages keep their timeline link. No page renders a shared footer.
- The site uses an Express/TypeScript backend and a React SPA. Express serves
  the built frontend. Deployment is to be confirmed during deployment planning
  (see [Express on Vercel](https://vercel.com/docs/frameworks/backend/express)).

Product details, including the accepted timeline layout, are recorded in the
[specification](docs/SPEC.md).

## Stack

- Backend: Node.js, Express 5, TypeScript, Kysely query builder
- Frontend: Vite, React 19.3.0, TypeScript, Tailwind CSS v4
- Databases: SQLite for local development and test; PostgreSQL (Neon via
  Vercel) in production, read from `DATABASE_URL`. Timeline revisions and
  login counters use a database-backed `cache_entries` table.

## Requirements

- Node.js 22.13+, 24.x or 26+ and npm

## Project layout

- `src/client/`: React SPA, API client, timeline layout and styles.
- `src/client/styles/`: Tailwind theme, base styles, and component classes
  copied from [getkan-css](https://github.com/getkan/getkan-css). Style
  markup with Tailwind utilities and these shared tokens and classes.
- `src/server/`: Express API, database, migrations, seeds and CLI.
- `test/client/` and `test/server/`: client unit and server integration tests.
- `public/` and `index.html`: SPA static files and entry point.
  The [falling-book SVG](public/bookfall.svg) is the site favicon, served at
  `/bookfall.svg`.
- `dist/client/` and `dist/server/`: generated production artifacts.
- One root `package.json`, lockfile and dependency installation serve both.

## Run locally

Run these commands from the repository root:

```sh
npm install
# Only if .env does not already exist:
cp .env.example .env
npm run migrate
npm run dev
```

Use `npm ci` for reproducible installs from the lockfile.

In another terminal, also from the root:

```sh
npm run dev:client
```

The frontend is available at <http://localhost:3000>; Vite proxies API requests
to Express at <http://localhost:3001>. The API and CLI load the root `.env`.
The default SQLite database is `db/development.sqlite3` relative to the root.
The removed app folders' local files, including their old databases and
configuration, are preserved under the gitignored `.bookfall-local/` directory
and are not used automatically. To reuse an existing database or configuration,
back it up and explicitly configure the root `.env` to point to it or migrate
the data safely. Never commit local credentials or SQLite files.

To populate a fresh local database with the sample reading history:

```sh
npm run db:seed
npm run book-events:sync
```

For a single production-style process, build both parts and start Express:

```sh
npm run build
npm start
```

Open <http://localhost:3001>. Express serves `dist/client/`, including direct
navigation to SPA routes. Book routes reject missing or invalid credentials
with 401 and authenticated non-admin users with 403.

### Initial admin and login

After migrations, set `ADMIN_USERNAME` and a strong `ADMIN_PASSWORD` in the
backend environment (locally, the gitignored `.env` is supported), then run:

```sh
npm run admin:provision
```

Provisioning is explicit and one-time: it fails if an admin already exists or
the username is taken, and never replaces passwords or promotes existing users.
It is not run at server boot or by staging seeds.
Open `/admin` to sign in and manage books. If a signed-out visitor opens an
add or edit URL, the app replaces that history entry with the sign-in page
so the Back button can return to the preceding page.
Book edits preserve untouched ratings and reviews, even when the API omits
those fields for an unfinished book. Selecting the start date as a new finish
date uses the existing UTC start time rather than an earlier midnight.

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

Open [requests.http](requests.http) with the VS Code REST Client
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

Events join Books for title, author, nullable opaque user_id, nullable rating,
and review (null for unfinished books). START labels are not links; FINISHED
labels link to details that show any completed-book review. The public API
returns reviews for completed books, including their START events. User
credentials are never included. There is no User join because Books.user_id
is a string placeholder, not a foreign key.

Serialized revisions are immutable for up to 24 hours; pinned cursors retain
their original event and Book values after edits or refresh. Missing/expired
revisions return 410 revision_expired and require an explicit initial restart.
Initial requests build a revision if the current one is unavailable.

After sync or Book edits/deletions, publish updated committed data explicitly:

```sh
npm run book-events:refresh-cache
```

Refresh preserves older available revisions and does not advance the sync
checkpoint. Development and production use the shared database-backed cache,
so the task publishes to the running API process. Cache write failures raise;
there is no successful empty-data fallback.

## Validation

```sh
npm run check   # both typechecks, lint, tests and production build
```

To run the backend suite against a disposable PostgreSQL database, set
`TEST_DATABASE_URL` (the test schema is dropped and recreated) and run
`npm run test:server -- --no-file-parallelism`.

```sh
npm run test:client
npm run test:server
npm run typecheck
npm run lint
npm run build
```

## Planning documents

The unified [SPEC](docs/SPEC.md), [ROADMAP](docs/ROADMAP.md) and
[TASKS](docs/TASKS.md) cover the backend, frontend and deployment.

The backend was rewritten from Rails to Express/TypeScript with the same HTTP
contract and merged into `main` (see the [ROADMAP](docs/ROADMAP.md#backend-roadmap)).
The React SPA and Express API now share the root package. The planning documents
retain historical stage and acceptance records. Backend timeline pagination,
explicit cache publication, sync event projection and completed-book reviews
in timeline events are implemented. Timeline event reviews remain null for
unfinished books.
`npm run db:seed` idempotently creates staging Books only; it creates no
users or BookEvents (run `npm run book-events:sync` afterward). The sample
records cover December 2025 through December 2026, with mostly completed books,
review text, and examples lasting two weeks ("Fourteen Days of Light"), one
week ("A Week by the Sea"), one day ("One Day, One Journey"), and the same
day ("A Small Constellation"). Dotted timeline lines connect reads of two
weeks or less; longer reads have fading ends. Existing matching books are
never updated, and records from
older fixture sets are not automatically removed or replaced.
Direct-browser CORS permits only `FRONTEND_ORIGIN`, including Authorization and
JSON preflights for GET/POST/PATCH/DELETE/OPTIONS/HEAD, without cookie credentials.
Set an exact HTTP(S) origin without a path, trailing slash or wildcard; production
requires it, while development/test default to `http://localhost:3000`.
Invalid values stop application boot. Restart the API after changing this setting.
CORS does not replace admin authentication.
The current root gate passed with 61 server tests on SQLite and 30 client
tests. The earlier 58-test backend rewrite also passed on disposable
PostgreSQL 17; that database was not used for the current gate. See the
[validation records](docs/TASKS.md#root-package-and-review-fixes).

## Learning resources

- [Express documentation](https://expressjs.com/) and the
  [Kysely documentation](https://kysely.dev/)
- [Vite documentation](https://vite.dev/guide/)
- [React Learn](https://react.dev/learn)
