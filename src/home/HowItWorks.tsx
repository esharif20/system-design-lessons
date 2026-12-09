import type { Brief } from "./fragments";
import { Fragment } from "./fragments";
import { HowPin } from "./HowPin";
import { STEPS } from "./steps";

export function HowItWorks({ brief }: { brief: Brief }) {
  return <HowPin steps={STEPS.map((s) => ({ n: s.n, title: s.title, body: s.body, fragment: <Fragment n={s.n} brief={brief} /> }))} />;
}
