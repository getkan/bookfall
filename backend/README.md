# Bookfall backend

Express 5 + TypeScript API (ESM, Node.js 22+) using Kysely over SQLite
(`better-sqlite3`, development/test) or PostgreSQL (`pg`, production).
Setup, configuration and the API behavior are documented in the
[top-level README](../README.md); requirements are in
[docs/backend/SPEC.md](../docs/backend/SPEC.md).

```sh
npm ci
cp .env.example .env
npm run migrate            # apply migrations
npm run admin:provision    # one-time initial admin
npm run db:seed            # optional staging books
npm run book-events:sync   # project books into events + publish timeline
npm run dev                # http://localhost:3001
npm run check              # typecheck + lint + tests
```

| Path | Purpose |
| --- | --- |
| `src/app.ts` | Express app, routes, CORS, error mapping |
| `src/config.ts` | Environment parsing and validation |
| `src/db/` | Kysely schema types, connection, migrations |
| `src/services/` | Timeline, event sync, admin provisioning, staging seeds |
| `src/cli.ts` | Operational commands (`npm run cli -- <command>`) |
| `test/` | Vitest + supertest integration suite |
