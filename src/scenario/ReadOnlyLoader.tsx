"use client";
import dynamic from "next/dynamic";

export const ReadOnlyLoader = dynamic(() => import("./ReadOnlyBoard"), { ssr: false, loading: () => <div className="grid h-full place-items-center font-mono text-xs text-neutral-500">Loading</div> });
