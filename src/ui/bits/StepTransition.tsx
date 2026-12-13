// After React Bits' Stepper (https://github.com/DavidHDev/react-bits), MIT + Commons Clause, (c) 2026 David Haz.
// Only its step change is here, written for this project: what a step says comes in from the side the
// learner is heading, so going back looks like going back. Already readable as it starts to move.
"use client";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";

export default function StepTransition({ at, still, children }: { at: number; still: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState({ at, from: 0 });
  if (seen.at !== at) setSeen({ at, from: at > seen.at ? 1 : -1 });
  if (still) return <div>{children}</div>;
  return (
    <motion.div key={at} initial={seen.from ? { x: 18 * seen.from, opacity: 0.35 } : false} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  );
}
