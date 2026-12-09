"use client";
import dynamic from "next/dynamic";

// Excalidraw touches window at import time, so it is client-only and only fetched on this screen.
export const WhiteboardLoader = dynamic(() => import("./Whiteboard"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center font-mono text-sm text-neutral-500">Loading the whiteboard</div>,
});
