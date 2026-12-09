// The eight steps of a scenario, in the words of docs/design.md "Scenario flow".
export const STEPS = [
  { n: 1, title: "Brief", body: "Read the scenario and its time limit. Every number you need is in the brief or behind a question." },
  { n: 2, title: "Clarify", body: "Ask questions in your own words. A model answers only from a hidden fact sheet, and you earn points for asking about the facts that matter." },
  { n: 3, title: "Estimate", body: "Requests per second, storage and bandwidth. Code checks each figure against a tolerance band." },
  { n: 4, title: "Draw", body: "Place typed components on a whiteboard and connect them. Only typed shapes and their arrows are run." },
  { n: 5, title: "Run", body: "The simulator runs your design against the test cases. Invariants are hard gates; cost, p99 and throughput show as histograms." },
  { n: 6, title: "Reason", body: "Write short notes on your key decisions, or dictate them." },
  { n: 7, title: "Reveal", body: "See reference designs from worst to best, each run beside yours, with why the best one wins." },
  { n: 8, title: "Review and grade", body: "A reviewer questions your trade-offs. Your reasoning is scored against a rubric, and marked as unvalidated." },
] as const;
