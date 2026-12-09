import Link from "next/link";
import { homeCounts, shelf } from "@/src/home/counts";
import { HeroSim } from "@/src/home/HeroSim";
import { HowItWorks } from "@/src/home/HowItWorks";
import { Shelf } from "@/src/home/Shelf";

export default function Home() {
  const counts = homeCounts();
  return (
    <main className="flex-1">
      <section className="paper-grid border-b border-grid-major">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-20 lg:grid-cols-[1.05fr_1fr]">
          <div className="rise">
            <h1 className="text-balance text-5xl font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
              Design the system. Then run it<span className="text-accent">.</span>
            </h1>
            <p className="mt-5 max-w-md text-lg text-muted">
              Practise system design from the books. Draw a design, run it against a real simulator, then defend it.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/books/ddia-1e/ch01" className="border border-accent bg-accent px-5 py-2.5 font-medium text-paper transition-colors hover:bg-accent-hover hover:border-accent-hover">
                Start chapter 1
              </Link>
              <Link href="#books" className="border border-ink px-5 py-2.5 font-medium transition-colors hover:bg-ink hover:text-paper">
                Browse books
              </Link>
            </div>
            <p className="num mt-6 text-sm text-muted" data-testid="proof">
              {counts.books} {counts.books === 1 ? "book" : "books"} · {counts.scenarios} live {counts.scenarios === 1 ? "scenario" : "scenarios"} · free
            </p>
          </div>
          <HeroSim />
        </div>
      </section>

      <section id="books" className="mx-auto max-w-5xl scroll-mt-20 px-4 pt-20">
        <h2 className="mb-8 text-3xl">Books</h2>
        <Shelf books={shelf()} />
      </section>

      <section id="how-it-works" className="mx-auto max-w-3xl scroll-mt-20 px-4 pt-24">
        <h2 className="mb-8 text-3xl">How it works</h2>
        <HowItWorks />
      </section>
    </main>
  );
}
