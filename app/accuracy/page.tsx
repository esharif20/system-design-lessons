// "How accurate is this?" (GH-114): what the simulator does, where its numbers come from, how it is
// checked and how far to trust it. Static; the sources are read from the catalogue itself.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { COMPONENT_TYPES } from "@/src/contracts/components";
import { TYPE_LABEL, profileName } from "@/src/scenario/componentMeta";
import { allProfiles, type Profile } from "@/src/sim/catalogue";
import { factsFor, num, parseSource, range, type Service } from "@/src/workings/facts";
import { loadMeasured, type Measured } from "@/src/workings/measured";
import { SourceLink } from "@/src/workings/SourceLink";

export const metadata: Metadata = {
  title: "How accurate is this?",
  description: "What the simulator does, where its numbers come from, how it is tested and how far to trust it.",
};

const REPO = "https://github.com/esharif20/system-design-lessons/blob/main";

const CHECKS = [
  { what: "One worker at 80% busy", theory: "The M/M/1 formula: 50 ms mean, 230 ms p99", held: "Mean within 5%, p99 within 10%", file: "src/sim/des/index.test.ts" },
  { what: "Four workers sharing a line", theory: "The Erlang C formula for the average wait", held: "Mean within 5%", file: "src/sim/des/index.test.ts" },
  { what: "The quick estimate on the board", theory: "The same two formulas, worked out without simulating", held: "Within 1%", file: "src/sim/analytical.test.ts" },
  { what: "A followed request", theory: "Network, waiting and service at each box add up to its total", held: "Within 1 ms", file: "src/sim/des/trace.test.ts" },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid gap-x-10 gap-y-4 border-t border-grid-major py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:py-14">
      <h2 id={`${id}-title`} className="t-h2">{title}</h2>
      <div className="t-body grid min-w-0 content-start gap-4 [&>p]:max-w-[68ch]">{children}</div>
    </section>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) => (
  <div>
    <h3 className="t-title">{title}</h3>
    <ul className="mt-2 grid list-disc gap-2 ps-5 marker:text-muted">{items.map((i) => <li key={i}>{i}</li>)}</ul>
  </div>
);

const ms = (s: Service) => <><span className="num">{num(s.typical)} ms</span>{s.low !== s.high && <> (<span className="num">{range(s)}</span>)</>}</>;

// Every distinct source a profile's numbers cite, each with what it is for.
function sourcesOf(p: Profile): { use: string; raw: string }[] {
  const all = p.llm
    ? [{ use: "Speed", raw: p.llm.ttftMs.source }, { use: "Price", raw: p.llm.usdPerMInputTokens.source }, { use: "Calls at once", raw: p.defaults.source }]
    : [
        { use: "Reads", raw: p.readMs.source },
        { use: "Writes", raw: p.writeMs.source },
        { use: "Calls at once", raw: p.defaults.source },
        { use: "Price", raw: p.usdPerCall.typical > 0 ? p.usdPerCall.source : p.usdPerInstanceMonth.source },
        ...(p.missPenaltyMs ? [{ use: "Trip to the origin on a miss", raw: p.missPenaltyMs.source }] : []),
        ...(p.indexLagMs ? [{ use: "Delay before a write is searchable", raw: p.indexLagMs.source }] : []),
      ];
  return all.filter((s, i) => parseSource(s.raw).href && all.findIndex((x) => x.raw === s.raw) === i);
}

function Comparison({ measured }: { measured: Measured }) {
  return (
    <>
      <p>Measured on {measured.measuredOn}, on {measured.machine}.</p>
      <div className="overflow-x-auto rounded-[10px] border border-grid-major" tabIndex={0} role="region" aria-label="Simulated against measured">
        <table className="t-ui w-full border-collapse">
          <thead>
            <tr className="border-b border-grid-major text-left">
              <th scope="col" className="px-3 py-2 font-semibold">What</th>
              {["Simulated", "Measured", "Off by"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-right font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {measured.rows.map((r) => (
              <tr key={`${r.component} ${r.metric}`} className="border-b border-grid-fine last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-normal">{r.component}, {r.metric}</th>
                <td className="num px-3 py-2 text-right">{num(r.simulated)} {r.unit}</td>
                <td className="num px-3 py-2 text-right">{num(r.measured)} {r.unit}</td>
                <td className="num px-3 py-2 text-right">{Math.round(Math.abs(r.simulated / r.measured - 1) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function AccuracyPage() {
  const measured = loadMeasured();
  const profiles = allProfiles().filter((p) => p.type !== "client" && p.id !== "generic");
  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-[75rem] px-[clamp(16px,2.5vw,40px)] pb-8 pt-10 lg:pt-16">
        <h1 className="t-h1">How accurate is this?</h1>
        <p className="t-lede mt-3 max-w-[60ch]">
          Trust it to tell you which of two designs is better and which box fills up first. Treat any single number as
          right to within roughly 20–50%.
        </p>

        <div className="mt-10">
          <Section id="simulated" title="What a run does">
            <p>
              Requests arrive one at a time, at random moments, at the rate the problem sets. At each box a request
              takes a free work slot or waits in line for one. How long it is served for is drawn at random around that
              box&rsquo;s typical time. Nothing is scored by a rule of thumb: the latencies are what those requests added
              up to. The same design and seed always give the same result.
            </p>
            <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
              <List title="Simulated" items={["Waiting in line at every box, and lines that keep growing past 100%", "Calls made in order, at the same time, or without waiting for a reply", "Cache hits and misses, replicas, shards and queue consumers", "Network trips between boxes", "Bursts, rate limits, and boxes that slow down or fail"]} />
              <List title="Left out" items={["Retries, timeouts and connection limits", "Garbage collection pauses and cold starts", "Slow queries, locks and hot keys", "Memory, disk and bandwidth running out", "The trip across the internet from the user to your front door"]} />
            </div>
          </Section>

          <Section id="trust" title="How far to trust it">
            <p>
              <strong className="font-semibold">Rankings are reliable.</strong> Two designs run under the same load with
              the same assumptions, so an error in an assumption shifts both and the order usually stands.
            </p>
            <p>
              <strong className="font-semibold">Absolute numbers are rough,</strong> within roughly 20–50% of a real
              deployment. Your queries, payloads and hardware move them more than anything on this page. Measure before
              you buy machines.
            </p>
          </Section>

          <Section id="tests" title="How it is tested">
            <p>
              For simple systems, queueing theory gives the exact answer. Automated tests run those systems through the
              simulator and fail if it drifts from the formula. They show the simulation is sound; they cannot show
              that an assumption about Redis is right.
            </p>
            <ul className="border-b border-grid-fine">
              {CHECKS.map((c) => (
                <li key={c.what} className="grid gap-x-6 gap-y-0.5 border-t border-grid-fine py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
                  <span className="t-ui font-medium">{c.what}</span>
                  <span className="t-ui">{c.theory}</span>
                  <span className="t-ui"><a href={`${REPO}/${c.file}`} className="text-accent underline underline-offset-2 hover:text-accent-hover">{c.held}</a></span>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="measured" title="Against real machines">
            {measured ? <Comparison measured={measured} /> : <p>We have not yet run these designs on real machines to compare. When we do, the simulated and measured numbers will be listed here side by side.</p>}
          </Section>

          <Section id="sources" title="Where the numbers come from">
            <p>
              Each product has a low, typical and high value, set from the pages below. They are our estimates from
              published documentation, benchmarks and price lists, not our own measurements. Cache hit rates depend on your traffic, so
              those are assumptions you can change on the box.
            </p>
            {COMPONENT_TYPES.filter((t) => profiles.some((p) => p.type === t)).map((t) => (
              <div key={t} className="border-t border-grid-major pt-4">
                <h3 className="t-title">{TYPE_LABEL[t]}</h3>
                {profiles.filter((p) => p.type === t).map((p) => {
                  const f = factsFor({ id: "x", type: p.type, profile: p.id, params: {} })!;
                  return (
                    <div key={p.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
                      <div className="t-ui">
                        <p className="font-medium">{profileName(p.id)}</p>
                        {f.sameService ? <p>{ms(f.read)}</p> : <><p>Read {ms(f.read)}</p><p>Write {ms(f.write)}</p></>}
                      </div>
                      <ul className="t-caption grid content-start gap-1 [overflow-wrap:anywhere]">
                        {sourcesOf(p).map((s) => <li key={s.raw}><span className="text-ink">{s.use}.</span> <SourceLink source={parseSource(s.raw)} /></li>)}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ))}
            <p>Boxes on the generic profile are plain teaching models with round numbers, and stand for no product.</p>
          </Section>
        </div>
      </div>
    </main>
  );
}
