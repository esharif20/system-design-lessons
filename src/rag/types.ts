// The RAG contract (plan.md "M4 contract"). Retrieval sits behind Retriever so swapping the store
// touches src/rag only (ADR 0006). Book text lives only in the database and /private/tmp/sdm-book.

// One indexed passage. Pages are PDF pages, as PageRef.page; printedPage is the label printed on the
// page when the PDF has one.
export type Chunk = {
  id: string;
  book: string;
  chapter: number;
  section: string;
  pageStart: number;
  pageEnd: number;
  printedPage?: string;
  text: string;
  context: string; // one sentence placing the chunk in its chapter
};

export type Hit = Omit<Chunk, "context"> & { score: number; rank: number };

export type RetrieveOpts = { book: string; chapter?: number; k?: number; mode?: "hybrid" | "keyword" | "vector" };

export interface Retriever {
  retrieve(query: string, opts: RetrieveOpts): Promise<Hit[]>;
}

// Reciprocal rank fusion constant: a hit's fused score is the sum over lists of 1 / (RRF_K + rank).
export const RRF_K = 60;
