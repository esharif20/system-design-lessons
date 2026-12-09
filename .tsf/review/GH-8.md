# Review: 2f1a854 (GH-8 database, sign-in, owner gate)

Read-only review against issues/M1/GH-8.md, src/contracts/api.ts, docs/ARCHITECTURE.md, docs/design.md "Who can do what", and better-auth 1.7.30 as installed (node_modules/better-auth/dist/oauth2/link-account.mjs, dist/db/schema.mjs, @better-auth/core social-providers/github.mjs).

## Spec

### BLOCKER 1: githubId and login are never stored, so nobody is ever the owner
- src/auth/index.ts:17-18 declares `githubId` and `login` with `input: false`; src/auth/index.ts:26 sets them through `mapProfileToUser`.
- In better-auth 1.7.30 the OAuth sign-up path builds the new user from `parseAdditionalUserInputFromProviderProfile(options, providerProfile, "create")` (dist/oauth2/link-account.mjs:304). That function skips every field whose `input === false` (dist/db/schema.mjs:124). The sign-in update path (link-account.mjs:281) and the link path (link-account.mjs:428) use the same filter.
- Failing case: the owner signs in with GitHub. The new `user` row has `github_id = NULL` and `login = NULL`. `isOwner` returns false (it fails closed, which is right, but the gate never opens). `/api/me` returns `{ signedIn: true, owner: false }` with no `login`. Later, "Owner exempt at 100%" (GH-9) and "Ask the book" (design.md) never work for the owner.
- Tests miss it because every test passes a hand-built `SessionUser` or inserts `github_id` directly (src/db/testing.ts:17). No test goes through the real OAuth user creation.
- Do not fix this by dropping `input: false`. That would let any signed-in user call `POST /api/auth/update-user` with `{ githubId: "<owner id>" }` and become the owner. Instead, take the id from the `account` row (`provider_id = 'github'`, `account_id`), which Better Auth writes from the provider profile and users cannot edit. Either look it up in `getSessionUser`, or copy it into `user.github_id` in a `databaseHooks.account.create.after` hook. If you keep the column, also set `login` there or through a hook.
- Suggested test: in PGlite, call the auth instance's OAuth callback with the GitHub provider's `getUserInfo` / token exchange stubbed to return profile `{ id: 123, login: "me", email: "me@x.test" }` and verified emails. Then assert `getSessionUser(cookie)` gives `isOwner(...) === true` with `OWNER_GITHUB_ID=123`, and that `/api/me` returns `login: "me"`. A cheaper check: after sign-up, `select github_id from "user"` is `'123'`. Add a second test: `update-user` with `{ githubId: "123" }` from a non-owner session must not change the column.

### MAJOR 2: implicit account linking by email lets another GitHub account take over the owner's user row
- src/auth/index.ts:10-28 leaves `account.accountLinking` at its defaults. With only one provider, linking is not needed.
- In link-account.mjs:150-170, when no account matches `(github, accountId)`, Better Auth falls back to `findUserByEmail`. If both sides report a verified email (`requireLocalEmailVerified` defaults to true, and GitHub's `/user/emails` supplies `verified`), it links the new GitHub account to the existing user.
- Failing case: the owner's user row has email X. The owner later removes X from their GitHub account. Attacker B adds X to their own GitHub account, verifies it and makes it primary, then signs in. Better Auth links B's GitHub account to the owner's user row, and B's session is the owner's user. With the fix for item 1 done by copying the id onto `user`, `isOwner` becomes true for B. It is also a plain account takeover.
- Fix: `account: { accountLinking: { enabled: false } }`. Even better, also derive the owner from the account row that authenticated the session, not from whichever account created the user.
- Suggested test: seed a user with email X and a github account `accountId "123"`. Run a stubbed OAuth callback for profile `{ id: 999, email: X, verified }`. Expect sign-in to be refused (or a separate user), and expect `isOwner` false for that session.

### MINOR 3: the 500 body uses an error code outside the contract
- src/auth/errors.ts:24 returns `{ error: "internal", ... }`. The contract (src/contracts/api.ts:4-17) says errors are `{ error: ErrorCode, message }`, and `"internal"` is not an `ErrorCode`. Pages that switch on `ErrorCode` will not handle it. No details leak, which is good.
- Either add `internal: 500` to `ERROR_STATUS` (a contract change) or type the body as `ApiError` so the compiler catches this.
- Suggested test: make `getSessionUser` throw a plain Error in `/api/me`, and assert status 500, a body without `stack` or the error text, and an `error` value in `Object.keys(ERROR_STATUS)`.

### MINOR 4: the "OWNER_GITHUB_ID unset" test does not test the unset case
- src/auth/index.ts:47 uses a default parameter, so `isOwner(user, undefined)` falls back to `process.env.OWNER_GITHUB_ID`. src/auth/index.test.ts:14 passes `undefined`, which means "use the env", not "unset". The test passes only if the env is not `"123"`. The real logic (`!!ownerGithubId`) is correct.
- Suggested test: `vi.stubEnv("OWNER_GITHUB_ID", "")` and call `isOwner({ id: "a", githubId: "123" })` with no second argument. Also add a case with whitespace (`" 123"`) and document that it is denied.

### MINOR 5: missing GitHub credentials fail late and unclearly
- src/auth/index.ts:22-23 falls back to `""` for `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. In production, sign-in redirects to GitHub with an empty client_id and fails there. The secret is handled better: Better Auth throws on its default secret in production (dist/context/create-context.mjs:42). `baseURL` comes from env, `trustedOrigins` defaults to the baseURL origin, and GitHub scopes are Better Auth's defaults `read:user user:email`, which is the minimum needed for a verified email. Cookies use the Better Auth defaults (httpOnly, SameSite=Lax, Secure on https). All of that is fine.
- Suggestion: in `createAuth`, throw when `NODE_ENV === "production"` and either GitHub variable is empty.

## Standards / schema

### MINOR 6: nothing makes a GitHub account map to only one row
- `account` (src/db/schema.ts:40-60) has no unique index on `(provider_id, account_id)`, and `user.github_id` (schema.ts:17) is not unique. Better Auth looks accounts up by that pair. Two concurrent first sign-ins, or a linking bug, can produce two rows for one GitHub id, and nothing stops two users from holding the owner id.
- Suggested test: inserting two `account` rows with the same `('github','123')` must fail. The same goes for two users with `github_id = '123'`, if the column stays.

### MINOR 7: ledger shape for GH-9 and GH-10
- The ledger survives user deletion (`on delete set null`, schema.ts:99). Its amounts are bigint microdollars in number mode, which is exact up to 2^53, and `ledger_created_idx` serves the global daily and monthly sums. That is all fine.
- `status` is only `reserved | settled`. A reservation whose process dies before `settle` stays `reserved` and counts at its worst case forever, and nothing records the time it should expire. GH-9 may want `released` or `failed`, or a reaper based on `created_at`. Consider this when GH-9 lands; it does not block GH-8.
- There is no `ai_session_id` on `ledger`, so the cost of one session cannot be attributed. That is optional, and nothing in the specs requires it.
- `ai_session` cascades on user delete (schema.ts:78). Spend records are unaffected. `ai_session_user_day_idx (user_id, day)` matches the "4th session today gets daily_limit" query. The count-then-insert race belongs to GH-10, and the schema offers no unique slot to stop it.

### Checked and fine
- `isOwner` compares the GitHub numeric id as strings (`String(profile.id)` against the env string), not the login, the internal id or the email. It is false for null, empty or unset values on either side.
- `/api/me` returns only the `MeResponse` fields. Without a session it returns `{ signedIn: false, owner: false }` (route.ts and me.ts; covered by a test). `remainingToday` is optional and not yet filled, which is acceptable until GH-10.
- DB client: Neon `Pool` is used only in `getDb()` (src/db/index.ts), created lazily, and throws when `DATABASE_URL` is missing without logging the URL. PGlite is used only in src/db/testing.ts. drizzle/0000_init.sql matches src/db/schema.ts: all tables, FKs, cascades and indexes are present.
- Nothing logs a secret. `errorResponse` calls `console.error(e)` on unknown errors. A Neon connection error normally does not include the password, but keep that in mind.
