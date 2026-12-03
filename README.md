# Miss Micros Bookfall

Miss Micros Bookfall is a web page that shows when the members of our bookclub
started and finished each book they have read. The project was formerly named
Bookfall; existing database identifiers retain that name.

## Goals

- The timeline displays when each book was started and finished, opening at
  the current UTC month with newer dates above older dates.
- The standalone landing page has no header. It centers the Miss Micros Bookfall
  introduction and timeline link over three depth layers of falling book
  icons. The animation respects reduced-motion settings.
- The timeline uses calendar-day rows with fixed-size event labels. Empty
  days have uniform height; event types and collision stacking can expand a
  day's row. Rank-based columns keep event pairs aligned, stacking collisions
  to prevent label overlap. Month and year headings separate
  months without horizontal rules. Scroll down for older records or up for
  newer records. There is no pixels-per-day slider.
- Reading pairs have neutral dotted connectors; readings up to two weeks
  connect continuously and longer reads fade at each end. Event cards are
  larger on desktop while retaining their mobile size. Each card keeps its
  full UTC date on a separate line from the title.
- The timeline header links home through the Miss Micros Bookfall wordmark and falling-book
  icon and shows the Started/Finished legend instead of a timeline link.
  Other non-landing pages keep their timeline link. No page renders a shared footer.
- The site uses an Express/TypeScript backend and a React SPA. Express serves
  the built frontend locally. Vercel packaging is present but hosted behavior
  remains to be verified (see the [deployment guide](docs/VERCEL_DEPLOYMENT.md)).

Product details, including the accepted timeline layout, are recorded in the
[specification](docs/SPEC.md).
For a guided explanation of the React implementation, see
[Learning React through Miss Micros Bookfall](docs/REACT_GUIDE.md).

## Stack

- Backend: Node.js, Express 5, TypeScript, Kysely query builder
- Frontend: Vite, React 19.3.0, React Router 7, TypeScript, Tailwind CSS v4
- Databases: SQLite for local development and test; PostgreSQL (Neon via
  Vercel) in production, read from `DATABASE_URL`. Timeline revisions and
  login counters use `bookfall_cache_entries`. The bot's `reading` is the
  only catalog: starts, finishes and admin changes all use the same rows.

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
  The [falling-book SVG](public/miss-micros-bookfall.svg) is the site favicon,
  served at `/miss-micros-bookfall.svg`.
- `dist/client/` and `dist/server/`: generated production artifacts.
- One root `package.json`, lockfile and dependency installation serve both.

## Run locally

Run these commands from the repository root:

```sh
npm install
# Only if .env does not already exist:
cp .env.example .env
npm run dev:setup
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

`dev:setup` creates the local SQLite equivalent of the bot schema, the app's
support tables, and 20 sample readings. Run `npm run migrate` instead for an
empty catalog. `npm run db:seed` adds missing samples later. Both seed paths
refuse PostgreSQL, hosted Vercel execution, and non-development environments.
Neither command creates an admin. Old Bookfall `books` rows are not copied,
overwritten, or deleted; they are no longer the timeline's data source.

### Local Compose suite

The [Compose configuration](compose.yaml) runs PostgreSQL 17, the API, and
Vite separately. It is local development only, not a Vercel emulator. Docker
Compose or Podman with `podman-compose`, Node 22's container image, and the
PostgreSQL 17 image are required. The commands below use `podman-compose`;
Docker users can replace it with `docker compose`.

Create a private password file once (do not replace it while the database
volume exists):

```sh
mkdir -p .bookfall-local
(umask 077; set -C; printf 'BOOKFALL_POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .bookfall-local/compose.env)
```

Use the generated hexadecimal password: the Compose API connection URL uses
it directly. Never put production credentials or a production database URL in
this file.

The Compose project is now `miss-micros-bookfall-local`. It deliberately uses
the existing `bookfall-local_postgres-data` volume, PostgreSQL database and user.
After moving an existing checkout, stop the old project without removing its
volume before starting the renamed project:

```sh
podman-compose --env-file .bookfall-local/compose.env -p bookfall-local down
```

For a new installation, or to ensure the external volume exists, create it
without replacing an existing one. Then start the suite:

```sh
podman volume create --ignore bookfall-local_postgres-data
podman-compose --env-file .bookfall-local/compose.env up --build -d
podman-compose --env-file .bookfall-local/compose.env ps
```

Docker users can use `docker volume create bookfall-local_postgres-data`
instead. Do not remove the volume when switching projects: it holds the
existing local database.

The frontend is <http://localhost:3100>, the API is
<http://localhost:3101>, and PostgreSQL listens only on `127.0.0.1:55432`.
The existing local SQLite site on ports 3000/3001 is unchanged. The database
volume persists across ordinary `down` and `up` commands. Its bot-shaped
`reading` table starts empty. The schema initialization runs only for a new volume.
API startup applies the app's migrations after PostgreSQL initialization.

For sample readings on the local **Podman** suite, run from the repository root:

```sh
npm run db:seed:compose
```

This explicit command verifies the local Compose PostgreSQL container and
project directory, then connects through its Unix socket. It ignores
`DATABASE_URL`, refuses Vercel and non-development environments, and does not
support Docker Compose. It inserts missing samples without changing existing
matches; a conflicting open reading causes the whole seed to fail. It does not
create an admin. The ordinary `db:seed` and `dev:setup` commands still refuse
PostgreSQL. Never run any seed command in production.

To create an initial local admin, enter credentials interactively:

```sh
read -r -p "Admin username: " ADMIN_USERNAME
read -r -s -p "Admin password: " ADMIN_PASSWORD
printf '\n'
export ADMIN_USERNAME ADMIN_PASSWORD
podman-compose --env-file .bookfall-local/compose.env exec -e ADMIN_USERNAME -e ADMIN_PASSWORD api npm run admin:provision
unset ADMIN_USERNAME ADMIN_PASSWORD
```

Then sign in at `/admin` and create synthetic readings. Provisioning fails if
an admin already exists; it does not reset a password. Source changes under
`src/`, `public/`, and the Vite config are mounted into the containers.
Rebuild after dependency changes. The bot schema mirror is shared with the
PostgreSQL test fixture and must be kept aligned with the bot's schema.

Run the PostgreSQL server tests from the host against this disposable database:

```sh
(
  set -a
  . ./.bookfall-local/compose.env
  set +a
  TEST_DATABASE_URL="postgresql://bookfall:${BOOKFALL_POSTGRES_PASSWORD}@127.0.0.1:55432/bookfall" \
    npm run test:server -- --no-file-parallelism
)
```

The tests create and remove separate schemas; they do not erase the Compose
application data. Never use these instructions with a production database.

To stop the suite without deleting its data:

```sh
podman-compose --env-file .bookfall-local/compose.env down
```

Do not use `down -v` unless you intend to delete the local database volume.
This suite does not use or alter the separate PostgreSQL test container.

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
It is not run at server boot or by the local sample seed command.
Open `/admin` to sign in and manage books. If a signed-out visitor opens an
add or edit URL, the app replaces that history entry with the sign-in page
so the Back button can return to the preceding page.
Creating a reading requires its Discord owner's numeric ID; the owner is
fixed after creation. Editing sends only changed fields. A stale save or
delete returns a conflict rather than overwriting a recent Discord completion.
Deletion removes the actual bot record, not a local display copy.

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
Admins use `GET/POST /readings` and `GET/PATCH/DELETE /readings/:id`.
POST and PATCH accept `{"reading": {...}}`. Send `If-Match: "<version>"`
on PATCH and DELETE using the version in the authenticated response. Missing
preconditions return 428; changed rows and duplicate open titles return 409.
IDs are strings so PostgreSQL BIGINTs survive a browser round trip.

### Public reading events

`GET /reading_events` returns `reading_events` in 30-day UTC spans with bounds, revision and
next_cursor. Use one of `after`, `before` (full timestamp with timezone), or
the returned opaque `cursor`; do not combine them. Each day is returned whole,
including dense dates. Empty spans still advance until next_cursor is null.

Each `reading` yields `<id>-start` and, when finished, `<id>-finish`. Both
share a stable layout rank. `GET /reading_events/:id` returns `reading_event`.
The public FINISH detail includes the optional review, rating and format.
START details and paginated snapshots omit reviews; neither public endpoint
includes the Discord owner. Discord-linked authorization to view the timeline
is planned, not implemented.

Fresh requests see bot and admin changes without an import or sync command.
Signed pagination cursors pin an immutable snapshot for up to 24 hours;
expired revisions return 410 and the client restarts. The optional
`npm run reading_events:refresh` warms the same public snapshot.

## Validation

```sh
npm run check   # both typechecks, lint, tests and production build
```

To run the backend suite against a **disposable local PostgreSQL database**, set
`TEST_DATABASE_URL` to a loopback URL without query parameters and run
`npm run test:server -- --no-file-parallelism`.
The helper creates and removes uniquely named test schemas; never target a
production database. Tests use synthetic records and do not modify the
database's existing application schema. The default tests use isolated SQLite.
PostgreSQL migrations keep their bookkeeping in the connection's current schema,
even when another schema has Bookfall migration tables.

```sh
npm run test:client
npm run test:server
npm run typecheck
npm run lint
npm run build
```

## Planning documents

See the [Vercel deployment guide](docs/VERCEL_DEPLOYMENT.md) for the single
production site and the shared bot database. The guide
covers packaging, database ownership, verification, releases, and rollback.
Vercel packaging is present; hosted acceptance remains pending.

The unified [SPEC](docs/SPEC.md), [ROADMAP](docs/ROADMAP.md) and
[TASKS](docs/TASKS.md) cover the backend, frontend and deployment.

Direct-browser CORS permits only `FRONTEND_ORIGIN`, including Authorization and
JSON preflights for GET/POST/PATCH/DELETE/OPTIONS/HEAD, without cookie credentials.
Set an exact HTTP(S) origin without a path, trailing slash or wildcard; production
requires it, while development/test default to `http://localhost:3000`.
Invalid values stop application boot. Restart the API after changing this setting.
CORS does not replace admin authentication.

## Learning resources

- [Express documentation](https://expressjs.com/) and the
  [Kysely documentation](https://kysely.dev/)
- [Vite documentation](https://vite.dev/guide/)
- [React Learn](https://react.dev/learn)
