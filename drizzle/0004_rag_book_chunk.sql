CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "book_chunk" (
	"id" text PRIMARY KEY NOT NULL,
	"book" text NOT NULL,
	"chapter" integer NOT NULL,
	"section" text NOT NULL,
	"page_start" integer NOT NULL,
	"page_end" integer NOT NULL,
	"printed_page" text,
	"text" text NOT NULL,
	"context" text NOT NULL,
	"embedding" halfvec(768),
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', context || ' ' || text)) STORED
);
--> statement-breakpoint
CREATE INDEX "book_chunk_book_chapter_idx" ON "book_chunk" USING btree ("book","chapter");--> statement-breakpoint
CREATE INDEX "book_chunk_embedding_idx" ON "book_chunk" USING hnsw ("embedding" halfvec_cosine_ops);--> statement-breakpoint
CREATE INDEX "book_chunk_tsv_idx" ON "book_chunk" USING gin ("tsv");