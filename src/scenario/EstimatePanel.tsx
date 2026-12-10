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
      <h2 className="t-h2">Estimate first</h2>
      <p className="t-ui mt-2 max-w-[34rem] text-muted">Work it out on paper. The check tells you whether each figure is too low, too high or in range, never the answer.</p>
      <div className="mt-4 space-y-4">
        {scenario.estimates.map((e) => (
          <label key={e.id} className="t-ui block max-w-[34rem]">
            <span className="block">{e.label}</span>
            <span className="mt-1 flex items-center gap-2">
              <input inputMode="decimal" value={values[e.id] ?? ""} onChange={(ev) => onValues({ ...values, [e.id]: ev.target.value })} className="num min-h-11 w-40 rounded-lg border border-grid-major bg-paper px-3 py-2 text-base" />
              <span className="num text-[13px] text-muted">{e.unit}</span>
              {verdicts[e.id] && <span className={`t-caption font-medium ${verdicts[e.id] === "ok" ? "text-accent" : "text-ink"}`}>{VERDICT[verdicts[e.id]]}</span>}
            </span>
          </label>
        ))}
      </div>
      <button type="button" onClick={check} disabled={busy} className="mt-4 min-h-11 rounded-[10px] border border-accent px-5 py-2 font-semibold text-accent disabled:opacity-50">{busy ? "Checking" : "Check my estimates"}</button>
      {error !== null && <div className="mt-3"><ErrorNotice error={error} /></div>}
    </div>
  );
}
