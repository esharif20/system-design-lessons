"use client";
// `maxRequests`: the cap the results ran with, so the traced run is that same run.
// The run's workings, under its results: how full each box was, three requests to follow, and the
// page on how far to trust the numbers.
import Link from "next/link";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { graphHash } from "@/src/contracts/graph";
import { FollowRequest } from "./FollowRequest";
import { Machines } from "./Machines";

export function Workings({ graph, testCase, result, labelOf, maxRequests }: { graph: DesignGraph; testCase: TestCase; result: SimResult; labelOf: (id: string) => string; maxRequests: number }) {
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 border-t border-grid-major pt-4">
      <Machines graph={graph} testCase={testCase} nodes={result.nodes} labelOf={labelOf} />
      <FollowRequest key={`${graphHash(graph)}:${testCase.id}:${result.seed}`} graph={graph} testCase={testCase} result={result} maxRequests={maxRequests} labelOf={labelOf} />
      <p className="t-ui"><Link href="/accuracy" target="_blank" className="text-accent underline underline-offset-4 hover:text-accent-hover">How accurate is this?<span className="sr-only"> (opens in a new tab)</span></Link></p>
    </div>
  );
}
