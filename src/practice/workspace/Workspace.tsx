"use client";
// The practice workspace (GH-83): one screen, no page scroll. A top bar; a 360px left panel with
// Brief, Hints, Approaches and Runs; the board in the centre with the palette as a rail; a bar docked
// under the board (the run bar, or a question in the formats that ask one); a results drawer after a
// run; the inspector floating on the right only while something is selected. On phones the three
// parts are tabs (Problem, Board, Result) with a sticky bottom bar, and the inspector is a bottom sheet.
// Every panel stays mounted when hidden, so a hint or a half-typed answer survives a tab switch.
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

export type Frame = {
  id: string;
  title: string;
  pattern: string;
  tier: string;
  minutes: number;
  brief: ReactNode;
  prev?: { id: string; title: string };
  next?: { id: string; title: string };
};

export type Tab = "brief" | "hints" | "approaches" | "runs";
export type PhoneTab = "brief" | "board" | "result";
export type WorkspaceState = ReturnType<typeof useWorkspace>;

export function useWorkspace(initial: Tab = "brief") {
  const [tab, setTab] = useState<Tab>(initial);
  const [phone, setPhone] = useState<PhoneTab>("brief");
  const [open, setOpen] = useState(true);
  return { tab, setTab, phone, setPhone, open, setOpen };
}

const DESKTOP = "(min-width: 1024px)";
const subscribe = (cb: () => void) => {
  const m = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(DESKTOP) : null;
  m?.addEventListener("change", cb);
  return () => m?.removeEventListener("change", cb);
};
// True at 1024px and up. The server and the first paint assume a desktop.
export const useDesktop = () => useSyncExternalStore(subscribe, () => (window.matchMedia ? window.matchMedia(DESKTOP).matches : true), () => true);

const TAB_LABEL: Record<Tab, string> = { brief: "Brief", hints: "Hints", approaches: "Approaches", runs: "Runs" };
// "Problem", not "Brief": the panel under it has its own Brief tab, and two in a row read as a mistake.
const PHONE_LABEL: Record<PhoneTab, string> = { brief: "Problem", board: "Board", result: "Result" };

// Arrow keys move along a tab list and choose, as in the ARIA tabs pattern.
function Tabs<T extends string>({ label, tabs, value, onChange, idOf, mark, nested = false, names }: { label: string; tabs: readonly T[]; value: T; onChange: (t: T) => void; idOf: (t: T) => string; mark?: (t: T) => ReactNode; nested?: boolean; names: Record<T, string> }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function key(e: KeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const to = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (to === null) return;
    e.preventDefault();
    onChange(tabs[to]);
    refs.current[tabs[to]]?.focus();
  }
  return (
    // Nested under the phone's Problem | Board | Result tabs, the panel's own tabs become a segmented
    // switch, so a phone never shows two underlined tab rows on top of each other.
    <div role="tablist" aria-label={label} className={`flex shrink-0 gap-1 border-b border-grid-major px-3 ${nested ? "max-lg:mx-4 max-lg:mt-3 max-lg:gap-0.5 max-lg:rounded-lg max-lg:border max-lg:bg-[#f3f5f9] max-lg:p-0.5" : ""}`}>
      {tabs.map((t, i) => {
        const on = t === value;
        return (
          <button
            key={t}
            ref={(el) => { refs.current[t] = el; }}
            id={idOf(t)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={`${idOf(t)}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t)}
            onKeyDown={(e) => key(e, i)}
            className={`-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${on ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"} ${nested ? `max-lg:mb-0 max-lg:min-h-9 max-lg:flex-1 max-lg:justify-center max-lg:rounded-md max-lg:border-b-0 ${on ? "max-lg:bg-paper max-lg:shadow-[0_0_0_1px_var(--grid-major)]" : ""}` : ""}`}
          >
            {names[t]}
            {mark?.(t)}
          </button>
        );
      })}
    </div>
  );
}

function Lock() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 text-faint" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

const iconBtn = "inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-colors duration-150 hover:border-grid-major hover:text-ink pointer-coarse:size-11 motion-reduce:transition-none";

function TopBar({ frame, ws, collapsible }: { frame: Frame; ws: WorkspaceState; collapsible: boolean }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-grid-major bg-paper px-2 sm:gap-3 sm:px-3">
      <Link href="/practice" className={iconBtn} aria-label="All practice">
        <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3 5 8l5 5" /></svg>
      </Link>
      {collapsible && (
        <button type="button" onClick={() => ws.setOpen(!ws.open)} aria-expanded={ws.open} aria-controls="workspace-panel" aria-label={ws.open ? "Hide the side panel" : "Show the side panel"} className={`${iconBtn} max-lg:hidden`}>
          <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M6 3v10" /></svg>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 style={{ textWrap: "nowrap" }} className="truncate font-display text-[19px] leading-tight tracking-[-0.01em] text-ink">{frame.title}</h1>
        <p style={{ textWrap: "nowrap" }} className="t-caption truncate">{frame.pattern} · {frame.tier} · <span className="num">{frame.minutes}</span> min</p>
      </div>
      <nav aria-label="Other problems" className="flex shrink-0 items-center gap-1">
        {frame.prev ? (
          <Link href={`/practice/${frame.prev.id}`} className={iconBtn} aria-label={`Previous problem: ${frame.prev.title}`} title={frame.prev.title}>
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3 5 8l5 5" /></svg>
          </Link>
        ) : <span className={`${iconBtn} opacity-30`} aria-hidden><svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3 5 8l5 5" /></svg></span>}
        {frame.next ? (
          <Link href={`/practice/${frame.next.id}`} aria-label={`Next problem: ${frame.next.title}`} className="inline-flex min-h-9 items-center gap-1 rounded-md border border-grid-major px-2.5 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink pointer-coarse:min-h-11 motion-reduce:transition-none" title={frame.next.title}>
            <span aria-hidden className="max-sm:hidden">Next</span>
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m6 3 5 5-5 5" /></svg>
          </Link>
        ) : null}
      </nav>
    </header>
  );
}

export function Workspace({
  frame, ws, hints, approaches, approachesLocked = false, runs, rail, board, bar, drawer, inspector, inspectorLabel = "Inspector", onCloseInspector, phoneBar, resultEmpty = "Run your design to see how it does.",
}: {
  frame: Frame;
  ws: WorkspaceState;
  hints?: ReactNode; // absent: no Hints tab
  approaches?: ReactNode;
  approachesLocked?: boolean; // the tab still opens, to say why and offer "Show"
  runs?: ReactNode;
  rail?: ReactNode; // the palette, as a 56px rail beside the board on desktops
  board: ReactNode;
  bar: ReactNode; // docked under the board: the run bar, or the format's question
  drawer?: ReactNode; // the results of the last run
  inspector?: ReactNode; // floats on the right while something is selected; null hides it
  inspectorLabel?: string;
  onCloseInspector?: () => void;
  phoneBar?: ReactNode; // the sticky bottom bar on phones; without it the bar shows under the board
  resultEmpty?: string;
}) {
  const id = useId();
  const tabs = (["brief", hints !== undefined && "hints", approaches !== undefined && "approaches", runs !== undefined && "runs"] as const).filter(Boolean) as Tab[];
  const panels: Record<Tab, ReactNode> = { brief: frame.brief, hints, approaches, runs };
  const phone = ws.phone;
  const tabId = (t: string) => `${id}-tab-${t}`;
  const phoneId = (t: string) => `${id}-phone-${t}`;
  // The workspace covers the window; the page behind it must not scroll under a wheel or a swipe.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f3f5f9]" data-workspace>
      <TopBar frame={frame} ws={ws} collapsible />
      <div className="bg-paper lg:hidden">
        <Tabs label="Workspace" tabs={["brief", "board", "result"] as PhoneTab[]} value={phone} onChange={ws.setPhone} idOf={phoneId} names={PHONE_LABEL} mark={(t) => (t === "result" && drawer ? <span aria-hidden className="size-1.5 rounded-full bg-accent" /> : null)} />
      </div>
      {/* On phones the Brief tab covers the board rather than replacing it, so the board keeps its size
          and fits the design when it is first drawn. */}
      <div className="relative flex min-h-0 flex-1">
        <aside
          id="workspace-panel"
          aria-label="Problem"
          className={`min-h-0 w-full flex-col border-grid-major bg-paper max-lg:absolute max-lg:inset-0 max-lg:z-10 lg:w-[360px] lg:shrink-0 lg:border-e ${phone === "brief" ? "flex" : "hidden"} ${ws.open ? "lg:flex" : "lg:hidden"}`}
        >
          {/* A lone Brief needs no tab row. */}
          {tabs.length > 1 && <Tabs nested label="Problem panel" tabs={tabs} value={tabs.includes(ws.tab) ? ws.tab : "brief"} onChange={ws.setTab} idOf={tabId} names={TAB_LABEL} mark={(t) => (t === "approaches" && approachesLocked ? <Lock /> : null)} />}
          {tabs.map((t) => (
            <div key={t} id={`${tabId(t)}-panel`} role={tabs.length > 1 ? "tabpanel" : undefined} aria-labelledby={tabs.length > 1 ? tabId(t) : undefined} aria-label={tabs.length > 1 ? undefined : TAB_LABEL[t]} hidden={t !== (tabs.includes(ws.tab) ? ws.tab : "brief")} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 ${phoneBar ? "max-lg:pb-24" : ""}`}>
              {panels[t]}
            </div>
          ))}
        </aside>

        {rail && <div className="hidden shrink-0 border-e border-grid-major bg-paper lg:flex">{rail}</div>}

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <section aria-label="Board" className={`relative min-h-0 flex-1 bg-paper ${phone === "board" ? "" : "max-lg:invisible max-lg:absolute max-lg:inset-0"}`}>
            {board}
            {inspector && (
              <section
                aria-label={inspectorLabel}
                className="fixed inset-x-0 bottom-0 z-50 flex max-h-[65dvh] flex-col rounded-t-2xl border-t border-grid-major bg-paper shadow-[0_-8px_30px_rgba(20,24,31,0.14)] lg:absolute lg:inset-x-auto lg:bottom-auto lg:end-3 lg:top-[4.5rem] lg:max-h-[calc(100%-5.25rem)] lg:w-80 lg:rounded-[10px] lg:border lg:shadow-[0_8px_24px_rgba(20,24,31,0.10)]"
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-grid-major py-1 ps-4 pe-1">
                  <h2 className="t-label">{inspectorLabel}</h2>
                  {onCloseInspector && (
                    <button type="button" onClick={onCloseInspector} aria-label={`Close the ${inspectorLabel.toLowerCase()}`} className={iconBtn}>
                      <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 4 8 8M12 4l-8 8" /></svg>
                    </button>
                  )}
                </div>
                <div className="min-h-0 overflow-y-auto overscroll-contain p-4">{inspector}</div>
              </section>
            )}
          </section>
          <div className={`min-h-0 flex-col bg-paper lg:flex lg:max-h-[42%] lg:shrink-0 ${phone === "result" ? "flex max-lg:flex-1" : "hidden"}`}>
            {drawer ?? <p className="t-ui p-5 text-muted lg:hidden">{resultEmpty}</p>}
          </div>
          <div className={`shrink-0 border-t border-grid-major bg-paper ${phoneBar ? "max-lg:hidden" : phone === "board" ? "" : "max-lg:hidden"}`}>{bar}</div>
          {phoneBar && <div className="relative z-20 mt-auto shrink-0 border-t border-grid-major bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">{phoneBar}</div>}
        </div>
      </div>
    </div>
  );
}

// The Approaches tab before it opens: why it is shut, and the way to open it anyway.
export function LockedApproaches({ onShow }: { onShow: () => void }) {
  return (
    <div className="grid gap-3">
      <p className="t-ui">The approaches are the answers. They open when your design passes.</p>
      <p className="t-caption">Seeing them first is fine, but the problem then teaches less.</p>
      <button type="button" onClick={onShow} className="min-h-11 justify-self-start rounded-lg border border-grid-major bg-paper px-4 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink motion-reduce:transition-none">Show the approaches</button>
    </div>
  );
}
