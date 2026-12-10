// `pnpm rag:cite`; HELP below lists the options. Exits 1 when any claim is unsupported or cites the wrong section or page.
import { safeError } from "../errors";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { embed } from "ai";
import { resendMailer, type Mailer } from "@/src/budget/alerts";
import type { Db } from "@/src/db";
import { EMBED_MODEL, normalise, queryText } from "../embed";
import { SCRATCH_DIR } from "../pdf";
import { EMBED_DIMS } from "../store";
import { JUDGE_MODEL, runCite } from "./check";
import { loadClaims } from "./load";

export const HELP = `pnpm rag:cite [--book ddia-1e] [--chapter 1,2] [--yes] [--max-gbp 0.5] [--cache <file>] [--pages]

Checks the claims in content/ against the book. Without --yes it only counts them and estimates the cost.
--chapter  covers a chapter's lesson, terms, scenarios, scenes and diagrams, and every practice
           problem line (content/problems) that cites that chapter.
--pages    prints PDF pages for the owner's local run; ignored when CI is set (public logs).`;

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export async function citeMain(argv: string[], db: Db): Promise<number> {
  const value = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (argv.includes("--help")) {
    console.log(HELP);
    return 0;
  }
  try {
    const book = value("book") ?? "ddia-1e";
    if (!/^[a-z0-9][a-z0-9-]*$/.test(book)) throw new Error("--book must be a book id");
    const maxGbp = Number(value("max-gbp") ?? 0.5);
    if (!Number.isFinite(maxGbp) || maxGbp < 0) throw new Error("--max-gbp must be a number");
    const chapters = value("chapter")?.split(",").map(Number);
    if (chapters?.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("--chapter must be chapter numbers, e.g. 1,2");
    const claims = await loadClaims(process.cwd(), book, chapters);
    const cacheFile = path.resolve(value("cache") ?? path.join(SCRATCH_DIR, `cite-verdicts-${book}.json`)); // hashes and verdicts only
    const mailer: Mailer = process.env.RESEND_API_KEY ? resendMailer() : { send: async ({ subject }) => console.log(`budget alert: ${subject}`) };
    const yes = argv.includes("--yes");
    const google = yes ? createGoogle({ apiKey: need("GEMINI_API_KEY") }) : undefined;
    const r = await runCite(
      {
        db,
        mailer,
        print: (l) => console.log(l),
        embedQuery: async (q) => {
          const e = await embed({ model: google!.embedding(EMBED_MODEL), value: queryText(q), providerOptions: { google: { outputDimensionality: EMBED_DIMS } }, maxRetries: 1 });
          return { vector: normalise(e.embedding), tokens: e.usage?.tokens };
        },
        model: createAnthropic({ apiKey: yes ? need("ANTHROPIC_API_KEY") : "unused" })(JUDGE_MODEL),
        cache: {
          load: async () => {
            try {
              return JSON.parse(await readFile(cacheFile, "utf8"));
            } catch {
              return {};
            }
          },
          save: async (c) => {
            await mkdir(path.dirname(cacheFile), { recursive: true });
            await writeFile(cacheFile, JSON.stringify(c));
          },
        },
      },
      { book, claims, yes, maxGbp, pages: argv.includes("--pages") && !process.env.CI },
    );
    return r.failures.length ? 1 : 0;
  } catch (e) {
    console.error(safeError(e));
    return 1;
  }
}
