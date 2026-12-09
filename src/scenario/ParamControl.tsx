"use client";
import Counter from "@/src/ui/bits/Counter";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import type { ParamField } from "./board";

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
      <ElasticSlider
        value={shown}
        startingValue={field.min}
        maxValue={field.max}
        isStepped
        stepSize={field.step}
        valuePosition="none"
        ariaLabel={field.label}
        onChange={(v) => onChange(Math.round(v / field.step) * field.step)}
      />
      {value !== undefined && (
        <button type="button" onClick={() => onChange(undefined)} className="mt-1 text-xs text-[#004add] underline underline-offset-2">
          Reset to default
        </button>
      )}
    </div>
  );
}
