import type { Metadata } from "next";
import Link from "next/link";
import { catalogue } from "@/src/practice/data";
import { TodayList } from "@/src/progress/TodayList";

export const metadata: Metadata = { title: "Today", description: "What to practise today: reviews that are due and one new problem." };

export default function TodayPage() {
  const { patterns, problems } = catalogue();
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto grid w-full max-w-3xl gap-8 px-[clamp(16px,2.5vw,40px)] pb-16 pt-8 lg:pt-12">
        <header>
          <h1 className="t-h1">Today</h1>
          <p className="t-lede mt-2">A few minutes of practice, chosen from what you have done. Or <Link href="/practice" className="text-accent underline">pick your own</Link>.</p>
        </header>
        <TodayList patterns={patterns.map(({ id, title, needs }) => ({ id, title, needs }))} problems={problems.map(({ id, title, pattern }) => ({ id, title, pattern }))} />
      </div>
    </main>
  );
}
