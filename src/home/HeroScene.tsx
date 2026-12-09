"use client";

import { useMemo, useState } from "react";
import { Scene } from "@/src/scene/Scene";
import "@/src/scene/scene.css";
import { MAX_PACKETS, MAX_PACKETS_PHONE } from "@/src/scene/packets";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { HERO_ENTITIES, HERO_LINKS, fmtMs, heroView } from "./heroModel";
import { RPS_RANGE, liveStats } from "./miniSim";
import { useMedia } from "./useMedia";

// The live mini scene. Slider -> analyse() -> chip, pills and packet rates, in the same render.
export function HeroScene() {
  const [rps, setRps] = useState<number>(RPS_RANGE.start);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const phone = useMedia("(max-width: 639px)");
  const stats = useMemo(() => liveStats(rps), [rps]);
  const view = useMemo(() => heroView(rps, stats), [rps, stats]);
  const hot = stats.saturated;

  return (
    <figure className="hs" aria-label="Live mini simulation">
      <div className="hs-bar">
        <span className="hs-chip num" data-level={hot ? "bad" : "ok"} data-testid="hero-p99">
          p99 <b>{fmtMs(stats.p99Ms)}</b>
        </span>
        <span className="hs-chip num">
          <b>{rps}</b> req/s
        </span>
      </div>
      <div className="hs-stage">
        <Scene
          entities={HERO_ENTITIES}
          links={HERO_LINKS}
          view={view}
          focus={view.show}
          reduced={reduced}
          paused={false}
          replay={0}
          maxPackets={phone ? MAX_PACKETS_PHONE : MAX_PACKETS}
          label={`Requests flowing from visitors through a load balancer and an app to a database at ${rps} requests a second`}
        />
      </div>
      <div className="hs-control">
        <span className="hs-label">Load</span>
        <ElasticSlider
          ariaLabel="Load in requests a second"
          startingValue={RPS_RANGE.min}
          maxValue={RPS_RANGE.max}
          value={rps}
          isStepped
          stepSize={5}
          valuePosition="none"
          onChange={setRps}
          rangeColor="#004add"
          trackColor="#dfe5ee"
          thumb
        />
      </div>
      <p className="hs-note" aria-live="polite">
        {hot ? "The database is over 100% busy. Queues grow without bound and the tail blows up." : "Drag the load up and watch the database."}
      </p>
    </figure>
  );
}
