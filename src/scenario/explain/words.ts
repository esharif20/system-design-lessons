// GH-122: the plain words behind "how the run treats this" in the side panels. Everything here is read
// from what the simulator does (src/sim); the panels only lay it out.
import accuracy from "@/docs/accuracy.json";
import type { ComponentType, Protocol } from "@/src/contracts/components";
import type { GraphEdge, GraphNode } from "@/src/contracts/graph";
import type { Measured } from "@/src/workings/measured";

export const PROTOCOL_NAME: Record<Protocol, string> = { inproc: "Same process, no network", http1_json: "JSON over HTTP", grpc: "gRPC" };

// What GH-118 timed for this box's product, or none. src/workings/measured.ts reads the same file, but
// on the server only. A worker runs the same program as an app server.
export function timedRows(node: Pick<GraphNode, "type" | "profile">): Measured["rows"] {
  const id = `${node.type === "worker" ? "app_server" : node.type}/${node.profile}`;
  return (accuracy as Measured).rows.filter((r) => r.part === "service" && r.profile === id);
}

// What the run cannot see about each kind of box, and why. It is true of that kind on every board, so
// it says nothing about a problem's own answer: which boxes of a reference only the review checks
// stays on the server until the reveal (src/scenario/view.ts).
export const LEFT_FOR_REVIEW: Record<Exclude<ComponentType, "client">, string> = {
  load_balancer: "The run treats the servers behind it as one pool. What happens to requests in hand when a server dies is for the review.",
  app_server: "The run doesn't read your code. What each service is responsible for is for the review.",
  worker: "The run doesn't read your code. What each job does, and whether running it twice is safe, is for the review.",
  cache: "The run counts hits and misses but never looks at the data. Whether a copy can be out of date is for the review.",
  database: "The run never looks at the data. What you store, and whether it stays correct, is for the review.",
  queue: "The run counts messages but doesn't read them. Their order, and what happens to a repeat, are for the review.",
  llm_call: "The run times the answer and adds up its price. Whether the answer is any good is for the review.",
  cdn: "The run counts hits and misses but never looks at the files. Whether a copy can be out of date is for the review.",
  object_store: "The run never looks at the files. Who may open them, and how long you keep them, is for the review.",
  search_index: "The run times each search but never looks at the results. Whether they are the right ones is for the review.",
  api_gateway: "The run has no accounts or keys to check. Who it lets in is for the review.",
  rate_limiter: "The run counts requests against the limit. Whether the limit is fair to each caller is for the review.",
};

type End = { type: ComponentType; label: string };

// Whether the caller waits on this arrow, as src/sim/des has it. `lost`: nothing holds the work.
export function waiting(edge: Pick<GraphEdge, "async" | "missOf">, from?: End, to?: End): { text: string; lost: boolean } {
  const name = to?.label ?? "the box it goes to";
  if (edge.async && to?.type === "queue")
    return { lost: false, text: `The caller doesn't wait. ${name} holds the work until something takes it. If ${name} itself is down, the work is lost.` };
  if (edge.async)
    return { lost: to !== undefined, text: `The caller doesn't wait, and ${to ? "nothing" : "only a queue"} holds the work. If ${name} is down or full, the work is lost and the request counts as failed.${to ? " Send it through a queue to keep it." : ""}` };
  const onMiss = edge.missOf ? " It only runs when the cache misses." : "";
  if (from?.type === "queue") return { lost: false, text: `Nobody is waiting: the caller had its reply when ${from.label} took the message. If ${name} is down, the message stays and is tried again.${onMiss}` };
  if (to?.type === "queue") return { lost: false, text: `The caller waits until ${name} has stored the message, not until the work is done.${onMiss}` };
  return { lost: false, text: `The caller waits for ${name} to reply.${onMiss}` };
}
