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
  if (!isOwner(user)) return <p className="text-[15px] text-neutral-600">Ask the book is for the site owner only.</p>;
  return <AskForm />;
}

export default function AskPage() {
  if (!askEnabled(process.env)) notFound(); // local only (src/rag/enabled.ts)
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto w-full max-w-3xl px-[clamp(16px,2.5vw,40px)] pb-16 pt-8 lg:pt-12">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Ask the book</h1>
        <p className="mt-2 text-[15px] text-neutral-600">
          Answers come only from retrieved passages. Each sentence cites its passages; click a citation to read it.
        </p>
        <div className="mt-6">
          <Suspense fallback={<p className="text-[15px] text-neutral-500">Checking who you are…</p>}>
            <OwnerOnly />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
