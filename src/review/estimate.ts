// Estimate checks without a model: each figure is in its band, too low or too high. The bands
// themselves never leave the server.
import type { EstimateResponse, ScenarioHidden } from "@/src/contracts";

export type Verdict = EstimateResponse["results"][number]["verdict"];

export function verdictFor(value: number, band: { low: number; high: number }): Verdict {
  return value < band.low ? "too_low" : value > band.high ? "too_high" : "ok";
}

// Only ids the scenario asks for are judged; anything else is ignored rather than echoed back.
export function checkEstimates(hidden: ScenarioHidden, values: Record<string, number>): EstimateResponse {
  const results: EstimateResponse["results"] = [];
  for (const band of hidden.estimateBands) {
    const v = values[band.id];
    if (typeof v === "number" && Number.isFinite(v)) results.push({ id: band.id, verdict: verdictFor(v, band) });
  }
  return { results };
}
