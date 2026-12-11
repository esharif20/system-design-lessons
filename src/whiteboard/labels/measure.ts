// Measures one label call against the real model, for the docs/costs.md row (GH-99). Run by hand,
// never in tests: `pnpm tsx --env-file=.env src/whiteboard/labels/measure.ts`. Spends about 0.03p.
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { MODELS } from "@/src/budget/budget.config";
import { costMicros, type Usage } from "@/src/budget/prices";
import { usdToGbp } from "@/src/contracts/money";
import { LabelReply, type LabelRequest } from "../read/ai";
import { LABEL_INSTRUCTIONS, LABEL_TOKENS } from "./prompt";

// A busy board: five labels the dictionary does not place (the most a board in the corpus has).
const req: LabelRequest = {
  items: [
    { label: "Bouncer", near: ["client", "load_balancer"] },
    { label: "Brain", near: ["database", "queue"] },
    { label: "Peak is 9pm", near: [] },
    { label: "Seat holds", near: ["app_server"] },
    { label: "Fan-out", near: ["cache", "queue"] },
  ],
};

async function main() {
  const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const r = await generateText({
    model: anthropic(MODELS.reviewer),
    instructions: LABEL_INSTRUCTIONS,
    prompt: JSON.stringify({ labels: req.items }),
    output: Output.object({ schema: LabelReply }),
    maxOutputTokens: LABEL_TOKENS,
  });
  const usd = costMicros(MODELS.reviewer, r.usage as Usage) / 1e6;
  console.log(
    JSON.stringify(
      {
        usage: r.usage,
        answers: r.output.answers,
        usd,
        pence: usdToGbp(usd) * 100,
      },
      null,
      2,
    ),
  );
}

void main();
