// The entity cards a fresh data-model board starts with: a row where there is room, a column on a
// phone, where a row of three runs off the screen.
import type { Domain } from "@/src/contracts/scenario";
import { domainCards } from "@/src/whiteboard/palette";

export const PHONE = 640;

export function starterCards(domain: Domain, width: number) {
  if (width >= PHONE) return domainCards(domain, 40, 140, { labels: true });
  return domain.entities.flatMap((e, i) => domainCards({ ...domain, entities: [e] }, 40, 140 + i * 110, { labels: true }));
}
