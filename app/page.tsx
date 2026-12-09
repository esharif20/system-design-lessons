import Link from "next/link";
import "@/src/home/home.css";
import { chapterCards } from "@/src/book/chapters";
import { loadBook, loadScenario } from "@/src/content";
import { homeCounts, shelf } from "@/src/home/counts";
import { HeroScene } from "@/src/home/HeroScene";
import { HowItWorks } from "@/src/home/HowItWorks";
import { Shelf, type ChapterRow } from "@/src/home/Shelf";
import CountUp from "@/src/ui/bits/CountUp";
import SplitText from "@/src/ui/bits/SplitText";

export default function Home() {
  const counts = homeCounts();
  const books = shelf();
  const chapters: Record<string, ChapterRow[]> = {};
  for (const b of books) if (b.href) chapters[b.id] = chapterCards(loadBook(b.id)).map(({ n, title, summary, live, href }) => ({ n, title, summary, live, href }));
  const sc = loadScenario("ddia-1e.1.home-timeline");
  const brief = { title: sc.title, timeLimitMin: sc.timeLimitMin, palette: sc.palette as string[] };

  return (
    <main className="home">
      <section className="home-hero paper-grid">
        <div className="home-frame home-hero-grid">
          <div className="home-hero-copy">
            <SplitText tag="h1" text="Design the system. Then run it." className="home-h1" trigger="load" textAlign="left" splitType="words" effect="rise" />
            <p className="home-lede">Practise system design from the books. Draw a design, run it against a real simulator, then defend it.</p>
            <div className="home-cta">
              <Link href="/books/ddia-1e/ch01" className="home-primary">Start chapter 1</Link>
            </div>
            <p className="home-proof num" data-testid="proof" aria-label={`${counts.books} ${counts.books === 1 ? "book" : "books"} · ${counts.scenarios} live ${counts.scenarios === 1 ? "scenario" : "scenarios"} · free`}>
              <span aria-hidden="true"><CountUp to={counts.books} duration={1.2} /></span> {counts.books === 1 ? "book" : "books"} · <span aria-hidden="true"><CountUp to={counts.scenarios} duration={1.2} /></span> live {counts.scenarios === 1 ? "scenario" : "scenarios"} · free
            </p>
          </div>
          <div className="home-hero-scene">
            <HeroScene />
          </div>
        </div>
      </section>

      <section id="books" className="home-frame home-band">
        <h2>Books</h2>
        <Shelf books={books} chapters={chapters} />
      </section>

      <section id="how-it-works" className="home-frame home-band">
        <h2>How it works</h2>
        <HowItWorks brief={brief} />
      </section>
    </main>
  );
}
