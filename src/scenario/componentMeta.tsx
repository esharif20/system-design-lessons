import type { ComponentType } from "@/src/contracts/components";

export const TYPE_LABEL: Record<ComponentType, string> = {
  client: "Client",
  load_balancer: "Load balancer",
  app_server: "App server",
  cache: "Cache",
  database: "Database",
  queue: "Queue",
  llm_call: "LLM call",
  cdn: "CDN",
  object_store: "Object store",
  search_index: "Search index",
  api_gateway: "API gateway",
  worker: "Worker",
  rate_limiter: "Rate limiter",
};

// One small line icon per type, drawn on a 24px grid in currentColor.
const PATHS: Record<ComponentType, React.ReactNode> = {
  client: <><rect x="3" y="4" width="18" height="12" /><path d="M8 20h8M12 16v4" /></>,
  load_balancer: <><circle cx="5" cy="12" r="2" /><path d="M7 12h4M11 12l6-6M11 12h6M11 12l6 6" /><circle cx="19" cy="6" r="1.5" /><circle cx="19" cy="12" r="1.5" /><circle cx="19" cy="18" r="1.5" /></>,
  app_server: <><rect x="4" y="4" width="16" height="6" /><rect x="4" y="14" width="16" height="6" /><path d="M7 7h.01M7 17h.01" /></>,
  cache: <path d="M13 3 5 14h6l-1 7 8-11h-6z" />,
  database: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></>,
  queue: <><rect x="3" y="8" width="5" height="8" /><rect x="10" y="8" width="5" height="8" /><path d="M17 12h4m-2-2 2 2-2 2" /></>,
  llm_call: <><path d="M5 5h14v10H11l-4 4v-4H5z" /><path d="M9 9h6M9 12h3" /></>,
  cdn: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
  object_store: <><ellipse cx="12" cy="6" rx="8" ry="2.5" /><path d="M4 6l2 13c.3 1.2 2.9 2 6 2s5.7-.8 6-2l2-13" /></>,
  search_index: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5.5 5.5" /></>,
  api_gateway: <><path d="M3 5h18M6 5v16M18 5v16M6 10h12" /></>,
  worker: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  rate_limiter: <path d="M3 4h18l-7 8v6l-4 2v-8z" />,
};

export function ComponentIcon({ type, size = 20 }: { type: ComponentType; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {PATHS[type]}
    </svg>
  );
}
