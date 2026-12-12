// What the run assumes for the selected box, with where each number comes from.
import type { ReactNode } from "react";
import type { GraphNode } from "@/src/contracts/graph";
import { formatGbp } from "@/src/contracts/money";
import { TYPE_LABEL, profileName } from "@/src/scenario/componentMeta";
import { factsFor, num, range, type Service } from "./facts";
import { SourceLink } from "./SourceLink";

const N = ({ children }: { children: ReactNode }) => <span className="num">{children}</span>;

function Row({ term, children, source }: { term: string; children: ReactNode; source?: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-t border-grid-fine py-2.5">
      <dt className="t-caption">{term}</dt>
      <dd className="t-ui">{children}</dd>
      {source && <dd className="t-caption [overflow-wrap:anywhere]">{source}</dd>}
    </div>
  );
}

const Time = ({ s, kind }: { s: Service; kind?: string }) => (
  <span className="block">{kind && `${kind}: `}<N>{num(s.typical)} ms</N>{s.low !== s.high && <> typical, <N>{range(s)} ms</N></>}</span>
);

export function ProfileCard({ node }: { node: GraphNode }) {
  const f = factsFor(node);
  if (!f) return null;
  const name = f.generic ? `Generic ${TYPE_LABEL[node.type].replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` : profileName(node.profile);
  const free = f.usdPerMonth === 0;
  const perCall = f.usdPerMillionReads > 0 || f.usdPerMillionWrites > 0;
  return (
    <section aria-label={`What the run assumes for ${name}`} className="mt-5 border-t border-grid-major pt-4">
      <h3 className="t-label">What the run assumes</h3>
      <p className="t-title mt-1 mb-2">{name}</p>
      <dl>
        <Row
          term="Service time for one request"
          source={f.generic ? "A plain teaching model, not a real product. Pick a named profile for sourced numbers." : f.usual ? (
            <>Set on this box. The catalogue has <N>{num(f.usual.typical)} ms</N> for a read, <N>{range(f.usual)} ms</N>. <SourceLink source={f.usual.source} /></>
          ) : (
            <>
              <SourceLink source={f.read.source} />
              {!f.sameService && f.write.source.href && f.write.source.href !== f.read.source.href && <span className="mt-1 block">Writes, <SourceLink source={f.write.source} /></span>}
            </>
          )}
        >
          {f.sameService ? <Time s={f.read} /> : <><Time s={f.read} kind="Read" /><Time s={f.write} kind="Write" /></>}
        </Row>
        <Row term="Requests it can work on at once" source={f.generic ? undefined : <SourceLink source={f.perUnitSource} />}>
          <N>{f.units}</N> {f.unitName[f.units === 1 ? 0 : 1]} × <N>{f.perUnit.toLocaleString("en-GB")}</N> at a time = <N>{f.slots.toLocaleString("en-GB")}</N> work {f.slots === 1 ? "slot" : "slots"}
          {node.type === "queue" && <span className="block"><N>{f.consumers}</N> {f.consumers === 1 ? "consumer takes" : "consumers take"} messages off it</span>}
        </Row>
        <Row term="Cost a month" source={f.generic ? undefined : <><SourceLink source={f.costSource} />{f.writeCostSource && <span className="mt-1 block">Writes, <SourceLink source={f.writeCostSource} /></span>}</>}>
          {f.generic ? "Not priced" : (
            <>
              {(!free || !perCall) && <N>{free ? "£0" : formatGbp(f.usdPerMonth)}</N>}
              {!free && f.storedGb > 0 && <> to store <N>{f.storedGb.toLocaleString("en-GB")} GB</N></>}
              {perCall && <>{!free && " plus "}{f.usdPerMillionReads === f.usdPerMillionWrites ? <><N>{formatGbp(f.usdPerMillionReads)}</N> per million calls</> : <><N>{formatGbp(f.usdPerMillionReads)}</N> per million reads, <N>{formatGbp(f.usdPerMillionWrites)}</N> per million writes</>}</>}
            </>
          )}
        </Row>
      </dl>
    </section>
  );
}
