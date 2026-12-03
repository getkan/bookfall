# Miss Micros Bookfall Roadmap

This document combines the deployment, backend and frontend records. Dated lifecycle notes and validation results are historical; they do not establish current acceptance or authorize deployment.

The project was renamed Miss Micros Bookfall; historical entries and existing
database identifiers retain the former Bookfall name.

[Deployment roadmap](#deployment-roadmap) | [Backend roadmap](#backend-roadmap) | [Frontend roadmap](#frontend-roadmap)

## Deployment roadmap

### Delivery order and independent lifecycles

Delivery order is BACKEND, FRONTEND, then DEPLOY. Each subproject has its own
four-stage lifecycle and approvals; a delivery position is not a lifecycle
stage. Frontend planning may use the backend contract before backend completion,
but this document authorizes no parallel implementation or stage transitions.

| ID | Outcome and owning roadmap | Current lifecycle stage | Status | Dependencies | Next approval |
| --- | --- | --- | --- | --- | --- |
| BACKEND | [Express/TypeScript data and revision-pinned timeline API](ROADMAP.md#backend-roadmap) | Stage 4: review and handoff | Rewrite merged into `main`; prior SQLite/PostgreSQL acceptance recorded | Current root SQLite gate; deployment tracked separately | No deployment approval implied |
| FRONTEND | [Calendar-row timeline and collision-safe rendering](ROADMAP.md#frontend-roadmap) | Historical Stage 1; implementation subsequently requested | Root gate and focused Firefox checks passed; full browser acceptance remains open | Shared layout; backend API contract and implementation | Resolve remaining acceptance gaps |
| DEPLOY | Production-only Vercel deployment on the bot database | Local packaging selected | Vercel project created, support tables migrated, initial admin provisioned; hosted validation and launch blocked | Proxy trust, hosted login, production acceptance | Approve remaining provisioning and deployment separately |
| READING | Canonical bot readings, admin CRUD and private Discord IDs | Implemented locally | Local PostgreSQL 17 tests passed; hosted validation pending | Owner-approved database privileges | See [current contract](SPEC.md#current-bot-integration-contract) |
| MEMBER-ACCESS | Discord sign-in, authenticated timeline, reader names and personal book management | Next major feature; future | Not implemented | Identity linking, access and session policy, shared-reading ownership | Resolve design before implementation |

The backend and frontend sections below retain their detailed scope and
historical evidence. The table is not an independent source of approval.

### Future Discord integration

The next major feature covers account creation and sign-in, preferably using
Discord OAuth for users with a matching reading; an authenticated timeline
and sign-out with 30-minute inactivity and 8-hour maximum session limits;
reader names on START and FINISH cards with editable app display names
and a Discord username fallback; user-selected card and text colors, with
outlined START and filled FINISHED cards; a page for users to edit their
information; and viewing, editing and deleting one's own current and finished
books. The separate admin login will support user management. Existing users
retain access after deleting their last book.
See the [future requirements](SPEC.md#future-discord-integration) and
[open tasks](TASKS.md#future-discord-integration). This is documentation only:
design decisions and implementation remain open.

### DEPLOY lifecycle

Requirements and acceptance: [Deployment SPEC](SPEC.md#deployment-specification).
Evidence and checkpoints: [Deployment TASKS](TASKS.md#deployment-tasks).

#### Stage 1: Understanding the problem

- Begin only after BACKEND and FRONTEND complete.
- Confirm Vercel/Neon feasibility, production domain, bot database privileges,
  publication rules, and update and rollback requirements.
- Exit: deployment constraints, measurable acceptance, and platform decisions
  are explicit; blockers are resolved.
- Approval: not granted. Stop for DEPLOY Stage 2 approval.

#### Stage 2: High-level design and implementation

- Design container/runtime configuration, environment mapping, migration
  workflow, and rollback; create structural files and disposable smoke tests.
- Exit: architecture, skeletons, deterministic test data, and executable
  deployment integration baseline exist. Record exact expected-red cases;
  harness failures and unrelated regressions block exit.
- Approval: not granted. Stop for DEPLOY Stage 3 approval.

#### Stage 3: Detailed design and implementation

- Implement user-selected deployment configuration units and validate each.
- Provisioning and actual deployment require separate explicit authorization,
  even when configuration implementation is approved.
- Exit: selected scope passes image, migration, environment-isolation, and
  application smoke checks; update and rollback instructions are recorded.
- Stop at each commit checkpoint and then for DEPLOY Stage 4 approval.

#### Stage 4: Review and pull-request preparation

- Review the entire deployment change against its verified base; run required
  backend, frontend, image, migration, and end-to-end gates.
- Exit: findings resolved; exact checks, manual environment evidence, skipped
  checks, residual risks, and PR summary recorded. No expected-red exception.
- Stop for handoff; publication and deployment need explicit authorization.

### Historical foundation

Rails (since replaced by Express/TypeScript) and Next.js scaffolding and local production Postgres configuration
were completed before the planning restart. Preserve their existing evidence
in [Backend TASKS](TASKS.md#backend-tasks) and
[Frontend TASKS](TASKS.md#frontend-tasks); do not repeat scaffolding or infer
completed feature lifecycles from that foundation.

### Change record

- 2026-12-03: Added an explicit, local Podman Compose PostgreSQL sample seed
  with verified container identity and idempotent inserts. Hosted seeds remain
  prohibited; Docker Compose seeding is not supported by this command.
- 2026-12-02: Added and locally validated a Compose suite for PostgreSQL, the
  API, and Vite. Hosted Vercel acceptance remains separate.
- 2026-12-02: Selected static Vite output and one Node.js API function in an
  owner-managed Vercel project. Local configuration is present; hosted
  validation, resource provisioning and deployment remain outstanding.
- 2026-12-02: Revised [the deployment guide](VERCEL_DEPLOYMENT.md) to replace
  the initial two-project proposal with one production Vercel site. Sample
  seeds are for local development only. The later READING decision uses the
  bot's `reading` rows directly instead of importing them. No resources were provisioned.
- 2026-10-24: Restart requirements planning with separate BACKEND and FRONTEND
  lifecycles; defer DEPLOY until both are complete. Preserve foundation history.
- 2026-10-24: Replace the event-count/proportional-gap/slider plan with the
  accepted calendar-row, rank/revision, and date-range layout design.
- 2026-10-24: User authorized BACKEND Stage 2. FRONTEND remains Stage 1 and
  DEPLOY remains blocked. Backend skeleton evidence is in its own TASKS.
- 2026-10-24: User accepted BACKEND Stage 2 and authorized Stage 3; awaiting
  implementation task selection. FRONTEND and DEPLOY stages remain unchanged.
- 2026-12-02: Rewrite the BACKEND implementation in Express/TypeScript (branch
  `express-typescript-backend`). The API contract is unchanged; DEPLOY planning
  must target the Node.js runtime. FRONTEND and DEPLOY stages are unchanged.

## Backend roadmap

### BACKEND lifecycle

Outcome: tested Express/TypeScript book management and a consistent,
revision-pinned, date-range timeline API (rewritten from the original Rails
implementation; the HTTP contract is unchanged). Requirements: [SPEC](SPEC.md#backend-specification).
Evidence and checkpoints: [TASKS](TASKS.md#backend-tasks).

| ID | Lifecycle stage | Status | Dependencies | Next approval |
| --- | --- | --- | --- | --- |
| BACKEND | Stage 4: review and handoff | `express-typescript-backend` merged into `main` in `fb9652b`; historical SQLite/PostgreSQL evidence retained | Current root gate rerun on SQLite | Deployment remains separate |

#### Express/TypeScript rewrite

- Scope: replace the former Rails application with Express 5 and
  TypeScript, preserving the HTTP contract, data model, ranks, revisions and
  security policies in [SPEC](SPEC.md#backend-specification). Framework mapping is recorded in the
  SPEC section "Express/TypeScript rewrite".
- Status: implemented and validated (`npm run check`, 58 tests, on SQLite and
  disposable PostgreSQL 17; live CLI and HTTP smoke run). Evidence is in
  [TASKS](TASKS.md#backend-tasks). The Rails implementation remains in git history on the
  base branch; current application source is in `src/server/`.
- Not started or changed: FRONTEND and DEPLOY lifecycles. Deployment
  configuration (container/function packaging, scheduler) is still DEPLOY work.
- Approval: the user requested the rewrite on 2026-12-02. It does not grant
  commit, push or publication authorization.

Frontend integration depends on this API. Deployment depends on both completed
subprojects. Neither dependency grants permission to advance another lifecycle.

#### Stage 1: Understanding the problem

- Outputs: BACKEND-1 through BACKEND-5, observed environment, accepted shared
  layout, testable acceptance, and explicit unresolved decisions in SPEC.
- Exit: public/detail access, validation bounds, calendar/revision constraints,
  integration approach, and material security/performance decisions agreed.
- Schema refinement: Books now embeds rating/review and uses timestamps;
  BookEvents is persisted; Users replaces Admin. Ownership via `Books.user_id`,
  nullable completion/reviews, rank 1..12 inclusive, UTC storage and admin-only
  writes/account scope are confirmed. Calendar-day grouping is UTC. Rank
  assignment is deferred to frontend implementation, not a Stage 1 blocker.
- Evidence: document split and new timeline direction approved 2026-10-24;
  remaining questions are recorded, not silently defaulted.
- Approval: user authorized Stage 2 on 2026-10-24. Ownership is now explicitly
  a nullable string placeholder with no user association. Existing API access
  restrictions remain unchanged; later approved operational policies are in SPEC.

#### Stage 2: High-level design and implementation

- Define models/schema, auth boundaries, snapshot publication/storage,
  pagination/error schemas, and the frontend-facing API contract.
- Refine high-level tasks; add skeletons, deterministic seeds/fixtures, and
  executable end-to-end API tests before business logic.
- Exit: structural checks pass and exact expected-red integration baseline is
  recorded. Broken harness/discovery or unrelated regressions block exit.
- Evidence: structural models/schema, explicit failing endpoints, deterministic
  seed fixtures and executable integration tests exist. See TASKS for commands,
  passing structural gates, and the expected-red baseline.
- Status: Completed; user accepted the design/baseline and authorized Stage 3
  on 2026-10-24. Latest checkpoint: `2f69e81`, 12 structural tests/62 assertions
  passing and full expected-red baseline of 40 tests/86 assertions,
  23 failures/5 errors at explicit unimplemented boundaries.

#### Stage 3: Detailed design and implementation

- Approval: granted 2026-10-24. Status: Completed. Models and BE-AUTH
  completed with passing focused tests. Auth, listing and Books-only seeds
  were committed as `ae58b2d`. User then selected completion of BE-CRUD:
  detail/writes, existing-event reconciliation and atomic deletion pass focused
  tests and a live HTTP walkthrough. Stop at this unit's commit checkpoint.
  BE-CRUD committed as `35a15f5`. User then selected sync and approved random
  daily/type occupancy ranks; event projection is implemented. User then
  selected BookEventsController with joined title/author/user_id/rating,
  explicitly excluding review. Timeline pagination and explicit cache refresh
  are implemented and all SQLite tests pass. User selected publication, CORS,
  PostgreSQL acceptance and feature review, reviewing after each unit.
  Sync publication now passes atomic rollback and pinned-revision checks.
  Publication committed as `69d7dfe`. CORS allowlist, Authorization preflight,
  rejected origins and unchanged authentication now pass the full SQLite gate.
  CORS committed as `aecc469`. Disposable PostgreSQL 17.11 acceptance passes:
  123 tests/1,619 assertions, complete local gate, empty-database production
  migrations, constraints, Solid Cache/pooler checks and live HTTP walkthrough.
  Task-scoped infrastructure removed. Evidence is in TASKS.
  Stop at the acceptance evidence commit checkpoint and request Stage 4 approval.
- Implement only user-selected units with model/unit and integration tests:
  domain, auth, CRUD, ranks/revisions, pagination, seed data, and CORS.
- Reuse completed database configuration rather than reimplementing it.
- Exit: BACKEND acceptance passes on SQLite and disposable Postgres, manual
  API evidence recorded, no unimplemented integration cases hidden.
- Stop after each validated unit for the TASKS commit checkpoint; then request
  Stage 4 approval.

#### Stage 4: Review and pull-request preparation

- Approved by the user on 2026-10-24. Completed feature-wide base review against
  `74fb80f`; provisioning race identified, authorized remediation implemented
  with concurrent-call regression evidence. Full suites pass on SQLite and
  PostgreSQL: 124 tests/1,625 assertions. Handoff summary and exceptions are
  recorded in TASKS; remediation remains uncommitted.
- Review the entire subproject against its verified base, including committed
  tasks and worktree changes; run the complete relevant local/integration gate.
- Exit: acceptance, auth/security, pagination consistency, and compatibility
  checks pass; findings resolved and PR evidence prepared.
- Stop for handoff. Commit/push/publication need explicit authorization.

### Risks and history

- Snapshot retention/storage and response schemas are approved in SPEC.
  Event-dense spans and cross-app drift still need implementation validation.
  Rank generation uses the approved backend randomized policy; frontend
  equal-rank collision tie order remains to refine. Advanced sync concurrency
  is deferred with residual race risk, not claimed solved.
- Rails scaffold and local production Postgres/cache configuration were
  completed previously and are superseded by the rewrite; evidence remains
  in TASKS as history. Rails/Solid Cache wording in the stage notes below
  describes the original implementation.
- 2026-10-24: Restart requirements in a separate BACKEND lifecycle. Replace
  event-count pagination with shared revision-pinned date spans.
- 2026-10-24: Record user-selected Books/BookEvents/Users schema. Separate
  Review/Admin models are superseded. Shared rank and reader-label impacts
  remain blockers; frontend/deployment stages and approvals do not advance.
- 2026-10-24: Confirm user ownership, nullable completion/rating/review, rank
  bounds inclusive, admin-only writes including reviews, no non-admin account
  implementation, and UTC storage. Rank assignment and club timezone stay open.
- 2026-10-24: Confirm UTC day grouping and defer rank assignment to frontend
  implementation. Preserve the backend 1..12 contract; do not invent an
  allocator/default. Remaining access, provisioning, and API policies stay open.
- 2026-10-24: Stage 2 authorized; `user_id` confirmed as a nullable string
  placeholder, superseding foreign-key ownership. Added structural skeleton
  and expected-red contract coverage without Stage 3 business logic.
- 2026-10-24: Add BACKEND-6: externally scheduled incremental event sync,
  Books timestamps, task checkpoint/monitoring table, rake/service skeleton,
  and executable expected-red contracts. Concurrent-write safety requires
  design; no Stage 3 or deployment authorization implied.
- 2026-10-24: Configure future scheduling through
  `BOOK_EVENTS_SYNC_INTERVAL_SECONDS`, default 600 seconds (10 minutes).
  Environment template added; runtime scheduling remains deferred.
- 2026-10-24: Accept before/after timestamp navigation anchors and cursor-only
  continuation for the timeline, retaining complete UTC-day spans and pinned
  revisions. API contract refinement only; Stage 3 remains unapproved.
- 2026-10-24: Approve 30-day pages, one-time environment-driven admin rake
  initialization, and 10 login attempts/IP/3 minutes with Retry-After.
  Expand executable timeline/sync contracts; revision storage, concurrent-sync
  strategy and browser/API access remain under explanation, not approved.
- 2026-10-24: Accept cache revisions with 24-hour maximum retention and early
  eviction/410 recovery, plus forced cache-refresh rake task. Accept direct
  browser-to-Rails access. Edit/delete associated events by book_id; advanced
  concurrency design deferred as low priority, not silently treated as solved.
- 2026-10-24: Accept completed Stage 2 design/baseline and authorize Stage 3.
  Reconcile stale policy notes; await user-selected implementation tasks.
  FRONTEND and DEPLOY lifecycles and publication approvals are unchanged.
- 2026-12-02: Rewrite the backend in Express/TypeScript on branch
  `express-typescript-backend` at the user's request. Same endpoints, error
  schemas, 30-day UTC spans, immutable 24-hour revisions, rank policy, login
  rate limit and CORS policy. Solid Cache is replaced by a `cache_entries`
  table; rake tasks become `npm run` CLI commands. FRONTEND and DEPLOY
  lifecycles and publication approvals are unchanged.

## Frontend roadmap

### FRONTEND lifecycle

Outcome: React SPA landing page, shared calendar-row timeline with
deterministic, collision-safe labels and continuous revision-consistent
loading, public BookEvent details, authenticated admin book management, and a
visual design adapted from the selected reference project.
[SPEC](SPEC.md#frontend-specification) owns requirements; [TASKS](TASKS.md#frontend-tasks) owns evidence/checkpoints.

The 2026-12-02 alignment change replaces horizontal collision spill with
same-column stacking; book-specific connector rules are unchanged.
Decorative reading lines are hidden below the 640px small-screen breakpoint.
The user also requested public reviews and formats on finished-book details;
review text remains excluded from start details and timeline snapshots.
All non-landing pages share the timeline's Miss Micros Bookfall wordmark and icon header.
Initial gaps to distant readings load in 30-day batches. Virtualizing
off-screen rows remains future work for long scrolling sessions.

The user subsequently requested implementation and consolidation into the
root package. The current root `npm run check` passes. Firefox checks cover the
current landing-page parallax, reduced-motion behavior, keyboard
navigation, and desktop/mobile layout. Remaining browser acceptance for other
public and admin flows is tracked separately. The lifecycle table below is
historical planning, not a claim that the entire implementation has passed
acceptance.

| ID | Lifecycle stage | Status | Dependencies | Next approval |
| --- | --- | --- | --- | --- |
| FRONTEND | Stage 1: requirements restart | In progress | Shared layout; backend contract and implementation | Stage 2 after open requirements are resolved |

BACKEND must provide the agreed API for final integrated acceptance.
Deployment cannot begin until both subprojects complete. Frontend planning
does not authorize backend work or parallel implementation.

#### Stage 1: Understanding the problem

- Outputs: FRONTEND-0 through FRONTEND-7, six application routes, environment
  baseline, accepted layout and visual design directions, and explicit open
  decisions in SPEC.
- Exit: geometry/minimum viewport, date wording, user access, recovery UX,
  accessibility, and material performance/integration constraints agreed.
- Evidence: document split and replacement layout approved 2026-10-24.
- Approval: Stage 2 not granted. Stop for approval after requirements settle.

#### Stage 2: High-level design and implementation

- Define API client, rank-based geometry/resolver, date-span state, revision
  recovery, scroll sizing/anchoring, component contracts, and auth boundaries.
- Select and establish executable unit/component/browser integration tooling;
  create skeletons and deterministic fixtures shared with backend scenarios.
- Exit: structural checks and discovery pass, intended end-to-end tests run,
  and exact expected-red baseline is recorded. Do not mask harness failures.
- Approval: not granted. Stop for Stage 3 approval.

#### Stage 3: Detailed design and implementation

- Implement user-selected units with unit and integration tests; validate
  exact row heights, rectangle intersections, viewport bounds, pagination,
  revision recovery, and agreed UX in a real browser.
- Exit: SPEC acceptance passes against seeded backend data, including all
  four column counts, empty spans, dense dates, resizing, and supported
  narrow viewports. Lint/build and the future test gate pass.
- Stop after each unit for the commit checkpoint; request Stage 4 approval.

#### Stage 4: Review and pull-request preparation

- Review the complete subproject/base including committed work and worktree
  changes; run the full relevant gate and real-browser end-to-end coverage.
- Exit: findings addressed, requirement coverage and manual measurements
  recorded, accessibility/compatibility/performance risks reviewed, PR evidence
  prepared. No expected-red final-readiness exception.
- Stop for handoff; publication and deployment need explicit authorization.

### Risks and history

- Four fixed column choices do not define below-minimum viewport behavior.
  Unknown geometry, text wrapping, collision-expanded unloaded heights, and
  revision expiry must be resolved rather than hidden behind defaults.
- Generated Next.js scaffold passed historical lint/build and HTTP smoke
  checks, not full browser acceptance; see TASKS.
- 2026-10-24: Restart requirements in a separate FRONTEND lifecycle; replace
  slider/gap and unresolved overlap planning with the accepted row model.
- 2026-10-25: Record the user-selected landing, timeline, book-detail and admin
  routes. Admin book CRUD, hidden direct-URL admin entry, BookEvent-ID public
  details, and admin-only rating/review editing are in scope. Direct lookup
  design and other Stage 1 decisions remain open. Stage 2 is not approved.
- 2026-10-25: User selected `miss-micros-magick-wheel` as the visual design
  reference. FRONTEND-7 records its adaptable dark palette, monospace-led type,
  outlined panels and restrained book imagery; no stage advance implied.
- 2026-10-25: User clarified that light and dark modes may extend the reference
  styling; its visual identity remains the basis, not a dark-only constraint.
- 2026-12-02: Recreate the reference landing-page treatment with a centered
  Bookfall introduction and timeline link, and layered falling book icons
  behind it. Hide the landing header, remove the shared footer from all routes,
  add an accessible motion control and reduced-motion behavior; other routes
  retain their route-specific headers. `npm run check` and Firefox landing-page
  checks passed at desktop and mobile widths.
- 2026-12-02: Remove the landing page's pause/resume control while retaining
  the falling-book animation and reduced-motion behavior.
- 2026-12-02: Consolidate the React SPA and Express API into one root package.
  Open the timeline at the current UTC month with older dates below, add
  responsive cards and neutral dotted connections, and seed a year of reading
  records. Reuse the landing wordmark and icon in the timeline header.
- 2026-12-03: Replace custom client-side route matching and navigation with
  React Router while retaining the existing routes and redirect behavior.
- 2026-12-02: Address the four review findings: preserve untouched private
  book fields, allow a same-day finish, keep UTC dates visible on narrow
  cards, and replace protected admin history entries on redirect. The root
  gate and focused Firefox checks passed; see
  [validation evidence](TASKS.md#root-package-and-review-fixes).
