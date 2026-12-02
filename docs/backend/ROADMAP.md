# Backend roadmap

## BACKEND lifecycle

Outcome: tested Express/TypeScript book management and a consistent,
revision-pinned, date-range timeline API (rewritten from the original Rails
implementation; the HTTP contract is unchanged). Requirements: [SPEC](SPEC.md).
Evidence and checkpoints: [TASKS](TASKS.md).

| ID | Lifecycle stage | Status | Dependencies | Next approval |
| --- | --- | --- | --- | --- |
| BACKEND | Stage 4: review and handoff | Express/TypeScript rewrite implemented on branch `express-typescript-backend`; SQLite/PostgreSQL gates pass | Review of the rewrite and commit checkpoint | Explicit commit/publication authorization |

### Express/TypeScript rewrite

- Scope: replace the Rails application in `backend/` with Express 5 and
  TypeScript, preserving the HTTP contract, data model, ranks, revisions and
  security policies in [SPEC](SPEC.md). Framework mapping is recorded in the
  SPEC section "Express/TypeScript rewrite".
- Status: implemented and validated (`npm run check`, 58 tests, on SQLite and
  disposable PostgreSQL 17; live CLI and HTTP smoke run). Evidence is in
  [TASKS](TASKS.md). The Rails implementation remains in git history on the
  base branch; no Ruby code, Gemfile or Rails tooling remains in `backend/`.
- Not started or changed: FRONTEND and DEPLOY lifecycles. Deployment
  configuration (container/function packaging, scheduler) is still DEPLOY work.
- Approval: the user requested the rewrite on 2026-12-02. It does not grant
  commit, push or publication authorization.

Frontend integration depends on this API. Deployment depends on both completed
subprojects. Neither dependency grants permission to advance another lifecycle.

### Stage 1: Understanding the problem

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

### Stage 2: High-level design and implementation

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

### Stage 3: Detailed design and implementation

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

### Stage 4: Review and pull-request preparation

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

## Risks and history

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
