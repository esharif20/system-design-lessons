# Deploying: Vercel and Neon

The owner does the account steps; the code is ready for them (GH-39). Production is
**https://systemdesignlessons.vercel.app**.

Two rules hold throughout:

- **Never pull production secrets into `.env.local`.** `next dev` loads `.env.local`, so the dev server
  would then read and write the production database. Production values go in `.vercel/prod.env`
  (`.vercel/` is git-ignored), which nothing loads unless a command names it.
- **Never set `DEV_AUTO_SIGNIN` on Vercel.** It only works under `next dev` on a loopback host, and the
  code refuses it when `VERCEL` or `VERCEL_ENV` is set, but it must not be there at all.

## Owner checklist

1. **Link the project.** Run `vercel login`, then `vercel link` in the repo and pick the project
   `system-design-lessons`.
2. **Database.** Add Neon from the Vercel Marketplace. This sets `DATABASE_URL` for the project.
3. **GitHub OAuth app (production).** Create a separate app from the local one, at
   github.com → Settings → Developer settings → OAuth Apps:
   - Homepage URL: `https://systemdesignlessons.vercel.app`
   - Authorization callback URL: `https://systemdesignlessons.vercel.app/api/auth/callback/github`
4. **Environment variables** (Vercel → Settings → Environment Variables, Production; or `vercel env add`):

   | Name | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | Anthropic key |
   | `GEMINI_API_KEY` | Gemini key (paid tier) |
   | `BETTER_AUTH_SECRET` | 32+ random bytes, e.g. `openssl rand -base64 32` |
   | `BETTER_AUTH_URL` | `https://systemdesignlessons.vercel.app` |
   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | from the production OAuth app |
   | `OWNER_GITHUB_ID` | the owner's numeric GitHub id (`gh api user --jq .id`) |
   | `RESEND_API_KEY` | Resend key, for budget alerts |
   | `ALERT_EMAIL_TO` | where budget alerts go |

   Do not add `DEV_AUTO_SIGNIN`. `DATABASE_URL` comes from the Neon integration.
5. **Spend limits at the providers**: a monthly limit in the Anthropic Console, and a budget alert on
   the Google Cloud project that holds the Gemini key. These sit behind the app's own caps
   (`src/budget/budget.config.ts`).
6. **Pull production values to a file that nothing loads by itself:**

   ```sh
   vercel env pull .vercel/prod.env --environment=production
   ```

7. **Create the tables** (idempotent; already-applied migrations are skipped, and 0004 creates the
   `vector` extension):

   ```sh
   pnpm tsx --env-file=.vercel/prod.env src/db/migrate.ts
   ```

   `pnpm db:migrate` runs the same script but loads no env file, so it only works with `DATABASE_URL`
   exported in the shell.
8. **Index the book in Neon.** No context sentences, so the only cost is embeddings, about 4p
   (`docs/costs.md`). The first run without `--yes` only prints the estimate:

   ```sh
   pnpm tsx --env-file=.vercel/prod.env src/rag/bin.ts ingest ddia-1e --pdf books/ddia-1e.pdf
   pnpm tsx --env-file=.vercel/prod.env src/rag/bin.ts ingest ddia-1e --pdf books/ddia-1e.pdf --yes --max-gbp 0.2
   ```

9. **A read-only role for the CI citation check.** Run this in the Neon SQL editor, as the database
   owner, with a password of your own:

   ```sql
   CREATE ROLE cite_reader WITH LOGIN PASSWORD '<a new password>';
   GRANT CONNECT ON DATABASE neondb TO cite_reader; -- neondb is Neon's default name
   GRANT USAGE ON SCHEMA public TO cite_reader;
   GRANT SELECT ON book_chunk TO cite_reader;
   -- The check records its own spend against the monthly cap, and may log a budget alert:
   GRANT SELECT, INSERT, UPDATE ON ledger TO cite_reader;
   GRANT SELECT, INSERT ON alert_log TO cite_reader;
   ```

   The role can read the book index and record spend. It cannot read users, sessions or answers, or
   change the index. Its connection string is the Neon one with `cite_reader` and that password.
10. **GitHub Actions secrets** (repo → Settings → Secrets and variables → Actions):
    - `RAG_DATABASE_URL`: the `cite_reader` connection string;
    - `ANTHROPIC_API_KEY`;
    - `GEMINI_API_KEY`.
11. **Deploy:** push to `main`, or run `vercel --prod`. Then sign in with GitHub at the production URL
    and check that the owner badge appears.

## What production does differently

- **Ask the book** (`/ask`, `/api/ask`) answers 404 in production. Book passages must not pass through
  hosted functions (ADR 0008 amendment). It works as before under `next dev`.
- **No local database.** Without `DATABASE_URL`, `next dev` opens PGlite in `.pglite/`. A production
  build drops that code, and the build needs no database (`next build` passes with `DATABASE_URL`
  unset; no page queries at build time).
- **The CI citation job** runs on pushes to `main` and on PRs from this repo, never on fork PRs. It
  prints no PDF page numbers, keeps its verdict cache between runs, and stops at 20p a run
  (`--max-gbp 0.2`).

## As deployed (10 December 2026)
- Live at https://systemdesignlessons.vercel.app (system-design-lessons.vercel.app belongs to another Vercel account).
- Production branch is `production`: merges to `main` make previews only; the Lead releases a milestone with `git push origin main:production`.
- Functions in lhr1; Neon Free in eu-west-2; migrations applied with `pnpm db:migrate` using `.vercel/prod.env` (git-ignored, pulled with `vercel env pull .vercel/prod.env --environment=production`).
- GitHub sign-in uses the GitHub App `systemdesignlessons-signin` (created by manifest; callback /api/auth/callback/github). The older app `system-design-lessons-esharif20` is unused and can be deleted.
