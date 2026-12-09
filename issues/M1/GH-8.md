# GH-8: Database, sign-in and owner gate

Milestone M1 (chapter 1 slice, core logic). Lane C.

Drizzle schema in `src/db/schema.ts` (Better Auth tables, sessions of attempts, ledger, alert log), client `src/db/index.ts` (Neon serverless driver from DATABASE_URL; tests use PGlite through drizzle-orm/pglite), migrations in `drizzle/`. Better Auth with GitHub in `src/auth/` (`app/api/auth/[...all]/route.ts`), `isOwner(user)` by `OWNER_GITHUB_ID`, `GET /api/me`. Helpers return `ApiError` codes from the contract.
Acceptance: tests with PGlite: schema migrates; `isOwner` true only for the owner id; `/api/me` handler returns signedIn false without a session. No secrets needed to run tests.

Verify: `pnpm vitest run src/db src/auth app/api/me`
