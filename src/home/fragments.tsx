// Interface fragments for "How it works": a small, honest piece of the real screen for each step.
// Server components. Every number is computed here: the Run fragment from analyse() on the hero's mini
// graph, the Reveal fragment from the chapter's fan-out model at Twitter's 2012 load.
//
// Each fragment plays as the visitor scrolls through its step. HowPin writes --p (0 to 1, the step's
// progress) on the shot; children marked .fx with --at (when they start) derive their own reveal from it
// in CSS, so the scroll moves only opacity, transforms and a stroke offset, with no React render.
import type { CSSProperties, ReactNode } from "react";
import { fanoutScene } from "@/src/explainer/model";
import { analyse } from "@/src/sim";
import { fmtMs } from "./heroModel";
import { MINI_GRAPH, miniCase } from "./miniSim";

export type Brief = { title: string; timeLimitMin: number; palette: string[] };

const at = (t: number) => ({ "--at": t }) as CSSProperties;

function Window({ title, children, meta }: { title: string; children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="frag" data-ui>
      <div className="frag-bar"><span>{title}</span>{meta}</div>
      <div className="frag-body">{children}</div>
    </div>
  );
}

// The evening-peak run: one database tips over; split in two, the same load passes.
const PEAK_RPS = 220;
const TARGET_MS = 200;
function runs() {
  const split = { ...MINI_GRAPH, nodes: MINI_GRAPH.nodes.map((n) => (n.id === "db" ? { ...n, params: { ...n.params, shards: 2 } } : n)) };
  const one = analyse(MINI_GRAPH, miniCase(PEAK_RPS));
  const two = analyse(split, miniCase(PEAK_RPS));
  const db = (r: typeof one) => r.nodes.find((x) => x.id === "db")?.utilisation ?? 0;
  return { one: { p99: one.ops.read.p99Ms, db: db(one) }, two: { p99: two.ops.read.p99Ms, db: db(two) } };
}

// The chapter's three fan-out designs at Twitter's load with one 30-million-follower account posting.
function ranking() {
  const f = { readsPerSecond: 300_000, postsPerSecond: 4_600, averageFollowers: 75, celebrityAudience: 30_000_000 };
  return (["read", "write", "hybrid"] as const).map((d) => ({ d, s: fanoutScene(d, f) }));
}
const DESIGN: Record<string, string> = { read: "Merge on read", write: "Fan out on write", hybrid: "Hybrid" };

// A bar on a log scale from 1 ms to 10 s, as a fraction of the track.
const logFrac = (ms: number) => Math.min(1, Math.max(0.04, Math.log10(Math.max(1, ms)) / 4));

const BOARD = {
  nodes: [
    // a zigzag, so the labels never collide even on a phone-width board
    { id: "client", label: "Client", x: 12, y: 28 },
    { id: "lb", label: "Load balancer", x: 31, y: 72 },
    { id: "app", label: "App", x: 52, y: 28 },
    { id: "cache", label: "Timeline cache", x: 80, y: 24 },
    { id: "db", label: "Post store", x: 80, y: 76 },
  ],
  edges: [["client", "lb"], ["lb", "app"], ["app", "cache"], ["app", "db"]],
};

export function Fragment({ n, brief }: { n: number; brief: Brief }) {
  switch (n) {
    case 1:
      return (
        <Window title="Brief" meta={<span className="frag-chip num">{brief.timeLimitMin} min</span>}>
          <p className="frag-h">{brief.title}</p>
          <ul className="frag-facts">
            {/* What the brief itself gives (GH-87): the rest is asked for in Clarify. */}
            <li className="fx" style={at(0.05)}><b className="num">50M</b><span>registered accounts</span></li>
            <li className="fx" style={at(0.15)}><b className="num">800</b><span>entries in a cached timeline</span></li>
            <li className="fx" style={at(0.25)}><b className="num">8 B</b><span>per cached entry</span></li>
            <li className="fx" style={at(0.35)}><b className="num">?</b><span>everything else: ask the interviewer</span></li>
          </ul>
          <p className="frag-ops fx" style={at(0.5)}>The operations: <b>post a message</b> and <b>read the home timeline</b>.</p>
        </Window>
      );
    case 2:
      return (
        <Window title="Clarify" meta={<span className="frag-chip num">2 / 10 facts</span>}>
          <p className="frag-bubble frag-me fx" style={at(0.05)}>How many accounts does a user follow?</p>
          <p className="frag-bubble fx" style={at(0.2)}>On average an account has 75 followers. A few accounts have millions.</p>
          <p className="frag-bubble frag-me fx" style={at(0.4)}>Do celebrity accounts post more often?</p>
          <p className="frag-bubble fx" style={at(0.55)}>Their posting rate is not higher.</p>
          <p className="frag-earn fx" style={at(0.7)}><span className="frag-plus num">+1</span> A fact that matters: it decides where the fan-out work goes.</p>
        </Window>
      );
    case 3: {
      const rows = [
        { k: "Evening peak reads a second", v: "6,944", x: 0.55 },
        { k: "Posts a second, daily average", v: "58", x: 0.47 },
        { k: "Peak timeline cache writes a second", v: "13,020", x: 0.42 },
      ];
      return (
        <Window title="Estimate" meta={<span className="frag-chip">checked by code</span>}>
          <ul className="frag-est">
            {rows.map((r, i) => (
              <li key={r.k} className="fx" style={at(0.05 + i * 0.2)}>
                <span className="frag-k">{r.k}</span>
                <span className="frag-v num">{r.v}</span>
                <span className="frag-band" aria-hidden="true"><i /><b style={{ "--x": r.x } as CSSProperties} /></span>
                <span className="frag-ok">Within band</span>
              </li>
            ))}
          </ul>
          <p className="frag-hint fx" style={at(0.7)}>Each figure lands inside a tolerance band, or the check says how far off it is.</p>
        </Window>
      );
    }
    case 4: {
      const pos = Object.fromEntries(BOARD.nodes.map((b) => [b.id, b]));
      return (
        <Window title="Draw" meta={<span className="frag-chip num">{brief.palette.length} part types</span>}>
          <div className="frag-board">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {BOARD.edges.map(([a, b], i) => (
                <line key={a + b} className="frag-wire" style={at(0.2 + i * 0.12)} pathLength={1} x1={pos[a].x} y1={pos[a].y} x2={pos[b].x} y2={pos[b].y} />
              ))}
            </svg>
            {BOARD.nodes.map((b, i) => (
              <span key={b.id} className="frag-node fx" style={{ ...at(i * 0.1), left: `${b.x}%`, top: `${b.y}%` }}>{b.label}</span>
            ))}
          </div>
          <p className="frag-hint fx" style={at(0.75)}>Typed parts and the arrows between them are what the simulator runs.</p>
        </Window>
      );
    }
    case 5: {
      const r = runs();
      return (
        <Window title="Run" meta={<span className="frag-chip num">{PEAK_RPS} req/s · p99 &lt; {TARGET_MS} ms</span>}>
          <ul className="frag-runs">
            <li className="fx" style={at(0.05)}>
              <span className="frag-k">One database</span>
              <span className="frag-bar-track"><i className="frag-bad-fill" style={{ "--w": logFrac(r.one.p99) } as CSSProperties} /></span>
              <span className="frag-v num frag-bad">{fmtMs(r.one.p99)}</span>
              <span className="frag-bad">Fails · database {Math.round(r.one.db * 100)}% busy</span>
            </li>
            <li className="fx" style={at(0.45)}>
              <span className="frag-k">Database split in two</span>
              <span className="frag-bar-track"><i className="frag-ok-fill" style={{ "--w": logFrac(r.two.p99) } as CSSProperties} /></span>
              <span className="frag-v num">{fmtMs(r.two.p99)}</span>
              <span className="frag-ok">Passes · database {Math.round(r.two.db * 100)}% busy</span>
            </li>
          </ul>
          <p className="frag-hint fx" style={at(0.75)}>p99 for a timeline read, from the simulator. Bars use a log scale.</p>
        </Window>
      );
    }
    case 6:
      return (
        <Window title="Reason" meta={<span className="frag-chip">typed or dictated</span>}>
          <p className="frag-line fx" style={at(0.05)}>Cache each user&apos;s timeline: a post costs about 75 writes, a read costs one.</p>
          <p className="frag-line fx" style={at(0.3)}>Accounts with millions of followers are merged in at read time instead.</p>
          <p className="frag-line fx" style={at(0.55)}>If the cache is lost, timelines are rebuilt from the post store.</p>
          <p className="frag-tags fx" style={at(0.75)}><span>trade-off</span><span>hot key</span><span>failure mode</span></p>
        </Window>
      );
    case 7: {
      const rows = ranking();
      return (
        <Window title="Reveal" meta={<span className="frag-chip">worst to best</span>}>
          <ol className="frag-rank">
            {rows.map(({ d, s }, i) => (
              <li key={d} className="fx" style={at(0.05 + i * 0.18)}>
                <span>{DESIGN[d]}</span>
                {s.overloaded
                  ? <span className="frag-bad num">{Math.round(s.util)}× over capacity</span>
                  : <span className="frag-ok num">p99 {fmtMs(s.readP99Ms)}</span>}
              </li>
            ))}
            <li className="frag-you fx" style={at(0.65)}><span>Yours, run beside them</span><span className="num">compare</span></li>
          </ol>
          <p className="frag-hint fx" style={at(0.8)}>The chapter&apos;s three designs at Twitter&apos;s 2012 load, one account with 30M followers.</p>
        </Window>
      );
    }
    default: {
      const rows = [["Trade-offs named", 0.9], ["Numbers used", 0.75], ["Failure modes", 0.5], ["Fits the test cases", 0.65]] as const;
      return (
        <Window title="Review and grade" meta={<span className="frag-chip">unvalidated</span>}>
          <p className="frag-bubble fx" style={at(0.05)}>You cached timelines. What happens when an account with millions of followers posts?</p>
          <ul className="frag-rubric">
            {rows.map(([k, w], i) => (
              <li key={k} className="fx" style={at(0.3 + i * 0.1)}>
                <span className="frag-k">{k}</span>
                <span className="frag-bar-track"><i style={{ "--w": w } as CSSProperties} /></span>
              </li>
            ))}
          </ul>
          <p className="frag-score fx" style={at(0.8)}><span className="num">7 / 10</span><span className="frag-hint">an example score on the rubric</span></p>
        </Window>
      );
    }
  }
}
