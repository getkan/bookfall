# Miss Micros Bookfall Spec

This document combines the deployment, backend and frontend records. Dated lifecycle notes and validation results are historical; they do not establish current acceptance or authorize deployment.

The project is now named Miss Micros Bookfall. Existing database names,
tables, migration history and signing namespace retain their Bookfall
identifiers for compatibility.

[Deployment specification](#deployment-specification) | [Backend specification](#backend-specification) | [Frontend specification](#frontend-specification) | [Reading event timeline layout plan](#reading-event-timeline-layout-plan)

## Current bot integration contract

This contract supersedes the older Books, persisted event projection, and
import designs recorded below. PostgreSQL's bot-owned `reading` is canonical;
The app writes no second catalog. Bot schema changes stay with the bot.
It creates only prefixed auth, cache and migration tables alongside it.
Local SQLite models the same reading shape for development and tests.
PostgreSQL migration bookkeeping is scoped to the connection's current schema,
so unrelated schemas do not interfere.
The optional local Compose suite uses an isolated PostgreSQL schema mirror and
does not connect to the bot's live database or emulate Vercel.

- Authenticated admins create, edit and delete actual bot rows through
  `/readings`. Create requires the Discord owner, title and start; author and
  format are optional. Reader and row IDs cannot change. PATCH and DELETE
  require the version last read, so bot completions and concurrent edits are
  not silently overwritten.
- Public `GET /reading_events` and `/reading_events/:id` derive one START and
  an optional FINISH from each row. Reading IDs are decimal strings, event IDs
  are `<reading_id>-start` and `<reading_id>-finish`, and both events keep the
  same deterministic layout rank. New requests observe the current data; signed
  continuations retain their sanitized snapshots for up to 24 hours.
- Public FINISH details include the optional review, rating and format.
  START details and paginated snapshots omit reviews; no public event exposes
  Discord owner IDs. Authenticated admins can manage reviews. A future
  requirement is to limit timeline access to authorized, Discord-linked
  accounts. No Discord login or member gate is part of this release.
- `npm run dev:setup` prepares and seeds local SQLite. The explicit
  `npm run db:seed:compose` seeds only the verified local Podman Compose
  PostgreSQL container, preserves existing matches and fails atomically on
  conflicts. Fixtures are never run against hosted databases. See
  [the README](../README.md) for the live API and development workflow.

## Future Discord integration

The next major feature is planned, not implemented or authorized for
implementation. The current public event API and admin-only reading management
contract above remain in effect until this feature is implemented.

- Provide a login page where people can create an account or sign in to an
  existing account. Discord OAuth is the preferred approach if feasible;
  The app could create an account on a user's first Discord sign-in. A user
  can create an account only if a reading in the database belongs to their
  Discord ID; Discord server membership is not required. Once an account is
  created, deleting the user's last reading does not remove their access.
- Restrict the timeline to authenticated users, including the event data and
  detail API used to display it. Provide a sign-out option that invalidates
  the session. Automatically sign out after 30 minutes of inactivity or
  after a maximum of 8 hours, whichever comes first.
- Show user names on both START and FINISH timeline cards. Let users set or
  change their app display name; use their Discord username when no
  app display name is set, including for readers who have not signed in.
- Provide a page where users can edit their app display name and choose
  their timeline card background color and text color.
- Use the user's chosen card color for both START and FINISHED cards: START
  is outlined with an unfilled background, while FINISHED is filled with that
  color, as in the supplied reference. Use the chosen text color for card
  text and retain the START and FINISHED labels.
- Let users view their current and finished books and edit or delete their own
  books. Editable fields are title, author, review, start date and end date.
  Deleting a book deletes its shared bot reading record. Enforce ownership
  on the server, not just in the interface.
- Keep the existing admin login separate. Convert the admin area to user
  management, including the ability to remove a user.

Discord OAuth can provide a signed-in user's Discord ID and username using
the `identify` scope. The app would match the ID to the reading owner and
manage its own sessions and ownership checks. Names for existing readers who
have not signed in may require the existing bot or another resolution
approach; handling an unavailable Discord username remains to be decided.

References: [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2)
and [Discord user API](https://docs.discord.com/developers/resources/user).
For session design, see the
[OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Before implementation, decide what removing a user does to their readings and
whether it prevents future sign-in. Design Discord username resolution for
readers who have not signed in, account linking and unavailable-name handling.
Decide default colors for users without preferences, validate readable
contrast on outlined and filled cards, and update the status legend to match
the new design. Preserve existing data privacy and concurrency protections.

## Deployment specification

### Scope and document ownership

Subproject ID: **DEPLOY**. This section covers deployment after the backend
and frontend are ready. It does not grant approval to deploy them.

| Subproject | Specification | Roadmap | Tasks |
| --- | --- | --- | --- |
| BACKEND | [Backend SPEC](SPEC.md#backend-specification) | [Backend ROADMAP](ROADMAP.md#backend-roadmap) | [Backend TASKS](TASKS.md#backend-tasks) |
| FRONTEND | [Frontend SPEC](SPEC.md#frontend-specification) | [Frontend ROADMAP](ROADMAP.md#frontend-roadmap) | [Frontend TASKS](TASKS.md#frontend-tasks) |
| DEPLOY | This document | [Deployment ROADMAP](ROADMAP.md#deployment-roadmap) | [Deployment TASKS](TASKS.md#deployment-tasks) |

The accepted shared timeline design is
[Reading event timeline layout](SPEC.md#reading-event-timeline-layout-plan). It replaces
the former proportional-gap and pixels-per-day slider design. Backend API
requirements are canonical in the backend SPEC; rendering requirements are
canonical in the frontend SPEC.

### DEPLOY requirements

- **DEPLOY-1:** Provide one production site for the unified React SPA and
  Express/TypeScript application. Use static Vite output and one Vercel Node.js
  API function; platform packaging and routing remain unverified.
- **DEPLOY-2:** One Vercel project deploys production from `main`, with no
  dedicated staging site, branch, or database. Optional feature-branch
  Previews are build-only. See the [deployment guide](VERCEL_DEPLOYMENT.md).
  No infrastructure creation has been authorized.
- **DEPLOY-3:** Express runtime uses the pooled `DATABASE_URL`; migrations use
  the unpooled connection. Migrations run separately from application boot
  through a protected workflow for the production release.
  Schema changes must remain compatible with the previously deployed app
  because migration and deployment are not atomic.
- **DEPLOY-4:** Keep samples local. Verify the bot-owned `reading` schema and
  scoped roles before applying Bookfall support migrations alongside it;
  neither an import nor a sync job is required.
- **DEPLOY-5:** Keep credentials and local environment files out of version
  control. Scope production runtime values to Production only; keep
  migration, and admin provisioning credentials in their trusted jobs.
- **DEPLOY-6:** Verify login rate limiting before production. Resolve
  backend/frontend readiness findings before sharing the production site.

### Environment baseline: observed versus proposed

Observed repository configuration (backend rewritten in Express/TypeScript on
2026-12-02; the Rails-era details below are historical):

- [Root package.json](../package.json) includes `pg` for production and
  `better-sqlite3` for local/test; the cache is `bookfall_cache_entries`.
- [Database setup](../src/server/db/index.ts) uses one production Postgres
  pool (`DB_POOL_MAX`, `idleTimeoutMillis: 60000`) from `DATABASE_URL`; the
  cache table lives in that primary database.
- [`vercel.json`](../vercel.json) and [`api/index.ts`](../api/index.ts)
  configure a static SPA and API function, subject to hosted verification.
  Express serves the Vite SPA from `dist/client/` locally when built;
  `dist/server/` contains the compiled server.
- Runtime and framework baselines belong to the child specifications.
  Historical validation is preserved in their TASKS documents.

Proposed, not provisioned or verified by this document:

- One root-project deployment with restricted access to the bot's Neon database.
- Environment variables: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`,
  `SECRET_KEY_BASE`, `DB_POOL_MAX`, `FRONTEND_ORIGIN`,
  `ADMIN_USERNAME` and `ADMIN_PASSWORD`. The SPA currently uses same-origin API paths.
  Integration-provided names and the need for each variable must be confirmed.
- Production support-table migrations with no hosted seeding.

The [Vercel deployment guide](VERCEL_DEPLOYMENT.md) records current platform
references, the static-SPA/Node-function packaging, and manual bootstrap
procedures. Function packaging and routing require Vercel validation; proxy
trust and deployment automation remain unresolved.

No evidence of live Vercel projects, Neon branches, or deployed environments
is inferred from configuration or historical local Postgres checks.

### Acceptance criteria

- Both child subprojects have completed their independent four-stage
  lifecycles and passed required local and end-to-end checks.
- The backend deployment boots locally with `PORT` and a disposable
  Postgres `DATABASE_URL`; `/up` returns HTTP 200.
- The production deployment renders the approved bot records without copying
  them. No sample data appears, and Previews get no database access.
- Migration workflows succeed and `npm run migrate` reports applied migrations
  or that the database is up to date. Verify starts, finishes and admin CRUD
  on the shared canonical table with disposable local data.
- Deployment, migration, configuration, verification, update, and rollback
  procedures are documented, and relevant logs show no genuine failures.
- No provisioning, deployment, commit, push, or publication occurs without
  explicit authorization.

### Open decisions and risks

- Confirm current Vercel Express/Node.js function (or container) support and configuration schema.
- Confirm Neon integration variables, pooled/unpooled behavior, and secret
  delivery to migration workflows.
- Choose the production domain and exact CORS origin.
- Confirm club approval for the public fields until Discord-linked access is available.
- Confirm same-origin routing and SPA fallback behavior on the chosen platform.
- Define deployment rollback and migration failure recovery before execution.
- Revalidate historical dependency findings during final readiness.

### Approved changes

- 2026-10-24: Split backend and frontend planning into child document sets;
  reserve the existing top-level documents for DEPLOY after both complete.
- 2026-10-24: Adopt the shared timeline layout plan instead of the former
  proportional-gap/slider design. This does not approve a lifecycle transition.

- 2026-12-02: Backend reimplemented in Express/TypeScript; deployment targets
  the Node.js runtime instead of Rails. No deployment approval is implied.
- 2026-12-02: Consolidate client and server into one root package; production
  Express serves the React SPA. Platform deployment remains undecided.
- 2026-12-02: Use one production Vercel site and keep sample seeds local.
  This replaces the earlier staging proposal and does not authorize deployment.

### Learning resources

- [Express on Vercel](https://vercel.com/docs/frameworks/backend/express)
- [Vercel container images](https://vercel.com/docs/functions/container-images)
- [Neon documentation](https://neon.com/docs)

## Backend specification

The following lifecycle records describe the pre-bot backend. Where they
conflict, the [current integration contract](#current-bot-integration-contract) takes precedence.

### Scope and ownership

Subproject ID: **BACKEND**. Provide the Express/TypeScript API for one shared bookclub
timeline and admin-authorized book management, with a Users table for admin accounts.
Non-admin user functionality is outside this project's current scope.
[Roadmap](ROADMAP.md#backend-roadmap) and [tasks](TASKS.md#backend-tasks) track its independent lifecycle,
Stage 2 completed and Stage 3 authorized 2026-10-24; model work and BE-AUTH
and book CRUD, event projection and timeline pagination/cache revisions are
implemented. Other implementation requires user-selected tasks.
[Deployment](SPEC.md#deployment-specification) follows completion of both apps.

**2026-12-02 rewrite:** the backend was reimplemented in Express/TypeScript.
Requirements, the HTTP contract and the policies below are unchanged; only
the implementation stack changed. Rails-specific wording in this document
(models, rake tasks, `bin/rails`, Solid Cache, `rack-cors`, `has_secure_password`,
`generates_token_for`) describes the original implementation and is mapped to
its replacement in [Express/TypeScript rewrite](#expresstypescript-rewrite).

The accepted [shared timeline layout](SPEC.md#reading-event-timeline-layout-plan)
replaces event-count pagination and the proportional-gap/slider design.
This SPEC owns the API/data requirements used by the
[frontend](SPEC.md#frontend-specification); the shared layout owns cross-app layout rules.

### Requirements

#### BACKEND-1: Books with embedded reviews

The user-selected logical tables replace the former separate Admin and Review
models and date-only Book fields. Approved SQL naming, defaults, indexes,
and Rails mapping are recorded in the structural schema below.

| Books field | Required type/constraint |
| --- | --- |
| `id` | Integer, unique identity |
| `user_id` | Nullable string placeholder; no foreign key or association for now |
| `title` | String |
| `author` | String |
| `started_at` | Timestamp |
| `finished_at` | Nullable timestamp |
| `rating` | Nullable integer, 1 through 5 when present |
| `review` | Nullable string |

- Rating and review belong directly to Books; there is no separate Review table.
- Null `finished_at` means in progress; completion cannot precede `started_at`.
  Rating and review may be absent, including for completed books.
- `user_id` is an opaque nullable string placeholder, not a Users foreign key.
  Do not resolve it to a username or implement ownership behavior. The reader
  label source is deferred to frontend integration; do not fabricate one.
- All book writes, including rating/review writes, are admin-only.
  This supersedes the prior seed-only review policy. An independent review
  endpoint is not required merely because the fields are now writable.

#### BACKEND-2: Users, authentication and book API

| Users field | Required type/constraint |
| --- | --- |
| `id` | Integer, unique identity |
| `username` | String |
| `password` | Logical password input; salted, protected hash at rest |
| `is_admin` | Boolean |

- Users replaces the separate Admin model. Implement only the admin account
  functionality in current scope; no ordinary-user registration, management,
  or write workflows. Provision the initial admin through the approved one-time
  environment-driven rake task; usernames are unique. Future roles are not
  authorization to implement them now.
- Never store plaintext or reversibly encrypted passwords. Approved Rails
  mapping: virtual `password` input and bcrypt `password_digest` storage through
  `has_secure_password`, as established by the structural schema.
- `POST /login` returns `{ "token": "..." }` for valid credentials; invalid
  credentials and missing/invalid authentication return 401.
- Carry forward the planned Rails `generates_token_for :api_access` policy
  onto User: signed with `secret_key_base`, expiring after 12 hours and bound
  to `password_salt`. No refresh tokens or server-side denylist. Authorization
  must check the user's current `is_admin`; role-change behavior needs tests.
- `GET /books`, `GET /books/:id`, `POST /books`, `PATCH /books/:id`, and
  `DELETE /books/:id` require `Authorization: Bearer <token>`. Show includes
  the review only for a completed book. Response/error schemas are defined
  below; validation and missing-record failures must be explicit.
- Login rate limiting must be implemented and tested before production;
  the approved policy is 10 attempts per IP per 3 minutes with Retry-After.

#### BACKEND-3: Persisted book events, rank and revision consistency

| BookEvents field | Required type/constraint |
| --- | --- |
| `id` | Integer, unique identity |
| `book_id` | Foreign key to Books |
| `type` | `START` or `FINISH` |
| `date` | Timestamp |
| `start_rank` | Integer from 1 through 12, inclusive |

- BookEvents is now a SQL table. Preserve one START and, only if completed,
  one FINISH event per book, unique by `(book_id, type)`, synchronized with
  Books `started_at`/`finished_at`. Independent event editing is not assumed.
- Both events share one persisted rank across date spans. Approved 2026-10-24:
  backend sync randomly selects an unused rank in 1..12 across START events
  on the book's UTC start day and FINISH events on its UTC finish day.
  If none is unused across both groups, randomly select among ranks with the
  lowest combined event count. Unfinished books consider only the start day.
  Existing START rank wins (otherwise an existing FINISH rank); reuse it for
  both events on replay, date edits and newly added completion, even if that
  creates a collision. No cycling, global reshuffle or reserved reading span.
  Frontend stacking handles collisions; frontend tie-order refinement remains.
- The shared layout uses the display term FINISHED; the selected stored event
  type is FINISH. Define API/display mapping explicitly. Rails reserves `type`
  for single-table inheritance; retain the requested name with an explicit
  non-STI mapping established in Stage 2 rather than renaming it silently.
- Publish event data, ranks, and timeline bounds as one consistent revision.
  Changes affecting event payloads, dates, deletions, or ranks must never
  change the contents of an already pinned revision silently.
- Reconciliation is idempotent, including removal/correction of end dates.
  Use the approved immutable cache revisions and expiry/restart contract below.
  Never return mixed revisions or allocate columns server-side.

#### BACKEND-4: Date-range timeline API

- Public `GET /book-events` is the approved timeline access policy.
- Paginate contiguous calendar-day spans, returning every event in a span.
  Never split a date; an empty span is valid and must still advance.
- Requests identify a revision and date span (or a cursor carrying them).
  Responses expose event identity, `book_id`, type/date, `start_rank`,
  opaque user_id/title/author, revision, earliest/latest event dates, and the next
  span cursor; terminal pagination is explicit.
- Use the stable order, field names, boundaries, 30-day spans, empty-timeline
  semantics, and explicit error statuses in the approved HTTP contract below.
- Invalid cursors and expired revisions produce explicit errors/restart
  instructions, not successful empty responses.
- Store timestamps in UTC and group events into UTC calendar days. Date-span
  boundaries use UTC, independent of browser or developer-machine timezone.
- Initial navigation accepts mutually exclusive `before` or `after` timestamp
  anchors; continuation accepts only `cursor`. These are date-span navigation
  anchors, not strict timestamp filters. See the HTTP contract for boundaries.

#### BACKEND-5: Integration and deterministic data

- Idempotent local development seeds create Books only: a year of mostly completed
  books with reviews, an in-progress book, overlapping reading spans, and
  same-day start/finish.
  Matching uses title/author/started_at, never fixture IDs; existing matches
  are left unchanged. Seeds create no users/admin and no BookEvents; events
  come from `book_events:sync` (supersedes the earlier seeded-events policy).
- Approved direct-browser `rack-cors` policy uses `FRONTEND_ORIGIN`, `headers: :any`,
  GET/POST/PATCH/DELETE/OPTIONS/HEAD, and no credentials; test allowed and
  disallowed origins and Authorization preflight. No Next.js proxy is required.
  Implemented: production requires one exact HTTP(S) origin without path,
  trailing slash, user info, query, fragment or wildcard; invalid values stop
  boot. Development/test default to `http://localhost:3000` when unset.
  CORS permissions never bypass authentication or admin authorization.

#### BACKEND-6: Scheduled incremental BookEvents synchronization

- An externally scheduled rake task selects Books changed by `updated_at`
  since its last successful processing checkpoint and reconciles BookEvents.
  Include newly created books and process all books on the first run.
- Add Books `created_at` and `updated_at`, maintained by Rails, and an index
  on `(updated_at, id)` for deterministic incremental selection.
- `task_checkpoints` stores one row per task name, with a nullable
  `processed_through` watermark separate from attempt start/finish times.
  Advance the watermark only after successful reconciliation and publication,
  not merely because a scheduled attempt began. Event writes, Solid Cache
  revision/pointer writes and successful checkpoint update share one primary
  database transaction. A connection-pool guard fails explicitly if Solid Cache
  is configured on a separate connection. No-op syncs still publish deletions.
- Monitoring fields: last_started_at, last_finished_at, last_succeeded_at,
  status (idle/running/succeeded/failed), books_processed, last_error,
  extensible JSON metadata, and row created_at/updated_at.
- Rake entry point: `bin/rails book_events:sync`, delegating to
  `BookEventSync.call`. Stage 3 implements reconciliation/rank allocation and
  durable attempt monitoring, not a scheduler. Deployment owns invocation infrastructure and must read
  `BOOK_EVENTS_SYNC_INTERVAL_SECONDS`, a positive integer in seconds with
  default `600` (10 minutes), documented in the backend environment template.
  Invalid values must fail explicitly when scheduling is configured, not
  silently revert to the default. The variable controls invocation frequency,
  not the changed-books query window. No background worker is added; the
  current skeleton does not consume the variable or start a scheduler.
  The freshness target beyond invocation frequency remains undecided.
- Stage 3 must handle retries idempotently, preserve existing event identities,
  reconcile changed/removed finish timestamps,
  and expose failures without advancing the successful watermark. Store
  sanitized operational error information, not credentials or book reviews.
- A naive `updated_at > last_finished_at` query can lose edits. Stage 3 must
  define a captured processing bound and inclusive boundary replay; advanced
  coordination of concurrent/uncommitted writes is deferred as low priority
  by the later user decision below. Advancing to wall-clock run completion
  is not a safe checkpoint. Event updates and watermark advancement
  must be atomic; failed-attempt monitoring must survive rollback.
- Hard-deleted books cannot be discovered through Books.updated_at. Retain
  dependent event removal on deletion; publish deletions in new revisions
  without modifying still-cached pinned revisions. Scheduled publication supersedes the earlier
  implication that all event synchronization runs inside each HTTP write.
- Rank allocation uses the approved randomized daily/type occupancy policy.
  Fixtures retain explicit ranks; production seed Books receive ranks at sync,
  not during seeding. First run processes all books up to the captured bound.

### Express/TypeScript rewrite

Approved 2026-12-02. Stack: Node.js 22.13+, 24.x or 26+, Express 5, TypeScript (ESM), Kysely
with `better-sqlite3` (development/test) or `pg` (production), `bcryptjs`,
`cors`, Vitest and supertest. Source lives in `src/server`; tests in
`test/server`. Root scripts include `npm run dev|build|start|check|migrate`.

| Original (Rails) | Replacement |
| --- | --- |
| Active Record models, `db/schema.rb`, migrations | Kysely types (`src/server/db/schema.ts`) and migrations (`src/server/db/migrations`); same tables, constraints and indexes, timestamps stored as UTC (ISO text on SQLite, `timestamptz` on PostgreSQL) |
| `has_secure_password` | bcrypt hash in `users.password_digest` via `bcryptjs` |
| `generates_token_for :api_access` | HMAC-signed token (`src/server/auth.ts`, `src/server/signing.ts`) signed with `SECRET_KEY_BASE`, 12-hour expiry, bound to the bcrypt salt; current `is_admin` is checked per request |
| Solid Cache (`Rails.cache`, login counters) | `cache_entries` table (`src/server/cache.ts`): fixed non-sliding expiry, atomic upsert counter, written in the same transaction as sync |
| `message_verifier` cursor | HMAC-signed cursor with the same private payload (version, revision, direction, boundary) |
| `rack-cors` | `cors` with an exact `FRONTEND_ORIGIN` match, no credentials; disallowed origins receive no CORS headers |
| `trusted_proxies` / `remote_ip` | Express `trust proxy` list from `TRUSTED_PROXY_CIDRS`; invalid entries fail boot |
| `bin/rails admin:provision` | `npm run admin:provision` (PostgreSQL table lock / SQLite single-writer transaction) |
| `bin/rails book_events:sync` | `npm run book-events:sync` |
| `bin/rails book_events:refresh_cache` | `npm run book-events:refresh-cache` |
| `bin/rails db:migrate` / `db:seed` | `npm run migrate` / `npm run db:seed` (migrations use `DATABASE_URL_UNPOOLED` when set) |
| `RAILS_MASTER_KEY`, `RAILS_MAX_THREADS` | `SECRET_KEY_BASE` (required in production), `DB_POOL_MAX` |
| Minitest | Vitest + supertest; `TEST_DATABASE_URL` selects a disposable PostgreSQL database |

Preserved without change: all routes, response and error schemas, validation
rules (including the 400/422 distinction), 30-day UTC spans, 24-hour pinned
revisions with 410 recovery, randomized rank policy, incremental sync with
captured bound and checkpoint, 10 logins/IP/3 minutes with `Retry-After: 180`,
Books-only idempotent seeds and public event detail. Sample seeds now live in
`src/server/seeds/books.ts` instead of `db/seeds/books.yml`.

Known differences: the Rails `/up` health response is a plain `OK` body;
unknown routes return a JSON 404 `not_found`; token and cursor strings are
not compatible with the Rails implementation (existing tokens and cursors
require re-login/restart). Unused Rails-only components (Active Job, Solid
Queue/Cable, Thruster, Brakeman, RuboCop) have no equivalent.

### Environment baseline

Historical Rails baseline (superseded by the rewrite above): Rails 8.1.4 in
the former Gemfile, Ruby 3.4.11 in the former `.ruby-version`, API-only
scaffold initially containing only `/up`. Stage 2 added structural
User/Book/BookEvent models and explicit HTTP 501 product routes.
bcrypt is installed for password structure; `rack-cors` remains commented out.
Local API port is 3001. BE-AUTH login, admin provisioning, book authorization,
book CRUD and public timeline pagination are implemented.

The former Rails database configuration used SQLite for
development/test and a single production Postgres database from `DATABASE_URL`
with prepared statements/advisory locks disabled and `idle_timeout: 60`.
Solid Cache used the primary database; Solid Queue/Cable were removed.
These are completed foundation facts, not unfinished implementation tasks.
Neon and live deployment remain unverified.

Current root checks: `npm run check` (client/server typechecks, ESLint,
tests and builds) and `npm run build`. Historical Rails
checks were `bin/rails test`, `bin/rails zeitwerk:check`, `bin/rubocop` and `bin/brakeman`. Preserve historical container commands in
[TASKS](TASKS.md#backend-tasks); Stage 2 checks and exact expected failures are recorded there.

### Acceptance coverage

The following is required final coverage, not a claim that all cases already
exist or pass. TASKS distinguishes the expected-red baseline from remaining
Stage 3 tests.

- BACKEND-1/2: model and request tests cover the opaque ownership placeholder, nullable
  completion/rating/review fields, rating bounds, admin-only book/review writes,
  valid/invalid login, missing/malformed/tampered/expired tokens,
  password-change revocation, current-role authorization, and rate limiting.
- BACKEND-3/4: integration tests prove deterministic ranks, paired events
  across spans, complete dates, empty spans, no missing/duplicate events,
  valid bounds, mutation isolation, and explicit revision expiry/restart.
- BACKEND-5: seeds run twice without duplicates and CORS preflight is correct.
- Full Rails tests, autoloading, lint, and security checks pass; disposable
  Postgres checks prove migrations, `select 1`, and cache round-trip.
- Local manual API checks cover login, authorized CRUD, rejected unauthorized
  writes, and revision-pinned pagination. No expected-red final acceptance.

### Approved policies and remaining dependencies

- Existing access is retained: public timeline, admin-only book
  detail/list. Broader public detail remains an unapproved scope change.
- Unique usernames, one-time environment-driven admin provisioning, and the
  login rate-limit policy are approved; ordinary-user workflows remain out of scope.
  Provisioning serializes the initial-admin check/create transaction: a
  PostgreSQL table lock or SQLite write lock is acquired before checking,
  including when Users is empty. Concurrent calls cannot provision two admins.
- Thirty-day spans, immutable cache revisions retained up to 24 hours,
  early eviction with explicit 410 recovery, and direct-browser CORS access
  are approved. Detailed contracts below are canonical.
- No quantitative performance/freshness target beyond the configured sync
  interval is approved. Do not invent one during implementation.
- Advanced concurrent-write/overlap coordination is deferred; preserve the
  documented race risk rather than claim it solved.

Rank assignment/reuse is now owned by backend sync under the approved
randomized policy above, superseding the earlier frontend deferral.
Frontend layout still resolves collisions deterministically from stored ranks.

Stage 2 architecture, skeletons, deterministic fixtures and expected-red
integration baseline were accepted on 2026-10-24. Stage 3 is authorized.
The user selected BE-BOOK, the remaining model layer, and BE-AUTH; their model,
token, provisioning, login, authorization and rate-limit checks pass.
Other implementation tasks still require user selection from TASKS.

### Approved changes and resources

Chronological history follows; later decisions supersede earlier open questions.
The approved contracts above and below describe current requirements.

- 2026-10-24: Separate BACKEND lifecycle; preserve completed foundation.
- 2026-10-24: Adopt shared rank/revision and date-range layout requirements;
  no approval for Stage 2 or detailed implementation is implied.
- 2026-10-24: User selected Books (embedded rating/review, timestamps),
  persisted BookEvents (`START`/`FINISH`), and Users (`is_admin`, protected
  passwords). These replace the former separate Admin/Review model plan.
  Rank and ownership conflicts are explicit blockers, not resolved defaults.
- 2026-10-24: Add Books `user_id`; limit account functionality to admin.
  Confirm rank 1..12 inclusive, nullable completion/rating/review, all writes
  (including rating/review) admin-only, and UTC storage with club-timezone
  grouping. Rank assignment and the timezone identifier are not yet agreed.
- 2026-10-24: UTC is also the calendar-day grouping timezone. Defer rank
  assignment/reuse to frontend implementation; retain inclusive 1..12 bounds
  and remove algorithm selection from backend Stage 1 blockers.
- 2026-10-24: User approved BACKEND Stage 2 and confirmed nullable string
  `user_id` with no association/ownership implementation. This supersedes
  the previously approved user foreign key.
- [Rails Guides](https://guides.rubyonrails.org/),
  [API-only guide](https://guides.rubyonrails.org/api_app.html),
  [Active Record](https://guides.rubyonrails.org/active_record_basics.html).

### Stage 2 architecture and contracts

Authorization: user approved BACKEND Stage 2 on 2026-10-24 and confirmed
`user_id` as a nullable string placeholder with no association. This supersedes
the earlier foreign-key/username-label requirement. FRONTEND and DEPLOY do
not advance. Stage 2 was subsequently accepted and Stage 3 authorized on
2026-10-24. Model validations, BE-AUTH, book CRUD and Books-only staging seeds
are implemented. Sync event reconciliation/ranks/checkpoints, public timeline
pagination, explicit cache publication and sync publication integration are
implemented; CORS remains outstanding.

#### Structural schema

- Rails conventional `users`, `books`, `book_events` tables, integer primary
  keys (Rails bigint identities on Postgres), no separate Review/Admin table.
- Users: non-null username/password_digest/is_admin, unique username index,
  `is_admin` default false. bcrypt through `has_secure_password`; password is
  virtual and never serialized. Only admin provisioning is in scope.
- Books: nullable string `user_id`; non-null string title/author and datetime
  started_at; nullable datetime finished_at, integer rating, string review.
  Database checks: finished_at >= started_at when present; rating 1..5 when
  present. Index started_at. No user association, automatic reader, or owner
  authorization.
- BookEvents: non-null book foreign key, string type, datetime date and integer
  start_rank. Unique `(book_id, type)`; indexes for chronological queries.
  Checks: type START/FINISH, rank 1..12 inclusive. Disable Rails STI for type.
  Book has_many events, deleted transactionally with the book.
- UTC timestamps/day boundaries. No rank default or cycling; sync generates
  ranks under the approved random daily/type occupancy policy. No
  ordinary-user management is introduced by the skeleton.

#### Components and data flow

- `User`: bcrypt password protection, required/unique username, boolean admin
  flag, and 12-hour password-salt-bound api_access tokens.
- `AdminProvisioning.call` and `admin:provision`: explicit initial creation from
  environment; reject missing settings, existing admin or occupied username.
  Reruns fail rather than overwrite a password or promote an existing account.
- `Book`, `BookEvent`: associations/database shape and model validations exist.
  BookEvent requires an existing book, START/FINISH type, unique book/type,
  valid date and integer rank 1..12. Book mutations and serialization are
  implemented in the controller. BookEventSync owns event reconciliation and
  ranks; model callbacks do not allocate ranks or reconcile events.
- `SessionsController#create`: implemented admin credential validation and
  token response with Cache-Control no-store, no cookie session, shared
  Solid Cache attempt counter and explicit 429 response.
- `ApplicationController#require_admin`: verifies the bearer token and current
  persisted role for every book route. Invalid credentials return 401;
  authenticated non-admins return 403.
- `BooksController`: admin guard and index/show/create/update/destroy implemented;
  index returns all books in ascending ID order, sharing conditional review
  serialization with detail/write responses. Writes include optional rating/review.
  Update reconciles existing event dates/removes cleared FINISH events within
  the Book transaction; delete cascades atomically. Neither creates new events.
  No ownership lookup.
- `BookEventsController#index` delegates cursor/before/after to Timeline::Page,
  rejects duplicate query parameters and maps Timeline::Error to JSON errors.
  Timeline::Page owns signed cursor verification, full-day UTC spans, pinned
  revision/bounds, direction and explicit errors. Timeline::Refresh builds
  one joined BookEvent/Book SQL result, serializes selected fields only, writes
  an immutable revision, then publishes the current pointer. Cache writes
  must succeed; failure raises without replacing the prior pointer.
- `StagingSeeds.load!`: implemented Books-only idempotent loader from
  `db/seeds/books.yml`, validated in one transaction. Deterministic BookEvents
  exist only as test fixtures. No admin secrets, users or events in seeds.
- `TaskCheckpoint` and `BookEventSync.call`: scheduled incremental projection
  boundary described in BACKEND-6. The new table is operational state, not a
  fourth user-facing resource; no management endpoint is added.
  TaskCheckpoint validates required/unique name, defined status, nonnegative
  integer books_processed and non-null metadata. No transition/watermark
  automation is added by those validations. BookEventSync captures a run-start
  upper bound, selects updated_at inclusively from the prior watermark through
  that bound, and orders by updated_at/id. Event writes and watermark commit
  together; failure rolls back and records only the exception class in a
  separate failed-attempt update, then logs and re-raises.
- Rank assignment is implemented by backend sync; both events inherit the
  stable book rank. Sync calls Timeline::Refresh using Solid Cache inside its
  event/checkpoint transaction. The explicit refresh task remains independently
  available and never advances the sync checkpoint.

#### HTTP contract

Existing access policies are preserved, not broadened: timeline public,
all `/books` routes admin-authenticated. Revisit public detail only by explicit
approval. Browser/proxy choice does not change these API permissions.

| Request | Intended successful response |
| --- | --- |
| `POST /login` with username/password | 200, `{ "token": "..." }` |
| `GET /books` | 200, `{ "books": [...] }` |
| `GET /books/:id` | 200, `{ "book": {...} }` |
| `POST /books` with `{ "book": {...} }` | 201, `{ "book": {...} }` |
| `PATCH /books/:id` with `{ "book": {...} }` | 200, `{ "book": {...} }` |
| `DELETE /books/:id` | 204, empty body |
| `GET /book-events` with optional before, after, or cursor | 200, timeline envelope below |
| `GET /book-event/:id` | 200, `{ "book_event": {...} }`, public event detail |

Event detail uses the BookEvent ID, not the Book ID, and returns current
persisted event data with the same joined fields as a timeline event, including
rating and completed-book review (null for unfinished Books). It does not read
or update timeline snapshots and takes no revision/cursor parameter. A deleted
or missing event returns 404 `{ "error": { "code": "not_found", "message":
"Book event not found" } }`. Public event detail does not change admin-only
access to `/books/:id`.

Books serialize id, opaque user_id, title, author, started_at, finished_at.
Completed books additionally expose rating/review (possibly null); unfinished
books omit those two fields from reads. Writes permit them regardless of
completion. No credential data is ever included.
Writes require a nonempty `book` object. Only user_id, title, author, started_at,
finished_at, rating and review are permitted; IDs and other fields are ignored.
Values must be strings or null, with numbers also accepted for rating.
Malformed object/value shapes return 400 invalid_parameters; model validation
failures return 422 validation_failed with a nonempty message. Missing book IDs
return 404 not_found. PATCH preserves omitted fields.

Errors use `{ "error": { "code": "...", "message": "..." } }`:
401 unauthorized, 403 forbidden for authenticated non-admin, 404 not_found,
422 validation_failed, 400 invalid_parameters/invalid_timestamp/invalid_cursor,
410 revision_expired, 429 rate_limited.
Book CRUD implements 400/404/422, BE-AUTH implements 401/403 and login 429;
timeline implements 400 invalid_parameters/invalid_timestamp/invalid_cursor
and 410 revision_expired. No product controller action remains a 501 stub.

##### Timeline query parameters

Accepted 2026-10-24: use `before`, `after`, and opaque cursor pagination while
preserving complete UTC days per page.

| Parameter | Meaning |
| --- | --- |
| `after` | Initial ISO 8601 timestamp anchor; navigate toward newer UTC days |
| `before` | Initial ISO 8601 timestamp anchor; navigate toward older UTC days |
| `cursor` | Opaque server-issued continuation, preserving direction, span position, and revision |

- Supply at most one of these parameters. Reject before+after or cursor with
  either anchor using 400 `invalid_parameters`. Empty/duplicate parameter
  values are invalid, not an instruction to use defaults.
- Anchors require a full timestamp with explicit `Z` or timezone offset;
  normalize to UTC before identifying its calendar day. Invalid timestamps
  return 400 `invalid_timestamp`. Encode a positive offset's `+` as `%2B`.
- Both anchors include their entire UTC calendar day: `after` starts a span
  at that day and extends forward; `before` ends a span at that day and extends
  backward. Events earlier/later than the timestamp within the anchor day are
  included deliberately. No date is partially loaded.
- With no parameters, start at the earliest event date and navigate forward.
  Clip spans to the revision's timeline bounds. An after anchor beyond the
  latest date, or before anchor earlier than the earliest date, returns empty
  events, null span, and null next_cursor, retaining nonempty revision bounds.
  Anchors on the opposite outer side clip to the nearest timeline boundary.
- Within every response, events remain in ascending stable order, even when
  browsing backward. A backward continuation selects the immediately preceding
  date span, so the frontend prepends it. Forward continuation appends.
- `next_cursor` continues in the original direction; null means exhausted.
  Do not add a redundant `has_more`. Empty nonterminal spans still advance.
- Cursor contents are private and signed: version, pinned revision, direction
  and next UTC date-span boundary. Timestamp alone is never an event cursor.
  Complete-day boundaries plus deterministic `(timestamp, type priority,
  start_rank, book_id, id)` ordering preserve all same-timestamp events.
- A malformed/tampered cursor returns 400 `invalid_cursor`; an unavailable
  pinned revision returns 410 `revision_expired`. Restart explicitly from an
  initial anchor or default request; never silently mix revisions.

```http
GET /book-events?after=2026-01-01T12:00:00Z
GET /book-events?before=2026-04-01T12:00:00Z
GET /book-events?cursor=<opaque-token>
```

The examples anchor on January 1 or April 1 respectively and include that
entire UTC day, not just events strictly after/before noon. Each page covers
30 consecutive UTC dates, clipped at timeline bounds; there is no event-count
limit that could split a day. Approved 2026-10-24.

Timeline response shape:

```json
{
  "revision": "opaque-revision",
  "bounds": { "first_date": "2026-01-01", "last_date": "2026-04-01" },
  "span": { "from": "2026-01-01", "through": "2026-01-30" },
  "events": [
    {
      "id": 1, "book_id": 1, "type": "START",
      "date": "2026-01-01T12:00:00Z", "start_rank": 1,
      "user_id": null, "title": "Example", "author": "Example author", "rating": 5,
      "review": "A thoughtful read."
    }
  ],
  "next_cursor": "opaque-signed-cursor"
}
```

Each event joins its Book for title, author, user_id, nullable rating and review.
The `review` key is always present; unfinished Books return null so an
unfinished review remains hidden, while completed Books return the stored value
or null. Timeline cache keys use a new version namespace for this payload shape;
pre-change pinned cursors may return 410 and require restarting pagination.
No User join/account fields are exposed. No `reader` field is promised while
its source is unresolved. FINISH is the API
type; FINISHED remains a display term. Stable event order is timestamp, explicit
type priority FINISH before START, rank, then book_id/id to resolve reused ranks.
Each span includes all timestamps on its UTC dates, never splitting a day.
Empty timeline: null bounds values, null span, empty events, null next_cursor.
Nonterminal empty spans retain a cursor.

Approved 2026-10-24: initial admin provisioning is a one-time initialization
rake task reading `ADMIN_USERNAME` and `ADMIN_PASSWORD` from the environment.
It hashes the password and grants the admin role; missing settings fail
explicitly. This is an explicit task invocation, not a per-request operation
or automatic password overwrite on every app start. Password rotation is a
separate, not-yet-defined administrative operation.
Implemented command: `bin/rails admin:provision` after migrations. If any admin
already exists or the configured username is occupied, fail without changing
accounts. No silent idempotent success or automatic role promotion.

Approved login rate limit: 10 attempts per IP per 3 minutes, responding with
429 `rate_limited` and Retry-After seconds. Count attempts regardless of
credential success; use a shared store and trusted proxy/IP configuration.
No user-management endpoints are added.

Implemented using SolidCache::Store directly in every environment, independent
of the general Rails.cache setting. Counters expire three minutes after the
first attempt; later increments do not extend that window. Return conservative
Retry-After 180 seconds on rejection. Cache errors or invalid counter results
raise rather than disable the limit. TRUSTED_PROXY_CIDRS is an explicit
comma-separated IP/CIDR list, empty by default; invalid entries fail boot.
Use forwarded client IPs only when the direct peer is trusted, otherwise use
the direct peer IP. Deployment must verify actual proxy ranges and ingress
header sanitation; no platform range is assumed.

Approved 2026-10-24: immutable serialized revisions in Rails.cache, with
24-hour maximum retention from publication (not sliding on reads). Eviction
may end availability earlier. Unavailable revisions return 410 revision_expired
and require an explicit initial request; do not silently switch to live data.
Old cursors retain their original payloads after new revisions are published.
No additional SQL snapshot table is required. Development and production use
Solid Cache for cross-process refresh visibility. Revision payloads also carry
publication time, enforcing a fixed 24-hour maximum even if store expiry is
delayed. A single joined query captures event/book values consistently.

Add `bin/rails book_events:refresh_cache`, delegating to `Timeline::Refresh.call`.
It builds and publishes a new revision from committed Books/BookEvents even
when the normal current revision has not expired. It does not globally clear
Rails.cache, invalidate still-available pinned revisions, or advance the
incremental sync checkpoint. It refreshes the cached projection, not a substitute
for synchronizing missing events. Failure must surface and leave the prior
current revision usable. Implemented: snapshot cache write precedes current
pointer publication, both checked for success. Reads never extend retention.

Book edits are rare: PATCH updates existing associated events by book_id,
preserving identities for types that remain. DELETE removes the Book and its
existing BookEvents atomically. Removing finished_at removes the FINISH event;
adding a finish reuses the persisted START rank when sync creates its event.
Scheduled sync remains responsible for incremental creation/reconciliation.
Existing cached revisions remain immutable; a scheduled publication or explicit
refresh exposes edits/deletions to new timeline requests.

Advanced concurrent-write/overlap design is deferred as low priority by user
decision, not claimed solved or tested. Keep idempotent boundary replay, failure
rollback and successful-checkpoint semantics; Stage 3 must document remaining
race risk and avoid claiming timestamp selection alone guarantees no lost
updates. Do not add a writer/reader coordination subsystem in this stage.

Approved API access: browser calls Rails directly. Allow only configured
FRONTEND_ORIGIN via CORS, allow the Authorization header, and do not enable
credentialed cookie requests. Rails still enforces admin permissions independently
of CORS. No Next.js forwarding proxy is needed.

#### Stage 2 acceptance and expected-red coverage

Migrations/fixtures must load on a disposable test DB; password digests are
hashed, table checks/associations/STI mapping pass structural tests, `/up`
continues to pass, autoload/lint/security gates work.
Executable API tests assert intended authentication/CRUD/serialization and
complete-date pagination, including cross-span pairs, dense dates, empty
spans, terminal response, invalid cursor, and explicit seed-loader behavior.
They fail against 501/unimplemented stubs, not broken routing or discovery.
Exact counts and commands belong in TASKS. Uncovered Stage 3 auth/revision/CORS
cases remain listed; no expected-red exception applies to final completion.

## Frontend specification

The current UI follows the [bot integration contract](#current-bot-integration-contract)
for routes, field visibility and admin actions; the historical layout work follows.

### Scope and ownership

Subproject ID: **FRONTEND**. Give bookclub members one shared timeline of
every reading record, conveying reading duration visually.
[Roadmap](ROADMAP.md#frontend-roadmap) and [tasks](TASKS.md#frontend-tasks) track its independent Stage 1
restart. [Deployment](SPEC.md#deployment-specification) follows completion of both apps.

The accepted [shared timeline layout](SPEC.md#reading-event-timeline-layout-plan)
is the canonical layout reference. It replaces the proportional bottom-to-top
gap formula, pixels-per-day slider, and event-count pagination; no slider is
planned. [Backend SPEC](SPEC.md#backend-specification) owns the shared API contract.

### Requirements

#### FRONTEND-0: Application routes and API integration

- Use a React SPA in `src/client/`, consuming the Express API in `src/server/`;
  Express serves the production build.
- Provide the following routes. The placeholder `[id]` denotes a route parameter.
  In `/timeline/<id>`, `<id>` is a BookEvent ID. In admin book routes it is
  a Book ID.

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/timeline` | Book timeline displaying BookEvents |
| `/timeline/<id>` | Public details from a specific BookEvent |
| `/admin` | Select books to edit or delete, or navigate to add a book |
| `/admin/book/<id>` | Edit a book |
| `/admin/book/add` | Add a book |

- Keep the literal `add` route distinct from the dynamic book-ID route.
- The admin area is intentionally unlinked from public-page navigation and
  reached by direct URL. An unauthenticated admin visitor is prompted to log
  in at `/admin`; no additional login route is required. Redirects from
  signed-out or expired-session add/edit routes replace the protected history
  entry so Back can reach the preceding page without looping.
- All non-landing pages use a shared header that links home with the landing
  page's Bookfall wordmark and falling-book icon. The timeline header shows
  the STARTED/FINISHED legend in place of the timeline link. Other non-landing
  pages retain the timeline navigation link. No page renders a shared footer.
- The standalone landing page has no site header. A centered intro panel links
  to the timeline, using the reference project's centered, outlined-panel
  layout. Its Bookfall title and short introduction sit above an
  "Explore the timeline" link. Multiple transparent copies of the falling-book
  icon move down in fixed lanes behind the panel in three depth layers with
  different speeds, sizes, and opacities. The decorative background is hidden
  when the operating system requests reduced motion. Background art does not
  intercept input. No backend access policy changes are implied.

#### FRONTEND-1: Timeline content

- Render all club book records, with START and FINISHED labels paired by
  book identity. In-progress books render START only.
- Use muted amber for START and muted green for FINISHED in the legend and
  event labels. Keep dots and borders slightly translucent in both themes,
  with higher-opacity text for readability.
- Open at the current UTC month and display dates newest first. Older records
  load when scrolling down; newer records remain available above.
- Preserve the reader, UTC date, and `Title by Author` label content. Show the
  date on its own line and truncate the reader independently at narrow widths
  so the full date remains visible. Month-and-year headings mark each month;
  horizontal rules, individual day lines, and a separate date axis are not
  rendered.
- `/timeline/<id>` identifies a BookEvent by its event ID and displays only
  information available from the public `GET /book-events` event payload.
  It must not use the event ID as a Book ID.
- START labels are non-interactive; FINISHED labels link to event details.
  Public views use event identity, book identity, type, date, rank, reader,
  title, author and optional rating. Finished details display review text and
  format when present. The current public detail API omits reviews from START
  events, including for completed books.
  `GET /books/:id` remains admin-only.
- Direct navigation uses the public `GET /book-event/:id` endpoint.

#### FRONTEND-2: Calendar-row geometry

- Every calendar day occupies a row, including empty days. The base row is
  one label height for empty or single-type dates, two for both event types.
  FINISHED occupies the region above START; stacking grows the affected
  region by one label height per extra stacked label.
- Empty days have uniform height. This is not an exact proportional gap
  between label edges: event density and collisions can increase row height.
- Leave a 16px connector gap after each day and between the FINISHED and
  START regions on mixed-type days, so one-day and same-day connections
  remain visible.
- Use column counts `{4, 6, 8, 12}`. Cards are up to 140px wide by 76px tall
  below a 768px timeline width, and up to 152px wide by 84px tall at and
  above it. Reduce widths as needed to fit at least four columns. Select the largest
  `N` satisfying `N * column_width + label_width <= viewport_width`.
  Half-label gutters surround the columns; center remaining width in margins.
- Resolve label dimensions, gaps, padding, long-text handling, supported
  minimum viewport, and behavior when four columns do not fit before Stage 2.
  No horizontal overflow is an acceptance requirement, not a reason to
  silently add an unapproved column count.

#### FRONTEND-3: Deterministic collision resolution

- Rank assignment/reuse for values 1..12 is owned by backend sync under the
  approved randomized UTC day/type occupancy policy in [Backend SPEC](SPEC.md#backend-specification).
  Both events retain their shared rank, including date edits and completion
  added later. Frontend handles overflow/collisions; refine equal-rank tie order
  during frontend design. This supersedes the earlier assignment deferral.
- Both events inherit `start_rank`; their base column is `start_rank % N`,
  even across date spans. Reserve label rectangles, not full reading spans.
- Resolve each date/type region as a pure function of its events and `N`,
  ordered by ascending `start_rank`. Resolve collisions for either type.
- Stack colliding labels vertically in their base column without a fixed stack
  limit, keeping each reading's START and FINISHED labels aligned.
- Different types can share a column on one day. Different dates occupy
  different rows and cannot collide.
- Resizing recalculates placement deterministically for the same revision.
  Require nonintersecting rectangles and all label edges within the viewport.
- Neutral dotted reading lines extend upward from START and downward from FINISHED,
  behind the cards. Hide these decorative lines below 640px viewport width;
  show them at 640px and above. Pair by book identity, using actual rendered positions
  including stacked rows and month headings. Reads lasting at most
  14 elapsed days connect seamlessly, including exactly 14 days; longer reads
  have separate fading tails. Unloaded counterparts also use fading tails
  until both events are available. Recalculate after pagination and resizing.

#### FRONTEND-4: Continuous loading and revision recovery

- Fetch contiguous date spans from `GET /book-events` in both directions.
  Older spans appear below newer spans; continue through empty spans until
  terminal pagination. Initial requests on either side of the current UTC
  month must have the same revision.
- When the initial event pages are distant from the current month, expose the
  intervening empty days in batches of at most 30 per direction. Keep the
  event pages and their continuation cursors until the gap reaches them.
- Use backend bounds to represent the timeline's date extent, including
  empty spans. Exact scroll sizing for not-yet-loaded dates must account
  for unknown collision-expanded heights; resolve estimation/anchoring design
  before implementing, rather than claiming bounds alone give exact height.
- A complete loaded date never receives later events within the same revision.
  Its height is independent of neighboring spans. When newer spans are
  prepended visually, preserve the current scroll position.
- Never combine revisions. On expiry, perform an explicit, coherent restart;
  loading, errors, retry, empty timeline, and restart UX must be agreed.

#### FRONTEND-5: Authentication and accessibility

- If consuming protected endpoints, send the backend bearer token, hold it
  only in memory, and discard it on logout; no localStorage/cookie storage.
- Use same-origin API paths in production. Vite proxies those paths to Express
  during development; retain the backend's explicit CORS policy for other clients.
- Define keyboard/screen-reader access, reading order, focus preservation,
  responsive support, and measurable performance targets during Stage 1.
- Additional accounts/roles are not planned. Admin book management is now
  explicitly in scope under FRONTEND-6, including rating and review fields.
  The backend permits admin writes to both fields.

#### FRONTEND-6: Admin book management

- Require admin authentication for book listing, creation, editing, and
  deletion. The backend remains the authorization authority; hiding controls
  alone is insufficient.
- `/admin` consumes `GET /books`, provides navigation to the add/edit routes,
  and allows deletion through `DELETE /books/:id`.
- `/admin/book/<id>` loads `GET /books/:id` and saves changes through
  `PATCH /books/:id`.
- `/admin/book/add` creates a book through `POST /books`.
- Authenticate through `POST /login` using the memory-only bearer-token
  lifecycle in FRONTEND-5. Keep admin entry unlinked from public navigation;
  offer login at `/admin` for unauthenticated direct visits.
- Edit title, author, reader placeholder (`user_id`), start and finish dates,
  rating and review. Only admins may edit rating and review; the current
  public FINISH detail API also returns reviews for completed books.
- On edit, omit untouched rating and review fields from PATCH, including when
  the API does not expose their stored values. Send `null` for a field the admin
  explicitly clears.
- The date inputs use UTC calendar days. Preserve timestamps for unchanged
  dates. When a finish day newly matches the start day, use the start
  timestamp rather than a midnight value that could precede it.
- Define delete confirmation, post-save navigation,
  validation feedback, and expired-session behavior before implementation.

#### FRONTEND-7: Visual design direction

- Base the frontend's visual design on the user's reference project,
  `miss-micros-magick-wheel`, especially its `app/globals.css`,
  `app/layout.tsx`, and `app/page.tsx`. Adapt the design to Bookfall's
  reading timeline and admin tasks; do not reproduce wheel-specific branding
  or let decorative effects interfere with timeline readability.
- Match the reference landing page's centered introduction panel and decorative
  background treatment without copying its wheel-specific content.
- Use the reference's dark, near-black background (`#0b0e14`), darker panel
  surface (`#050a0f`), off-white primary text and borders (`#f5f5f5`), and
  muted slate accents (`#1f2937`, `#9ca3af`) as the design basis. The visual
  system may expand to include light and dark modes; alternate themes should
  retain the same recognizable palette relationships and panel treatment.
- Use a clean monospace-led typographic style with practical system fallbacks;
  do not assume the reference machine's `"SF Mono Regular"` font is installed.
- Favor clear, rounded, outlined panels and restrained book-themed imagery.
  Keep timeline labels and reading information visually dominant, with
  decoration secondary.
- Honor `prefers-reduced-motion`; decorative motion must not be required to
  understand or use any page. Maintain readable contrast, responsive layout,
  and visible keyboard focus across the public and admin routes.

### Environment baseline

The [root package manifest](../package.json) uses Vite, React/React DOM
19.3.0, React Router 7, TypeScript and ESLint. Node.js 22.13+, 24.x or 26+ is required. Vite serves local
development on port 3000 and proxies the Express API on port 3001. Express
serves the production build.

Available validation from the root: `npm run test:client`, `npm run lint`,
`npm run typecheck` and `npm run build`. Browser acceptance remains necessary.

Historical foundation audit: zero production advisories; five high-severity
development lint dependency advisories. These are old results, not current
audit evidence; review compatible remediation before expanding dependencies.

### Acceptance coverage

- FRONTEND-0: route checks verify all six pages, BookEvent-ID detail lookup,
  Book-ID admin navigation, unlinked admin entry, and literal `add` routing.
- FRONTEND-1: component/browser checks verify content, in-progress books,
  cross-span pairs, non-interactive START labels, FINISHED event navigation,
  review display, and that public views do not call admin-only book routes.
- FRONTEND-2/3: geometry tests at all four column counts and immediately
  below thresholds; empty/single/both-type days; dense same-type collisions,
  occupied neighbors, stacked edge columns, long labels, narrow screens, and resize.
  Measure rectangles for no overlap and no horizontal overflow.
- FRONTEND-4: executable integration tests prove complete date loading,
  empty-span advancement, terminal behavior, stable loaded-span heights,
  coherent revision switches, visible recovery errors, and scroll anchoring.
- FRONTEND-5: test agreed auth lifecycle, accessibility, and environment access.
- FRONTEND-6: integration/browser checks verify authorized listing, add,
  edit and delete, rejected unauthorized operations, visible API failures,
  all agreed editable fields including rating/review, and the agreed form and
  session behavior.
- FRONTEND-7: browser review checks the reference-based visual identity in
  supported light/dark modes, monospace-led type, panel treatment, book-themed
  restraint, responsive layouts, focus visibility, contrast, and reduced-motion
  behavior across representative public and admin pages.
- Lint/build and the future unit/integration gate pass. Verify seeded
  end-to-end behavior in a real browser, not HTTP response alone.

### Open Stage 1 decisions

- Concrete geometry, text overflow and minimum-viewport behavior.
- Date label wording, date formatting/calendar conventions and initial scroll
  direction/position; exact UX for empty/loading/error/restart states.
- UTC storage and UTC calendar-day grouping are confirmed backend constraints;
  display formatting must not silently move events to browser-local days.
- Direct lookup of a BookEvent ID through date-paginated timeline data.
- Admin delete confirmation, post-save navigation, validation feedback and
  expired-session behavior.
- Accessibility/browser support, performance budgets, unloaded-range sizing,
  and API access approach shared with BACKEND.

### Approved changes and resources

- 2026-10-24: Separate FRONTEND lifecycle; adopt shared calendar-row layout,
  base rank columns, spill/stack resolution, revision-pinned date ranges.
  No Stage 2 or implementation approval implied.
- 2026-10-24: Own the deferred 1..12 rank assignment/reuse decision during
  frontend implementation. UTC defines timeline days. No stage advance implied.
- 2026-10-25: User specified Next.js/React consuming the backend API and the
  six landing, timeline, book-detail, and admin routes above. Admin book CRUD
  UI is in scope. Detail access and remaining Stage 1 decisions are unresolved;
  no Stage 2 or implementation approval implied.
- 2026-10-25: User clarified that `/timeline/<id>` uses a BookEvent ID and
  public details come from the event payload; book/review endpoints remain
  private and review is not public. Admin entry is unlinked and reached by
  direct URL; rating/review are editable in admin forms. Direct event-ID
  lookup through paginated timeline data remains a Stage 2 design item.
- 2026-12-02: User requested non-interactive START labels and public review
  text for FINISHED details, superseding the earlier review-display exclusion.
- 2026-12-02: User requested vertically aligned START and FINISHED labels;
  stack same-column collisions instead of spilling them horizontally.
- 2026-10-25: User selected `miss-micros-magick-wheel` as the frontend visual
  design reference. FRONTEND-7 records its dark palette, monospace-led type,
  rounded outlined panels, restrained book imagery, responsive/accessibility
  requirements, and adaptation rather than wheel-specific copying.
- 2026-10-25: User clarified that light and dark modes may be supported; the
  reference styling remains the visual basis rather than a dark-only mandate.
- [Vite documentation](https://vite.dev/guide/), [React Learn](https://react.dev/learn).

## Reading event timeline layout plan

### Authority and ownership

Accepted 2026-10-24 as the replacement for the proportional-gap/slider design.
This is the shared layout reference, not a competing project specification.
[Backend SPEC](SPEC.md#backend-specification) owns data/API requirements;
[Frontend SPEC](SPEC.md#frontend-specification) owns rendering requirements. Their ROADMAP
and TASKS documents track separate lifecycles. [Deployment](SPEC.md#deployment-specification) follows
completion of both subprojects.

Schema refinement, 2026-10-24: the user selected persisted BookEvents with
timestamp `date`, stored type `FINISH`, and `start_rank` 1 through 12 inclusive,
plus Books timestamps and Users. The later Stage 2 clarification makes
`user_id` a nullable string placeholder without a user association or ownership
behavior. Non-admin account functionality is out of scope; the reader-label
source remains deferred. See [Backend SPEC](SPEC.md#backend-specification).
The bounded rank supersedes the earlier unbounded dense rank.
Approved 2026-10-24: backend sync randomly selects an unused rank in 1..12
across STARTs on the UTC start day and FINISHes on the UTC finish day.
If none is unused across both groups, randomly choose among ranks with the
lowest combined event count. For unfinished books, consider only STARTs.
Reuse the existing START rank (otherwise FINISH rank) for both events, even
after date edits or adding completion. No cycling or automatic reshuffle.
Frontend stacking handles overflow; equal-rank tie order remains to refine.
Timestamps are stored in UTC and calendar-day grouping also uses UTC.
Earlier rank assumptions do not override this approved allocation policy.

### Problem and approach

Design a technology-independent, paginated timeline with fixed-size labels,
proportional date spacing, and no horizontal overflow. Each book's START and
FINISHED events must share a column, even across page boundaries. Other books
may reuse that column wherever their labels do not overlap; the intervening
reading span is not reserved. A book without an end date has only a START
event. Layout revisions may move books, but must move both events together.

Publish shared, versioned event data and book ranks before pagination.
The frontend computes base columns and resolves actual event-label rectangles,
not the full reading span. Return the book's rank and revision with each event.
Pagination must refer to one consistent data and rank version; there is no
server-side column allocator.

### Evaluated alternatives

#### Modulo-based frontend column assignment (evaluated)

Proposal: server stores a dense `start_rank` per book (ordered by
`start_date`); frontend computes `column = start_rank % N` for its current
column count `N`.

Holds: alignment is automatic because both events use the same book rank.
START labels are collision-free up to capacity, since ranks `i` and `i+N`
have `N-1` starts between them. Rank is independent of `N`, so resizing needs
no server call.

Fails: FINISHED labels. Finish order is independent of start order, so two
books with ranks congruent mod `N` can finish on the same or adjacent dates and
overlap. A FINISHED label can also overlap a START label in the same column.
No single per-book key can satisfy two independent label intervals for every
`N`. Backdated inserts shift all ranks, so revision pinning is still required.

Selected direction (user decision): hybrid. Server assigns `start_rank` and
a revision; frontend computes `start_rank % N` and resolves same-date/type
collisions locally. Rejected alternative: server-side allocation for a
fixed breakpoint set of column counts, which guarantees non-overlap but
requires an allocator over both label intervals.

### Decisions made

The 2026-12-02 alignment decision supersedes the horizontal-spill portions of
this historical plan: colliding labels now stack in their shared base column.

- Vertical scale is a per-date row model, not a fixed pixels-per-day.
  Each calendar day is one row. Row height: one label height if the date
  has no events or only events of one type; two label heights if it has
  both FINISHED and START events (one region above the line, one below).
  Stacking adds one label height per extra stacked label to the affected
  region. Spacing between dates stays proportional to elapsed days because
  empty days are uniform; a date with both types adds one extra unit.
- Consequence: labels on different dates occupy different rows and cannot
  overlap. The only collision is same date, same type, same
  `start_rank % N`. The cross-date FINISHED-on-START case does not exist.
- Horizontal resolution spills into the neighbor column. Interpretation:
  a colliding pair is centered on its column, each label offset half a
  label width outward, so each overlaps half of one neighbor. Display
  gutters are half a label width on each side so edge columns can spill.
  Horizontal spill is used only when the overlapped neighbor halves are
  free in that row region; otherwise stack vertically.
- Vertical stacking is unbounded; the row region grows to hold the stack.
  Collisions are expected to be rare.
- A FINISHED label (above the line) and a START label (below) from
  different books may share a column on the same date.
- Resolution is a pure function of (events on the date, N) with tie order
  `start_rank` ascending, so identical input renders identically.
- Fetch margin: pagination is by date range, not by event count. A page
  covers a contiguous span of days and returns every event in that span,
  so a date is never split and events do not appear later inside an
  already loaded date. A page may hold zero events; it still occupies one
  label height per day.
- Dates appear in event labels. Month-and-year headings without horizontal
  rules precede the newest visible day of each month. Individual day lines
  are not rendered. Within
  a row, the FINISHED region sits above the START region.
- Column count is restricted to the fixed set {4, 6, 8, 12}. The frontend
  selects the largest `N` in the set such that
  `N * column_width + label_width <= viewport_width`, and centers the grid
  so leftover width goes to the outer margins. Resolver behavior is then
  testable at exactly four values of `N`. Since 4 and 6 divide 12 and 4
  divides 8, books sharing a column at a larger `N` also share it at the
  smaller `N` that divides it, so resizing merges columns predictably.

### Phases and todos

1. Define geometry.
   - Goal: establish the visual contract.
   - Ownership: [Frontend SPEC](SPEC.md#frontend-specification), FRONTEND-2.
   - Approach: define label width/height, horizontal gap, and usable
     viewport width. Column count `N` is the largest of
     {4, 6, 8, 12} with `N * column_width + label_width <= viewport_width`;
     half-label gutters on each side, remaining width split into outer
     margins. Define the row model: height per date as a function of its
     event types and stack depth, with the FINISHED region above the
     START region. Include padding in collision checks.
   - Validation: arithmetic examples at each of the four column counts,
     including the viewport width just below each threshold; row heights
     for empty, FINISHED-only, START-only, both-type, and stacked dates;
     edge-column spill into a gutter.

2. Specify book-level rank assignment.
   - Goal: give every book one stable key that both events inherit.
   - Ownership: [Backend SPEC](SPEC.md#backend-specification), BACKEND-3.
   - Approach: randomly choose a rank using the daily/type occupancy policy
     above. Both events carry the same stable rank. Existing assignments
     survive reruns, backdated inserts, date edits and added completion.
     No server-side column allocation; persisted revisions pin assignments.
   - Validation: pairs share a rank, twelve available ranks fill randomly
     without reuse, overflow minimizes combined usage, relevant UTC day/type
     groups alone affect selection, and reruns preserve existing ranks.

3. Specify synchronization and paginated API semantics.
   - Goal: keep events and assignments consistent across requests and updates.
   - Ownership: [Backend SPEC](SPEC.md#backend-specification), BACKEND-3/4.
   - Approach: enforce uniqueness of (book_id, type); reconcile current book
     dates idempotently, including removed dates. Build and publish event data
     and `start_rank` assignments as a consistent revision. Paginate by
     date range: the request names a revision and a span of days; the
     response returns every event in that span ordered by
     (date, type, start_rank), plus the next span cursor. Expose the
     timeline bounds (earliest and latest event dates) so the frontend can
     size the full scroll range and render empty spans without events.
     Return event identity, book identity, event type/date, `start_rank`,
     and revision. Define explicit restart behavior if a revision expires;
     never mix revisions silently.
   - Validation: a span with zero events, a span with a date holding more
     events than a typical page, a book whose two events fall in different
     spans, date corrections between requests, removed end dates, and a
     rank shift forcing a revision change.

4. Specify rendering and acceptance tests.
   - Goal: demonstrate the exact guarantees, not just plausible placement.
   - Ownership: [Frontend SPEC](SPEC.md#frontend-specification), FRONTEND-1 through FRONTEND-5.
   - Approach: group events by date; for each date and each type, place
     labels at `start_rank % N` with `N` from {4, 6, 8, 12}. Run the
     collision resolver per (date, type) region as a pure function with
     tie order `start_rank` ascending: spill horizontally if the overlapped
     neighbor halves are free in that region, otherwise stack vertically
     and grow the region by one label height per extra label. Compute row
     heights from the row model and y cumulatively across the loaded
     spans, rendering every day in a span as a row whether or not it has
     events. Because spans are contiguous and row heights depend only on
     a date's own events, a loaded span's height never changes when
     neighboring spans load. When prepending spans, offset by the new
     span's total height so visible content does not move. Switch
     revisions coherently rather than moving one event of a pair
     independently.
   - Validation: assert equal columns for each pair fetched in different
     spans before resolution, nonintersecting label rectangles after
     resolution, all label edges within viewport width including gutter
     spill, row heights matching the row model, span height independent
     of neighboring spans, and no missing/duplicate events within a
     revision. Include each of the four column counts, a date with many
     same-type collisions, an edge-column spill, a both-type date, and a
     span with no events.

### Scope and status

The layout direction is accepted; application implementation is not authorized.
Backend and frontend requirements planning has restarted at Stage 1 against
the then-existing Rails and Next.js scaffold. Geometry values, below-minimum viewport
behavior, label-date wording, API schemas, revision retention/restart behavior,
and unloaded scroll-height handling remain explicit decisions in the child
specifications. Timeline bounds establish date extent, not exact heights of
unloaded collision-expanded rows.

The numbered design work above is scoped into the child ROADMAP/TASKS documents;
it is not approval to cross their stage or commit checkpoints. No executable
feature integration baseline exists yet. Historical foundation validation is
preserved separately from future feature acceptance.
