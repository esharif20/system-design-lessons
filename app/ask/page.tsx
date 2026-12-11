// Ask the book: owner only (ADR 0006, 0008). The shell is static; who is asking is read inside
// Suspense, and nobody else gets the form. The API refuses them too.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getSessionUser, isOwner } from "@/src/auth";
import { AskForm } from "@/src/rag/AskForm";
import { askEnabled } from "@/src/rag/enabled";

export const metadata: Metadata = { title: "Ask the book", robots: { index: false, follow: false } };

async function OwnerOnly() {
  const user = await getSessionUser(await headers());
  if (!isOwner(user)) return <p className="t-ui text-muted">Ask the book is for the site owner only.</p>;
  return <AskForm />;
}

export default function AskPage() {
  if (!askEnabled(process.env)) notFound(); // local only (src/rag/enabled.ts)
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto w-full max-w-3xl px-[clamp(16px,2.5vw,40px)] pb-16 pt-8 lg:pt-12">
        <h1 className="t-h1">Ask the book</h1>
        <p className="t-lede mt-3 max-w-[60ch] text-muted">
          Answers come only from retrieved passages. Each sentence cites its passages; click a citation to read it.
        </p>
        {/* The form is the rag lane's (src/rag/AskForm); its field and button take the site's styles from
            here, so /ask matches every other page without touching that file. */}
        <div className="mt-6 rounded-[10px] bg-paper p-5 sm:p-6 [&_textarea]:resize-none! [&_textarea]:border-grid-major! [&_textarea]:bg-paper! [&_textarea]:focus:border-accent! [&_form>button]:inline-flex! [&_form>button]:min-h-11! [&_form>button]:items-center! [&_form>button]:bg-accent! [&_form>button]:px-5! [&_form>button]:font-semibold! [&_form>button]:shadow-[0_1px_2px_rgb(20_24_31/0.16),0_4px_12px_-6px_rgb(0_74_221/0.45)]! [&_form>button]:transition-[background-color,transform]! [&_form>button]:hover:bg-accent-hover! [&_form>button]:active:scale-[0.97]!">
          <Suspense fallback={<p className="t-ui text-muted">Checking who you are…</p>}>
            <OwnerOnly />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
