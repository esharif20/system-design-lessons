"use client";
import Counter from "@/src/ui/bits/Counter";
import type { ParamField } from "./board";

// A native range with a visible thumb and a filled track: the stock one rendered as a flat grey bar.
const RANGE =
  "mt-2 h-6 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none " +
  "[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,#004add_var(--fill),#d4dce8_var(--fill))] " +
  "[&::-webkit-slider-thumb]:-mt-[7px] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#004add] [&::-webkit-slider-thumb]:shadow-[0_0_0_1.5px_#004add] " +
  "[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[#d4dce8] [&::-moz-range-progress]:h-1.5 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-[#004add] " +
  "[&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#004add] " +
  "focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-[#004add]/30";

// One simulator setting: a slider to sweep it, a counter to read it. `value` undefined = the
// catalogue default applies; "Reset" removes the override.
export function ParamControl({ field, value, onChange }: { field: ParamField; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const shown = value ?? field.min;
  return (
    <div className="text-sm">
      <div className="flex items-baseline justify-between">
        <span>{field.label}</span>
        <span className="flex items-baseline gap-1 font-mono">
          {value === undefined ? (
            <span className="text-neutral-500">default</span>
          ) : (
            <>
              <Counter value={value} decimals={field.step < 1 ? 2 : 0} fontSize={16} textColor="#171717" duration={0.4} />
              {field.unit && <span className="text-xs text-neutral-500">{field.unit}</span>}
            </>
          )}
        </span>
      </div>
      <input
        type="range"
        aria-label={field.label}
        min={field.min}
        max={field.max}
        step={field.step}
        value={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--fill" as string]: `${((shown - field.min) / (field.max - field.min || 1)) * 100}%` }}
        className={RANGE}
      />
      {value !== undefined && (
        <button type="button" onClick={() => onChange(undefined)} className="mt-1 text-xs text-[#004add] underline underline-offset-2">
          Reset to default
        </button>
      )}
    </div>
  );
}
