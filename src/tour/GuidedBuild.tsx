"use client";
// Build mode with the guided first run over it. In the browser only: the step to resume and the board
// are read from its storage as the screen starts.
import { useSyncExternalStore, type ComponentProps } from "react";
import { BuildMode } from "@/src/slices/BuildMode";

const noop = () => () => {};

export function GuidedBuild(props: Omit<ComponentProps<typeof BuildMode>, "guided">) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return <div aria-busy="true" className="grid h-screen place-items-center text-sm text-muted">Setting out the parts</div>;
  return <BuildMode {...props} guided />;
}
