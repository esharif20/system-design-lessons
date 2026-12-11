// One drawing per problem and per slice: a picture of the situation, not of the answer.
// All on a 120 by 80 grid with 8 clear round the edge, three to six shapes, ink for the scene and
// one accent group on the part that carries the idea. Stroke, caps and width come from Art.
import type { ReactNode } from "react";
import { NEXT_DRAWINGS } from "./drawings.next";
import { TWIN_DRAWINGS } from "./drawings.twin";
import { UID_DRAWINGS } from "./drawings.uid";

const Key = ({ children }: { children: ReactNode }) => <g className="stroke-accent">{children}</g>;

export const DRAWINGS: Record<string, ReactNode> = {
  ...NEXT_DRAWINGS,
  ...UID_DRAWINGS,
  ...TWIN_DRAWINGS,
  // Letters pile up in a row of boxes; a lamp at the edge answers the common ones before they get in.
  "slice.search-autocomplete.prefix-surge": (
    <>
      <path d="M10 30h8v12h-8zM24 30h8v12h-8zM38 30h8v12h-8z" />
      <path d="M12 56h40M12 64h28" />
      <path d="M62 14v52M62 14l8 6M62 66h10" />
      <Key>
        <path d="M84 22a14 14 0 1 0 28 0 14 14 0 1 0-28 0M98 36v22M88 58h20M72 40h8" />
      </Key>
    </>
  ),
  // A long-tailed hill: the mean sits under the hump, one request sits far out.
  "p99-is-not-the-mean": (
    <>
      <path d="M8 64h104" />
      <path d="M12 64C24 64 24 18 36 18s14 38 36 42c10 2 18 2 24 2" />
      <path d="M36 64v6" />
      <Key>
        <circle cx="104" cy="50" r="5" />
      </Key>
    </>
  ),
  // One tall tower beside a row of small houses.
  "scale-up-or-out": (
    <>
      <path d="M8 68h104" />
      <path d="M18 68V12h24v56" />
      <path d="M26 24h8M26 36h8M26 48h8" />
      <Key>
        <path d="M56 68V54l7-7 7 7v14M76 68V54l7-7 7 7v14M96 68V54l7-7 7 7v14" />
      </Key>
    </>
  ),
  // One database shimmering with heat.
  "one-database-melts": (
    <>
      <ellipse cx="60" cy="38" rx="24" ry="8" />
      <path d="M36 38v26c0 4 11 8 24 8s24-4 24-8V38" />
      <path d="M36 51c0 4 11 8 24 8s24-4 24-8" />
      <Key>
        <path d="M46 24c-4-4 4-6 0-12M60 22c-4-4 4-8 0-14M74 24c-4-4 4-6 0-12" />
      </Key>
    </>
  ),
  // One star, and every post has to reach a crowd.
  "celebrity-timeline": (
    <>
      <path d="M40 34l58-22M44 37l54-9M46 40h52M44 43l54 9M40 47l58 21" />
      <path d="M104 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM104 25a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM104 37a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM104 49a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM104 65a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />
      <Key>
        <path d="m24 24 4.5 10.5L40 36l-8.5 7.5L34 55l-10-6-10 6 2.5-11.5L8 36l11.5-1.5z" />
      </Key>
    </>
  ),
  // A name tag, and the two answers a signup form can give.
  "absent-keys": (
    <>
      <path d="M8 26h36l14 14-14 14H8z" />
      <circle cx="46" cy="40" r="3" />
      <path d="M16 40h18" />
      <path d="m96 34 14 12M110 34 96 46" />
      <Key>
        <path d="m68 40 6 7 12-15" />
      </Key>
    </>
  ),
  // The cache is crossed out, and every request now hits the database.
  "cache-goes-down": (
    <>
      <ellipse cx="96" cy="26" rx="14" ry="5" />
      <path d="M82 26v28c0 3 6 5 14 5s14-2 14-5V26" />
      <path d="M46 24h28m-5-5 5 5-5 5M46 40h28m-5-5 5 5-5 5M46 56h28m-5-5 5 5-5 5" />
      <Key>
        <path d="M10 26h28v28H10z" strokeDasharray="3 3" />
        <path d="m17 33 14 14M31 33 17 47" />
      </Key>
    </>
  ),
  // A box nested inside, a pointer to another, and a second copy of it.
  "embed-reference-or-copy": (
    <>
      <path d="M8 18h40v44H8z" />
      <path d="M72 12h24v20H72z" />
      <path d="M48 30c14 0 12-8 24-8m-6-4 6 4-6 4" />
      <Key>
        <path d="M16 40h24v14H16z" />
        <path d="M84 48h24v14H84z" />
      </Key>
    </>
  ),
  // Dots joined in a web, with one path that matters.
  "graph-or-not": (
    <>
      <path d="M24 22 60 14l36 16-10 32-48-4-14-36" />
      <path d="M60 14 38 58M24 22l62 40" />
      <Key>
        <path d="M24 22l36 22 36-14" />
        <path d="M24 18a4 4 0 1 0 0 8a4 4 0 1 0 0-8z" />
        <path d="M60 40a4 4 0 1 0 0 8a4 4 0 1 0 0-8z" />
        <path d="M96 26a4 4 0 1 0 0 8a4 4 0 1 0 0-8z" />
      </Key>
    </>
  ),
  // One name tag, and the change rippling out to every card that shows it.
  "rename-everywhere": (
    <>
      <path d="M80 8h30v18H80z" />
      <path d="M80 31h30v18H80z" />
      <path d="M80 54h30v18H80z" />
      <path d="M42 26a16 16 0 0 1 0 28M52 18a28 28 0 0 1 0 44" />
      <Key>
        <path d="M8 30h20l8 10-8 10H8z" />
        <path d="M26 38a2 2 0 1 0 0 4a2 2 0 1 0 0-4z" />
      </Key>
    </>
  ),
  // An answer on its way, and a long wait of dots before it.
  "slow-model-call": (
    <>
      <path d="M8 20h30v24H22l-8 8v-8H8z" />
      <path d="M82 20h30v32h-6v8l-8-8H82z" />
      <Key>
        <path d="M46 36h1M55 36h1M64 36h1M73 36h1" />
        <path d="M91 28h12l-12 16h12z" />
      </Key>
    </>
  ),
  // A flat, healthy line with one tall spike in it.
  "compaction-tail": (
    <>
      <path d="M8 10v58h104" />
      <path d="M8 52h58" />
      <path d="M82 52h30" />
      <Key>
        <path d="M66 52l8-38 8 38" />
      </Key>
    </>
  ),
  // A dial to read, with the morning sun coming up behind it.
  "daily-store-dashboard": (
    <>
      <path d="M8 68h104" />
      <path d="M32 68a28 28 0 0 1 56 0" />
      <path d="M60 68l14-18" />
      <path d="M60 65a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      <Key>
        <path d="M24 50a40 40 0 0 1 72 0" />
        <path d="M60 16V8M30 28l-6-6M90 28l6-6" />
      </Key>
    </>
  ),
  // A ruler of keys with one stretch picked out.
  "range-scan": (
    <>
      <path d="M8 34h104v20H8z" />
      <path d="M16 34v7M24 34v7M32 34v7M88 34v7M96 34v7M104 34v7" />
      <Key>
        <path d="M42 26h34v36H42z" />
        <path d="M50 34v7M59 34v10M68 34v7" />
      </Key>
    </>
  ),
  // A small tree, with a bracket measuring its depth.
  "size-the-btree": (
    <>
      <path d="M44 12h20v12H44z" />
      <path d="M22 36h20v12H22zM66 36h20v12H66z" />
      <path d="M8 60h18v12H8zM38 60h18v12H38zM62 60h18v12H62z" />
      <path d="M50 24 32 36M58 24l18 12M28 48 17 60M36 48l11 12M74 48l-3 12" />
      <Key>
        <path d="M100 12h8v60h-8" />
      </Key>
    </>
  ),
  // The edge of a book, with one bookmark tab pulled out.
  "which-index-holds-the-row": (
    <>
      <path d="M24 10h60v60H24z" />
      <path d="M34 10v60" />
      <path d="M84 18h8v10h-8M84 54h8v10h-8" />
      <Key>
        <path d="M84 34h22l-5 6 5 6H84" />
      </Key>
    </>
  ),
  // Drops that never stop falling into a basin.
  "write-heavy-ingest": (
    <>
      <path d="M30 48v20h60V48" />
      <path d="M30 56c10-5 20 5 30 0s20-5 30 0" />
      <path d="M42 8h36" />
      <Key>
        <path d="M60 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z" />
        <path d="M60 26a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
        <path d="M60 36c-3 4-5 6-5 9a5 5 0 0 0 10 0c0-3-2-5-5-9z" />
      </Key>
    </>
  ),
  // A thin pipe, and a big wave about to hit it.
  "burst-you-cannot-absorb": (
    <>
      <path d="M72 46h40M72 56h40" />
      <path d="M72 40v22" />
      <path d="M8 68h104" />
      <Key>
        <path d="M8 56c16 0 18-44 40-44 14 0 20 10 18 20-2-8-14-10-16 0-3 14 6 26 18 24" />
      </Key>
    </>
  ),
  // A stadium emptying, and one car to meet all of it.
  "slice.ride-hailing.stadium-requests": (
    <>
      <path d="M8 38a28 12 0 1 0 56 0 28 12 0 1 0-56 0M22 38a14 5 0 1 0 28 0 14 5 0 1 0-28 0" />
      <path d="M8 38v14c0 7 13 12 28 12s28-5 28-12V38M14 30V14M58 30V14M10 10h8v4h-8zM54 10h8v4h-8z" />
      <path d="M68 30h10M70 42h12M68 54h10" />
      <Key>
        <path d="M86 54v-8l6-8h12l4 8h4v8z" />
        <path d="M93 51a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
        <path d="M105 51a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      </Key>
    </>
  ),
  // A wide crowd squeezing into one narrow door.
  "slice.ticketing.event-page": (
    <>
      <path d="M14 13a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M14 29a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M14 45a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M14 61a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M28 21a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M28 37a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M28 53a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M42 29a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M42 45a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M54 37a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      <path d="M72 8v20M72 52v20" />
      <path d="M72 28h8M72 52h8" />
      <Key>
        <path d="M86 28h26v8a4 4 0 0 0 0 8v8H86v-8a4 4 0 0 0 0-8z" />
      </Key>
    </>
  ),
  // The film stops on the phone and carries on from the same place on the TV.
  "slice.video-streaming.play-position": (
    <>
      <path d="M10 12h22v50H10z" />
      <path d="M52 16h60v38H52z" />
      <path d="M72 64h20M82 54v10" />
      <path d="M36 26h12m-5-5 5 5-5 5" />
      <Key>
        <path d="M14 48h14" />
        <path d="M58 44h48" />
        <path d="M28 45a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
        <path d="M77 41a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      </Key>
    </>
  ),
  // A long ribbon goes through a ring and comes out as a short tag.
  "slice.url-shortener.redirect-storm": (
    <>
      <path d="M8 24c10-14 20 14 28 2s-18 12-6 24 14 2 20-8" />
      <path d="M50 42a8 16 0 1 0 16 0 8 16 0 1 0-16 0" />
      <path d="M66 42h14" />
      <Key>
        <path d="M80 32h22l10 10-10 10H80zM100 40a2 2 0 1 0 0 4a2 2 0 1 0 0-4z" />
      </Key>
    </>
  ),
  // A turnstile takes one at a time while the crowd waits.
  "slice.rate-limiter.runaway-client": (
    <>
      <path d="M12 23a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 39a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 55a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM26 31a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM26 47a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM40 39a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      <path d="M70 18v50M62 68h16" />
      <path d="M100 39a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />
      <Key>
        <path d="M70 42H52M70 42l12-14M70 42l12 14" />
      </Key>
    </>
  ),
  // Letters arrive all at once; the funnel lets them out one by one.
  "slice.notifications.sale-email": (
    <>
      <path d="M18 10h18v12h-18zM18 10l9 6 9-6M51 8h18v12h-18zM51 8l9 6 9-6M84 10h18v12h-18zM84 10l9 6 9-6" />
      <path d="M51 60h18v12h-18zM51 60l9 6 9-6" />
      <path d="M60 52v3" />
      <Key>
        <path d="M30 28h60L66 42v8H54v-8z" />
      </Key>
    </>
  ),
};
