"use client";
import { useState } from "react";
import type { ScenarioApi } from "./api";
import { ErrorNotice } from "./Notice";
import type { ScenarioView } from "./view";

const VERDICT = { ok: "In range", too_low: "Too low", too_high: "Too high" } as const;

export function EstimatePanel({ api, scenario, values, onValues }: { api: ScenarioApi; scenario: ScenarioView; values: Record<string, string>; onValues: (v: Record<string, string>) => void }) {
  const [verdicts, setVerdicts] = useState<Record<string, keyof typeof VERDICT>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function check() {
    const nums: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) if (v.trim() !== "" && Number.isFinite(Number(v))) nums[k] = Number(v);
    setBusy(true);
    setError(null);
    try {
      const r = await api.estimate(scenario.id, nums);
      setVerdicts(Object.fromEntries(r.results.map((x) => [x.id, x.verdict])));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Estimate first</h2>
      <p className="mt-1 text-sm text-neutral-600">Work it out on paper. The check tells you whether each figure is too low, too high or in range, never the answer.</p>
      <div className="mt-4 space-y-4">
        {scenario.estimates.map((e) => (
          <label key={e.id} className="block text-sm">
            <span className="block">{e.label}</span>
            <span className="mt-1 flex items-center gap-2">
              <input inputMode="decimal" value={values[e.id] ?? ""} onChange={(ev) => onValues({ ...values, [e.id]: ev.target.value })} className="w-40 border border-neutral-300 bg-white px-3 py-2 font-mono" />
              <span className="font-mono text-xs text-neutral-500">{e.unit}</span>
              {verdicts[e.id] && <span className={`font-mono text-xs ${verdicts[e.id] === "ok" ? "text-[#004add]" : "text-neutral-700"}`}>{VERDICT[verdicts[e.id]]}</span>}
            </span>
          </label>
        ))}
      </div>
      <button type="button" onClick={check} disabled={busy} className="mt-4 border border-[#004add] px-4 py-2 text-[#004add] disabled:opacity-50">{busy ? "Checking" : "Check my estimates"}</button>
      {error !== null && <div className="mt-3"><ErrorNotice error={error} /></div>}
    </div>
  );
}
