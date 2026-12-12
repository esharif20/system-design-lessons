"use client";
// The run's workings, under its results: how full each box was, three requests to follow, and the
// page on how far to trust the numbers.
import Link from "next/link";
import type { DesignGraph, NodeMetrics, TestCase } from "@/src/contracts";
import { graphHash } from "@/src/contracts/graph";
import { FollowRequest } from "./FollowRequest";
import { Machines } from "./Machines";

export function Workings({ graph, testCase, nodes, labelOf, maxRequests = 5000 }: { graph: DesignGraph; testCase: TestCase; nodes: NodeMetrics[]; labelOf: (id: string) => string; maxRequests?: number }) {
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 border-t border-grid-major pt-4">
      <Machines graph={graph} nodes={nodes} labelOf={labelOf} />
      <FollowRequest key={`${graphHash(graph)}:${testCase.id}`} graph={graph} testCase={testCase} maxRequests={maxRequests} labelOf={labelOf} />
      <p className="t-ui"><Link href="/accuracy" target="_blank" className="text-accent underline underline-offset-4 hover:text-accent-hover">How accurate is this?<span className="sr-only"> (opens in a new tab)</span></Link></p>
    </div>
  );
}
