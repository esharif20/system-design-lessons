// Real book covers, by ISBN, from the Open Library Covers API. The images are linked, never stored in
// this repo; they identify the book the way any bookshop listing does. `default=false` makes a missing
// cover a 404, which the page can catch, instead of a blank 1x1 image.
const ISBN: Record<string, string> = {
  "ddia-1e": "9781449373320",
  "ai-engineering": "9781098166304",
};

export const coverUrl = (bookId: string): string | undefined =>
  ISBN[bookId] ? `https://covers.openlibrary.org/b/isbn/${ISBN[bookId]}-L.jpg?default=false` : undefined;
