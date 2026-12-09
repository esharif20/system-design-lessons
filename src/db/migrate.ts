// `pnpm db:migrate`: applies drizzle/ to DATABASE_URL (Neon) with drizzle's migrator. Idempotent:
// drizzle records applied migrations in drizzle.__drizzle_migrations and skips them; 0004 creates the
// vector extension itself. Pass the env file explicitly (docs/deploy.md), never .env.local, so the dev
// server's database and production cannot be mixed up.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

export const MIGRATIONS = path.join(process.cwd(), "drizzle");

export async function migrateNeon(url: string | undefined, log: (line: string) => void = console.log): Promise<void> {
  if (!url) throw new Error("DATABASE_URL is not set: pass the production env file, e.g. tsx --env-file=.vercel/prod.env src/db/migrate.ts");
  const pool = new Pool({ connectionString: url });
  try {
    log(`migrating ${new URL(url).host} from ${path.relative(process.cwd(), MIGRATIONS)}/`);
    await migrate(drizzle({ client: pool }), { migrationsFolder: MIGRATIONS });
    log("migrations applied (already-applied ones are skipped)");
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  migrateNeon(process.env.DATABASE_URL).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
