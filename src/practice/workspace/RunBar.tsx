"use client";
// The run bar docked under the board: every requirement as a chip before a run, each turned pass or
// fail with the number the run got after it, and the Run button.
import type { ReactNode } from "react";
import type { TestCase } from "@/src/contracts";
import { chipSummary, type ChipState } from "./requirements";

const TONE: Record<ChipState["status"], string> = {
  idle: "border-grid-major bg-paper text-ink",
  pass: "border-good/40 bg-[#eaf6ee] text-[#14532d]",
  fail: "border-bad/40 bg-[#fcefe8] text-[#7c2d12]",
};
const MARK: Record<ChipState["status"], string> = { idle: "○", pass: "✓", fail: "✗" };
const SAID: Record<ChipState["status"], string> = { idle: "not run yet", pass: "met", fail: "not met" };

export function Chips({ chips, testCases }: { chips: readonly ChipState[]; testCases: readonly TestCase[] }) {
  const many = new Set(chips.map((c) => c.testCaseId)).size > 1;
  const groups = testCases.map((tc) => ({ tc, chips: chips.filter((c) => c.testCaseId === tc.id) })).filter((g) => g.chips.length);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
      {groups.map(({ tc, chips }) => (
        <ul key={tc.id} aria-label={many ? `Requirements at ${tc.label}` : "Requirements"} className="flex min-w-0 flex-wrap items-center gap-1.5">
          {many && <li className="t-caption me-0.5">{tc.label}</li>}
          {chips.map((c) => (
            <li key={c.key} data-status={c.status} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors duration-200 motion-reduce:transition-none ${TONE[c.status]}`}>
              <span aria-hidden className={c.status === "idle" ? "text-faint" : "font-semibold"}>{MARK[c.status]}</span>
              <span>{c.label}</span>
              {c.actual && <span className="num font-semibold">{c.actual}</span>}
              <span className="sr-only">: {SAID[c.status]}</span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

export function RunButton({ onRun, busy, ran, disabled, label }: { onRun: () => void; busy: boolean; ran: boolean; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      onClick={onRun}
      disabled={busy || disabled}
      className="min-h-11 shrink-0 rounded-lg bg-accent px-5 text-sm font-semibold text-white transition-[background-color,transform,box-shadow] duration-150 hover:bg-accent-hover active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none"
    >
      {busy ? "Running" : label ?? (ran ? "Run again" : "Run")}
    </button>
  );
}

export function RunBar({ chips, testCases, onRun, busy, ran, stale, disabled, note, extra, label }: {
  chips: readonly ChipState[];
  testCases: readonly TestCase[];
  onRun: () => void;
  busy: boolean;
  ran: boolean;
  stale?: boolean; // the board changed since the run the chips show
  disabled?: boolean;
  note?: ReactNode; // a line under the chips: why Run is refused, or the variant's numbers
  extra?: ReactNode; // quieter actions beside Run (start again)
  label?: string;
}) {
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <div className={`grid min-w-0 flex-1 gap-1.5 transition-opacity duration-200 motion-reduce:transition-none ${stale ? "opacity-60" : ""}`}>
        <Chips chips={chips} testCases={testCases} />
        {stale && <p className="t-caption">The board has changed since this run.</p>}
        {note}
      </div>
      {extra}
      <RunButton onRun={onRun} busy={busy} ran={ran} disabled={disabled} label={label} />
    </div>
  );
}

// Phones: the count of requirements met and Run, in a sticky bar at the bottom.
// `why`: the reason Run is off, shown above the bar, since phones have no room for the desktop's note.
export function PhoneRunBar({ chips, onRun, busy, ran, disabled, label, why }: { chips: readonly ChipState[]; onRun: () => void; busy: boolean; ran: boolean; disabled?: boolean; label?: string; why?: string }) {
  const failed = chips.some((c) => c.status === "fail");
  return (
    <div>
      {disabled && why && <p className="t-caption border-b border-grid-major px-4 py-2">{why}</p>}
      <div className="flex items-center gap-3 px-4 py-2.5">
        <p className={`t-ui min-w-0 flex-1 font-medium ${failed ? "text-bad" : chips.length && chips.every((c) => c.status === "pass") ? "text-good" : "text-ink"}`}>{chipSummary(chips)}</p>
        <RunButton onRun={onRun} busy={busy} ran={ran} disabled={disabled} label={label} />
      </div>
    </div>
  );
}
