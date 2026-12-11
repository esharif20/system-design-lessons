import { primary } from "@/src/ui/Button";
import Link from "next/link";
import "@/src/home/home.css";
import { chapterCards } from "@/src/book/chapters";
import { loadBook, loadScenario } from "@/src/content";
import { homeCounts, shelf } from "@/src/home/counts";
import { loadProblems } from "@/src/problems/load";
import { realSystems } from "@/src/practice/data";
import { HeroDots } from "@/src/home/HeroDots";
import { HeroScene } from "@/src/home/HeroScene";
import { HeroTitle } from "@/src/home/HeroTitle";
import { HowItWorks } from "@/src/home/HowItWorks";
import { Shelf, type ChapterRow } from "@/src/home/Shelf";
import CountUp from "@/src/ui/bits/CountUp";
import { TourLauncher } from "@/src/tour/TourLauncher";
import { loopSteps, SLICE_HREF, TOUR_SLICE } from "@/src/home/loop";

export default function Home() {
  const counts = homeCounts();
  const problems = loadProblems().length;
  const systems = realSystems().length;
  const books = shelf();
  const chapters: Record<string, ChapterRow[]> = {};
  for (const b of books) if (b.href) chapters[b.id] = chapterCards(loadBook(b.id)).map(({ n, title, summary, live, href }) => ({ n, title, summary, live, href }));
  const sc = loadScenario("ddia-1e.1.home-timeline");
  const slice = loadScenario(TOUR_SLICE);
  const tour = { graph: slice.referenceSolutions.find((r) => r.id === "cache-aside")!.graph, testCase: slice.testCases[0] };
  const brief = { title: sc.title, timeLimitMin: sc.timeLimitMin, palette: sc.palette as string[] };

  return (
    <main className="home">
      <section className="home-hero paper-grid">
        <HeroDots />
        <div className="home-frame home-hero-grid">
          <div className="home-hero-copy">
            <HeroTitle />
            <p className="home-lede">Draw a design, say where it breaks and which box goes first, then let a real simulator mark you.</p>
            <div className="home-hero-actions">
              <Link href={SLICE_HREF} className={primary("lg")}>Call it on the URL shortener</Link>
              <TourLauncher graph={tour.graph} testCase={tour.testCase} className="home-ghost" />
            </div>
            <p className="home-proof" data-testid="proof" aria-label={`${systems} real systems · ${counts.books} ${counts.books === 1 ? "book" : "books"} · ${counts.scenarios} live ${counts.scenarios === 1 ? "scenario" : "scenarios"} · ${problems} practice problems · free`}>
              <span aria-hidden="true" className="num"><CountUp to={systems} duration={1.2} /></span> <Link href="/practice/slices" className="underline decoration-grid-major underline-offset-4 hover:text-ink">real systems</Link> · <span aria-hidden="true" className="num"><CountUp to={counts.books} duration={1.2} /></span> {counts.books === 1 ? "book" : "books"} · <span aria-hidden="true" className="num"><CountUp to={counts.scenarios} duration={1.2} /></span> live {counts.scenarios === 1 ? "scenario" : "scenarios"} · <span aria-hidden="true" className="num"><CountUp to={problems} duration={1.2} /></span> <Link href="/practice" className="underline decoration-grid-major underline-offset-4 hover:text-ink">practice problems</Link> · <Link href="/labs" className="underline decoration-grid-major underline-offset-4 hover:text-ink">labs</Link> · free
            </p>
          </div>
          <div className="home-hero-scene">
            <HeroScene />
          </div>
        </div>
      </section>

      <section id="the-loop" className="home-frame home-band">
        <h2>Draw. Run. Call it. Mark.</h2>
        <ol className="home-loop">
          {loopSteps.map((l) => (
            <li key={l.title}>
              <h3>{l.title}</h3>
              <p>{l.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="books" className="home-frame home-band">
        <h2>Books and chapters</h2>
        <p className="home-lede" style={{ marginBottom: 24 }}>Each chapter teaches one idea from the book, then hands you a scenario to draw and run.</p>
        <Shelf books={books} chapters={chapters} />
      </section>

      <section id="how-it-works" className="home-frame home-band">
        <h2>How it works</h2>
        <HowItWorks brief={brief} />
      </section>
    </main>
  );
}
