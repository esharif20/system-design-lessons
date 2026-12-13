"use client";
// The guided first run (GH-108): coach marks over build mode itself. The learner draws each arrow, the
// board's own reader says when it is in, the run is a real one, and every caption is made from its
// numbers. Nothing here calls a model.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { createPortal } from "react-dom";
import { useMedia } from "@/src/home/useMedia";
import type { BoardElement } from "@/src/scenario/board";
import type { BoardHandle } from "@/src/scenario/Whiteboard";
import { primary } from "@/src/ui/Button";
import CountUp from "@/src/ui/bits/CountUp";
import StepTransition from "@/src/ui/bits/StepTransition";
import { pathPreview } from "@/src/whiteboard/read/readBack";
import { runOf, traceRun } from "@/src/workings/traceRun";
import { carry, connect, disconnect, tidy } from "./board";
import { Coach } from "./Coach";
import { boxesOf, CACHE_LINK, chapterOf, DRAW, DRAWN, early, factsOf, hasLink, IN_REPLAY, isDraw, LINKS, linksIn, NAME, nextLink, paneOf, READ, say, sayTrace, STEPS, stepOf, STAGES, whyNot, type Link, type Pane, type Stage } from "./stages";
import { useReplay } from "./useReplay";
import type { Tour } from "./useTour";

export type GuideProps = {
  tour: Tour;
  graph: DesignGraph; // the part of the board this chapter runs
  elements: readonly BoardElement[];
  board: BoardHandle | null;
  cases: readonly TestCase[]; // and the requests it sends
  maxRequests: number; // the cap the runs were made with
  sims: readonly SimResult[]; // the latest run
  fresh: boolean; // the latest run is of the board as it stands
  held: boolean; // and it met every check
  busy: boolean;
  error: string | null;
  onRun: () => void;
  onCall: () => void;
  onEnd: () => void;
  onPane: (pane: Pane) => void;
  onFit: (boxes: readonly string[]) => void; // bring these into view, clear of whatever lies over the board
};

const box = (id: string) => `[data-box="${id}"]`;
const badge = (id: string) => `[data-badge="${id}"]`;
const TARGETS: Partial<Record<Stage, string[]>> = {
  parts: Object.keys(NAME).map(box),
  understood: ["[data-read-back] section"],
  run: ["[data-run]"],
  runWrite: ["[data-run]"],
  runCount: ["[data-run]"],
  p99: ['[data-check-id="redirect_p99"]'],
  follow: [box("app"), box("cache"), box("db")],
  made: ['[data-check-id="create_p99"]'],
  lag: ['[data-check="queue_lag_below"]'],
  boxes: [box("db"), badge("db")],
  cost: ['[data-check="monthly_cost_below"]'],
  checks: ["[data-results]"],
  real: ["[data-real] button"],
  verdict: ["[data-verdict]"],
  replay: ["[data-design-replay] > div"],
  event: ["[data-design-replay] > figcaption"],
  break: [box("app"), box("cache"), badge("cache")],
  broken: [box("db"), badge("db")],
  call: ["#call-it"],
};
// Excalidraw's phone toolbars lie over the small board. The tour picks the tool, so they wait for it to end.
// The read-back's list of paths would cover the top boxes, and its chips are wider than the boxes, so
// there the card says the paths itself and the boxes keep their names.
const ROOMY = `@media (max-width: 1023px) { ${[".App-toolbar", ".App-toolbar-container", ".App-bottom-bar", ".mobile-misc-tools-container", ".HintViewer", "[data-board-tools]", "[data-read-back] section", "[data-chip]", "div:has(> [data-read-back]) [data-badge]"].map((c) => `[data-touring] ${c}`).join(", ")} { display: none !important; } }`;
const REPLAY = ["[data-design-replay]"]; // the drawing and the slider under it
const TITLE: Record<Stage, string> = {
  parts: "The parts", connect: "Follow a click", understood: "What I understood", run: "Run it", p99: "How slow is slow?", follow: "Where did the time go?", boxes: "How busy is each box?",
  write: "Make a link", runWrite: "Run it again", made: "How long to make a link?", count: "Count the clicks", runCount: "Run all of it", lag: "How far behind are the counts?",
  cost: "What does it cost?", checks: "Did it hold?", real: "Run it for real", verdict: "Start with the verdict", replay: "One number a box", event: "Before, during and after", break: "Break it", broken: "Without the cache", mend: "Putting it back", call: "Call it",
};
const READS: ReadonlySet<Stage> = new Set(["p99", "follow", "boxes", "made", "lag", "cost", "checks", "real", "verdict", "replay", "event", "break", "broken", "mend"]);

// True while a pointer is down: an arrow still being drawn is not yet right or wrong.
function usePressing(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const on = () => setDown(true);
    const off = () => setDown(false);
    window.addEventListener("pointerdown", on, true);
    window.addEventListener("pointerup", off, true);
    window.addEventListener("pointercancel", off, true);
    return () => {
      window.removeEventListener("pointerdown", on, true);
      window.removeEventListener("pointerup", off, true);
      window.removeEventListener("pointercancel", off, true);
    };
  }, []);
  return down;
}

function Figure({ text, reduced }: { text: string; reduced: boolean }) {
  const [, before, n, after] = /^([^\d]*)([\d,.]+)(.*)$/.exec(text) ?? [];
  const plain = reduced || n === undefined;
  return (
    <p aria-hidden data-figure className="num mt-2 text-[1.75rem] font-semibold leading-tight text-ink">
      {plain ? text : <>{before}<CountUp key={text} to={Number(n.replaceAll(",", ""))} separator="," duration={0.7} />{after}</>}
    </p>
  );
}

export function Guide({ tour, graph, elements, board, cases, maxRequests, sims, fresh, held, busy, error, onRun, onCall, onEnd, onPane, onFit }: GuideProps) {
  const phone = useMedia("(max-width: 1023px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const pressing = usePressing();
  const ready = board !== null && graph.nodes.length > 0;
  const { stage: saved, go } = tour;
  const inReplay = IN_REPLAY.has(saved);
  const replay = useReplay(saved === "real" || inReplay);

  // An arrow removed later sends the learner back to draw it, then on to where they were.
  const chapter = chapterOf(saved);
  const links = linksIn(chapter);
  const missing = nextLink(graph, saved === "broken" || saved === "mend" ? links.filter((l) => l !== CACHE_LINK) : links);
  const stage: Stage = saved !== "parts" && ready && missing >= 0 ? DRAW[chapter] : saved;
  const at = nextLink(graph, links);
  const link = links[Math.max(at, 0)];
  const cached = hasLink(graph, CACHE_LINK);
  const shaped = stage === "broken" ? !cached : cached; // the board is the one this stage runs
  const ran = fresh && shaped;
  const facts = ran ? factsOf(cases, sims) : null;
  // The same seeded run once more, with the paths of a few clicks kept.
  const traced = useMemo(() => {
    if (stage !== "follow" || !ran || !sims[0]) return null;
    const r = traceRun({ graph, testCase: cases[0], maxRequests, ...runOf(sims[0]) });
    return "trace" in r ? sayTrace(r.trace) : null;
  }, [stage, ran, sims, graph, cases, maxRequests]);
  const said = stage === "follow" ? traced : facts && say(stage, facts, tour.base);
  const to = (s: Stage) => {
    if (inReplay && !IN_REPLAY.has(s)) (replay?.dialog as HTMLDialogElement | undefined)?.close?.();
    go(s, s === "broken" ? (facts ?? undefined) : undefined);
    onPane(paneOf(s));
  };

  // The arrow that has just gone in, shown solid for a moment before the next one is asked for.
  const [done, setDone] = useState<Link | null>(null);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 800);
    return () => clearTimeout(t);
  }, [done]);

  // The card's height and the results change the board's room from stage to stage.
  const fit = useRef(onFit);
  useEffect(() => { fit.current = onFit; }, [onFit]);
  const boxes = boxesOf(stage, done && isDraw(stage) ? done : link, phone).join(" ");
  useEffect(() => { if (ready) fit.current(boxes.split(" ")); }, [ready, stage, boxes]);
  // A panel opened on the last step is put away for the next.
  useEffect(() => board?.deselect?.(), [board, stage]);

  const drawing = ready && isDraw(stage);
  useEffect(() => {
    if (!drawing || !board) return;
    board.arrowTool?.(true);
    return () => board.arrowTool?.(false);
  }, [drawing, board]);
  // Pressing one box and then another draws the arrow between them, right or wrong, as a drag does.
  const { from, to: end } = link;
  useEffect(() => {
    if (!drawing || !board) return;
    board.connecting?.({ from, to: end, nameOf: (id) => NAME[id as keyof typeof NAME] ?? "this box", onConnect: (a, b) => board.edit?.((els) => connect(els, LINKS.find((l) => l.from === a && l.to === b) ?? { from: a, to: b }, true)) });
    return () => board.connecting?.(null);
  }, [drawing, board, from, end]);

  const reading = ready && stage === "understood";
  useEffect(() => {
    if (!reading || !board) return;
    board.showRead?.(true);
    return () => board.showRead?.(false);
  }, [reading, board]);

  // A drawn arrow carries every request until it is told which are its own.
  const bare = LINKS.some((l) => l.ops && graph.edges.some((e) => e.from === l.from && e.to === l.to && !e.ops));
  useEffect(() => {
    if (ready && bare && !pressing) board?.edit?.(carry);
  }, [ready, bare, pressing, board]);

  // The right arrow is in: the missed tries go, and after a chapter's last one it moves on.
  const was = useRef(at);
  useEffect(() => {
    if (!ready || pressing) return;
    const from = was.current;
    const landed = from >= 0 && (at < 0 || at > from);
    was.current = at;
    if (landed && stage !== "broken") {
      setDone(links[from]);
      board?.edit?.(tidy);
    }
    const then = DRAWN[saved];
    if (then && at < 0) go(then);
  }, [ready, pressing, at, board, saved, stage, go, links]);

  // The replay's dialog is open: what it shows is read inside it. Closed, at any point, the tour goes on.
  const opened = replay !== null;
  useEffect(() => {
    if (saved === "real" && opened) go("verdict");
    else if (inReplay && !opened) go("break");
  }, [saved, inReplay, opened, go]);

  // The board each stage runs, then the run. After a reload this is also how the numbers come back.
  useEffect(() => {
    if (!ready || isDraw(stage)) return;
    const read = READ[saved];
    if (saved === "broken" && cached) board?.edit?.((els) => disconnect(els, CACHE_LINK));
    else if (saved === "mend" && !cached) board?.edit?.((els) => connect(els, CACHE_LINK));
    else if (READS.has(saved) && !fresh && !busy && !error) onRun();
    else if (read && ran && !busy) go(read);
    else if (saved === "mend" && ran && held && !busy) {
      go("call");
      onCall();
    }
  }, [ready, saved, stage, cached, fresh, ran, held, busy, error, board, go, onRun, onCall]);

  const targets = isDraw(stage) ? [box(link.from), box(link.to), "[data-connect-handle] > :last-child", "[data-connect-note]"] : (TARGETS[stage] ?? []);
  const inPane = (paneOf(stage) === "runs" && ran) || (inReplay && replay?.head) ? targets[0] : undefined;
  useEffect(() => {
    if (!inPane) return;
    let grows: ResizeObserver | undefined;
    const t = setTimeout(() => {
      // The drawing stays in view over its slider. A phone has no room for all of it above the card, so
      // there the slider sits on the card, with the boxes the event is about over it.
      const [slider, card] = [document.querySelector(TARGETS.event![0]), document.querySelector("[data-coach]")];
      if (stage === "event" && slider && card) {
        if (phone) {
          const by = (top: number) => slider.closest("dialog")?.scrollBy?.({ top, behavior: "instant" });
          by(slider.getBoundingClientRect().bottom - card.getBoundingClientRect().top + 12);
          // The name of the event takes more lines than "Before", above the slider. Scrolled by as much,
          // the slider stays under the finger and the note under it stays clear of the card.
          let was = slider.getBoundingClientRect().height;
          grows = new ResizeObserver(() => {
            const now = slider.getBoundingClientRect().height;
            if (now !== was) by(now - was);
            was = now;
          });
          grows.observe(slider);
        } else slider.parentElement?.scrollIntoView?.({ block: "start" });
        return;
      }
      [...document.querySelectorAll(inPane)].find((e) => e.getBoundingClientRect().width > 0)?.scrollIntoView?.({ block: inReplay ? "start" : "nearest" });
    }, 60);
    return () => { clearTimeout(t); grows?.disconnect(); };
  }, [inPane, inReplay, stage, phone]);

  // What was wrong with the last try stays up while the next is drawn. Taking it away then would
  // change the card's height, and on a phone move the board under the finger.
  const judged = drawing && !pressing ? (whyNot(elements, link) ?? early(graph, links)) : drawing ? undefined : null;
  const [lastWhy, setLastWhy] = useState<string | null>(null);
  if (judged !== undefined && judged !== lastWhy) setLastWhy(judged);
  const why = judged === undefined ? lastWhy : judged;
  // It also takes room from a phone's board, which is fitted again; never mid-drag, as it only changes after one.
  const told = !!why;
  useEffect(() => { if (ready) fit.current(boxes.split(" ")); }, [ready, told, boxes]);
  const rps = cases[0]?.load.rps.toLocaleString("en-GB");
  const rate = (op: string) => Math.round((cases[0]?.load.rps ?? 0) * (cases[0]?.load.operations.find((o) => o.name === op)?.share ?? 0)).toLocaleString("en-GB");
  const paths = pathPreview(graph, cases[0]?.load.operations ?? []);
  const redirect = paths.find((p) => p.kind === "read");
  const waiting = busy ? "Running…" : "Getting the board ready…";
  const next = (label: string, s: Stage, off = false) => <button type="button" onClick={() => to(s)} disabled={off} className={primary("md")}>{label}</button>;

  let text: ReactNode;
  let action: ReactNode = null;
  switch (stage) {
    case "parts":
      text = "A whole short link service, set out but not connected. You build it in three parts: follow a click, make a link, then count the clicks. Each part ends with a real run.";
      action = next("Start connecting", "connect", !ready);
      break;
    case "connect":
    case "write":
    case "count":
      text = <><b className="block">{NAME[link.from]} → {NAME[link.to]}</b>{link.why} Drag from the blue handle on <b>{NAME[link.from]}</b> to <b>{NAME[link.to]}</b>, or press one and then the other.</>;
      action = <button type="button" onClick={() => board?.edit?.((els) => connect(tidy(els), link))} className="min-h-11 rounded-lg border border-accent bg-paper px-5 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-paper">Show me</button>;
      break;
    case "understood":
      text = <>The board says back what it will run. A {redirect?.op ?? "request"} goes to the hot links in memory, and on to the database only when its link is not there. That is what your arrows mean.</>;
      action = next("That is right", "run");
      break;
    case "run":
      text = busy ? waiting : <>Press <b>Run <span className="max-sm:hidden">the </span>checks</b>. It sends {rps} requests a second through your arrows, in a real simulator in this browser.</>;
      break;
    case "runWrite":
      text = busy ? waiting : <>Press <b>Run again</b>. The clicks come as before, with {rate("create")} new links a second beside them.</>;
      break;
    case "runCount":
      text = busy ? waiting : <>Press <b>Run again</b>. This is the full problem: {rps} requests a second, one in eleven of them a message holding ten clicks.</>;
      break;
    case "real":
      text = <>The checks came from a model of your boxes. Press <b>Run for real</b>: your cache and your queue now run as real code, and the other boxes are counted. It plays the case where the click store goes down.</>;
      action = <button type="button" onClick={() => to("break")} className="min-h-11 rounded-lg border border-grid-major bg-paper px-5 text-sm font-semibold text-ink transition-colors hover:border-ink">Not now</button>;
      break;
    case "verdict":
      text = replay?.head ? <>Yours says <b>{replay.head}</b>. The line under it says what happened and what that did to your requests{replay.head === "Holds" && ", and which box came closest to full"}.</> : "Sending 100,000 requests through your design. The verdict comes first…";
      action = next("Next", "replay", !replay?.head);
      break;
    case "replay":
      text = "Your own design, played over the length of the test. Each box shows one number: how busy it is, how often a cache has the answer (hits), or how many messages wait in a queue. Red means the box is down or cannot keep up.";
      action = next("Next", replay?.event ? "event" : "break", !replay?.head);
      break;
    case "event":
      text = <>The orange bar marks when the click store is down. Drag the slider from before it, to during, to after, and watch <b>{NAME.queue}</b>: clicks pile up there while the store is away. Once it is back, the workers start on what is waiting.</>;
      action = <button type="button" onClick={() => to("break")} className={primary("md")}>Close and go on</button>;
      break;
    case "break":
      text = "Your design holds. Now see what the cache was doing: take its arrow away and send the same load.";
      action = next("Remove the cache arrow", "broken", !facts);
      break;
    case "mend":
      text = ran && !held ? "This board no longer meets every check, so there is nothing to call yet. Change it and run it again, then press Call it." : "The cache arrow goes back, and the same load runs once more.";
      action = ran && !held ? <button type="button" onClick={onEnd} className={primary("md")}>Finish the tour</button> : null;
      break;
    case "call":
      text = "The last step is yours: say how much more load this design takes and which box gives way first. The run marks you.";
      action = <button type="button" onClick={onEnd} className={primary("md")}>Make my call</button>;
      break;
    default: {
      text = said?.text ?? waiting;
      const after: Partial<Record<Stage, [string, Stage]>> = { p99: ["Next", "follow"], follow: ["Next", "boxes"], boxes: ["Make a link", "write"], made: ["Count the clicks", "count"], lag: ["Next", "cost"], cost: ["Next", "checks"], checks: ["Next", "real"], broken: ["Put it back", "mend"] };
      const [label, s] = after[stage]!;
      action = next(label, s, !said);
    }
  }

  const coach = (
    <Coach targets={targets} inDialog={inReplay} clearOf={stage === "verdict" ? undefined : REPLAY} path={drawing && !pressing} done={done ? [box(done.from), box(done.to)] : undefined} dim={stage !== "understood" && stage !== "call" && !inReplay} reduced={reduced}>
      <style>{ROOMY}</style>
      <section aria-label="Guided first run">
        <div className="flex items-center gap-3">
          <p className="t-caption shrink-0">Step <span className="num">{stepOf(stage)}</span> of <span className="num">{STEPS}</span></p>
          <ol aria-hidden className="flex flex-1 gap-1">
            {Array.from({ length: STEPS }, (_, i) => <li key={i} className={`h-1 flex-1 rounded-full ${i < stepOf(stage) ? "bg-accent" : "bg-grid-major"}`} />)}
          </ol>
          <button type="button" onClick={onEnd} className="-my-2 min-h-11 shrink-0 px-1 text-[0.8125rem] font-medium text-muted underline underline-offset-4 hover:text-ink">Skip the tour</button>
        </div>
        <div aria-live="polite">
          <StepTransition at={STAGES.indexOf(stage) * 100 + Math.max(at, 0)} still={reduced}>
          <h2 className="t-title mt-2">{TITLE[stage]}</h2>
          {said && <Figure text={said.figure} reduced={reduced} />}
          <p className="t-ui mt-1.5 text-pretty">{text}</p>
          {stage === "understood" && (
            <ul data-paths aria-label="How each request travels" className="t-caption mt-2 grid gap-1 text-ink lg:hidden">
              {paths.map((p) => <li key={p.op}><b>{p.op}</b>: {p.path}</li>)}
            </ul>
          )}
          </StepTransition>
          {why && <p data-why className="t-ui mt-3 rounded-lg bg-accent-tint px-3 py-2 text-ink">{why}</p>}
          {error && <p className="t-ui mt-2 text-bad">{error}</p>}
        </div>
        {(action || error) && (
          <div className="mt-4 flex items-center justify-between gap-3">
            {isDraw(stage) ? <p className="t-caption">Arrow <span className="num">{Math.max(at, 0) + 1}</span> of <span className="num">{LINKS.length}</span></p> : <span />}
            {error ? <button type="button" onClick={onRun} disabled={busy} className={primary("md")}>Try again</button> : action}
          </div>
        )}
      </section>
    </Coach>
  );
  // An open dialog is over everything outside it, so the card goes inside.
  return inReplay && replay ? createPortal(coach, replay.dialog) : coach;
}
