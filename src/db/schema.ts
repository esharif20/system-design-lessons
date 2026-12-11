// Postgres schema. The first four tables are Better Auth's core tables (user, session, account,
// verification) with the column names its Drizzle adapter expects; the rest are ours.
import { sql } from "drizzle-orm";
import type { Prediction } from "@/src/contracts";
import type { StoredCard } from "@/src/progress/types";
import { bigint, boolean, customType, halfvec, index, integer, smallint, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // The GitHub login, for display only: a user can edit it through Better Auth's update-user, so
  // nothing may trust it. The owner gate reads account.account_id instead.
  login: text("login"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // One row per provider identity. For GitHub, account_id is the numeric user id from the verified
  // profile, which the owner gate trusts.
  (t) => [index("account_user_idx").on(t.userId), uniqueIndex("account_provider_account_uq").on(t.providerId, t.accountId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// One AI session: an attempt at a scenario. `day` is the UTC date it started, for the daily limit.
export const aiSession = pgTable(
  "ai_session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scenarioId: text("scenario_id").notNull(),
    day: text("day").notNull(), // YYYY-MM-DD, UTC
    createdAt: createdAt(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    graph: jsonb("graph"), // DesignGraph, set on submit
    dataModel: jsonb("data_model"), // DataModel, set on submit for scenarios graded by model (ADR 0009); null otherwise
    notesMd: text("notes_md"),
    componentNotes: jsonb("component_notes").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`), // by graph node id
    estimates: jsonb("estimates").$type<Record<string, number>>(),
    factsAsked: jsonb("facts_asked").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    // GH-87 review: when Clarify ended, set by the first missed-facts call. Before it, nothing that names
    // a fact that matters leaves the server; after it, Clarify answers earn no facts.
    clarifyDoneAt: timestamp("clarify_done_at", { withTimezone: true }),
    reviewTurns: integer("review_turns").notNull().default(0),
    // GH-58: guesses made before runs (Prediction[]), set on submit; context for the reviewer, never graded.
    predictions: jsonb("predictions").$type<Prediction[]>().notNull().default(sql`'[]'::jsonb`),
    transcript: jsonb("transcript").$type<{ role: "user" | "assistant"; text: string }[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [index("ai_session_user_day_idx").on(t.userId, t.day)],
);

// GH-63. How well a person knows each pattern, and when to review it (src/progress/).
export const mastery = pgTable(
  "mastery",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    patternId: text("pattern_id").notNull(),
    pKnown: real("p_known").notNull(),
    fsrs: jsonb("fsrs").$type<StoredCard>().notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.patternId] })],
);

// GH-63. Every problem run and capstone submit, append-only. The id is made by the browser, so a batch
// sent twice is counted once.
export const attempt = pgTable(
  "attempt",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemKind: text("item_kind", { enum: ["problem", "capstone", "slice"] }).notNull(),
    itemId: text("item_id").notNull(),
    patternIds: text("pattern_ids").array().notNull(),
    seed: integer("seed").notNull(),
    passed: boolean("passed").notNull(),
    ms: integer("ms").notNull(),
    hints: smallint("hints").notNull().default(0), // highest hint rung reached (GH-85)
    createdAt: createdAt(),
  },
  (t) => [index("attempt_user_item_idx").on(t.userId, t.itemId, t.createdAt)],
);

// The spend ledger, in integer microdollars (1 USD = 1,000,000). A row is reserved at its worst case
// before a model call and settled at the exact cost after it; open reservations count at their
// reserved amount so concurrent calls cannot pass a cap between reserve and settle.
export const ledger = pgTable(
  "ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    purpose: text("purpose").notNull(), // clarify | review | grade | ask | ingest
    model: text("model").notNull(),
    reservedMicros: bigint("reserved_micros", { mode: "number" }).notNull(),
    costMicros: bigint("cost_micros", { mode: "number" }), // null until settled
    status: text("status", { enum: ["reserved", "settled"] }).notNull().default("reserved"),
    usage: jsonb("usage"),
    createdAt: createdAt(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [index("ledger_created_idx").on(t.createdAt)],
);

// One row per budget alert sent, so each threshold emails once a month.
export const alertLog = pgTable(
  "alert_log",
  {
    month: text("month").notNull(), // YYYY-MM, UTC
    threshold: integer("threshold").notNull(), // percent of the monthly cap
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.month, t.threshold] })],
);

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

// The book index (ADR 0006): one row per section-sized chunk. Passages are owner-only (ADR 0008):
// only owner routes and local CLIs read `text`. Pages are PDF pages, as PageRef.page.
export const bookChunk = pgTable(
  "book_chunk",
  {
    id: text("id").primaryKey(),
    book: text("book").notNull(),
    chapter: integer("chapter").notNull(),
    section: text("section").notNull(),
    pageStart: integer("page_start").notNull(),
    pageEnd: integer("page_end").notNull(),
    printedPage: text("printed_page"),
    text: text("text").notNull(),
    context: text("context").notNull(),
    embedding: halfvec("embedding", { dimensions: 768 }),
    tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('english', context || ' ' || text)`),
  },
  (t) => [
    index("book_chunk_book_chapter_idx").on(t.book, t.chapter),
    index("book_chunk_embedding_idx").using("hnsw", t.embedding.op("halfvec_cosine_ops")),
    index("book_chunk_tsv_idx").using("gin", t.tsv),
  ],
);
