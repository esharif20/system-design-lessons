import { defineConfig } from "drizzle-kit";

// `pnpm drizzle-kit generate` writes SQL into drizzle/ from the schema; it needs no database.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
