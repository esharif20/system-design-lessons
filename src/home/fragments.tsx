// Interface fragments for "How it works": a small, honest piece of the real screen for each step.
// Server components. Numbers on the Run fragment come from analyse() (miniSim.liveStats).
import { fmtMs } from "./heroModel";
import { liveStats } from "./miniSim";

export type Brief = { title: string; timeLimitMin: number; palette: string[] };

const NAMES: Record<string, string> = { client: "Client", load_balancer: "Load balancer", app_server: "App server", cache: "Cache", database: "Database", queue: "Queue", llm_call: "Model call" };

function Window({ title, children, meta }: { title: string; children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <div className="frag" data-ui>
      <div className="frag-bar"><span>{title}</span>{meta}</div>
      <div className="frag-body">{children}</div>
    </div>
  );
}

export function Fragment({ n, brief }: { n: number; brief: Brief }) {
  switch (n) {
    case 1:
      return (
        <Window title="Brief" meta={<span className="frag-chip num">{brief.timeLimitMin} min</span>}>
          <p className="frag-h">{brief.title}</p>
          <ul className="frag-list">
            <li><b className="num">10 million</b> people use it each day</li>
            <li>Each opens their timeline about <b className="num">20</b> times a day</li>
            <li>A few accounts have <b>millions</b> of followers</li>
          </ul>
        </Window>
      );
    case 2:
      return (
        <Window title="Clarify">
          <p className="frag-bubble frag-me">Do celebrity accounts post more often?</p>
          <p className="frag-bubble">A few accounts have millions of followers. Their posting rate is not higher.</p>
          <p className="frag-hint">Asking about a fact that matters earns points.</p>
        </Window>
      );
    case 3:
      return (
        <Window title="Estimate">
          <dl className="frag-sheet">
            <div><dt>Timeline reads a second</dt><dd className="num">2,314</dd><dd className="frag-ok">Within band</dd></div>
            <div><dt>Posts a second</dt><dd className="num">58</dd><dd className="frag-ok">Within band</dd></div>
            <div><dt>Evening peak reads a second</dt><dd className="num">6,944</dd><dd className="frag-ok">Within band</dd></div>
          </dl>
        </Window>
      );
    case 4:
      return (
        <Window title="Draw">
          <div className="frag-palette">
            {brief.palette.slice(0, 6).map((p) => <span key={p} className="frag-part">{NAMES[p] ?? p}</span>)}
          </div>
          <p className="frag-hint">Place parts on the board and connect them. Only typed parts and arrows run.</p>
        </Window>
      );
    case 5: {
      const calm = liveStats(100);
      const hot = liveStats(220);
      return (
        <Window title="Run" meta={<span className="frag-chip">2 test cases</span>}>
          <div className="frag-runs">
            <div><p className="frag-k">Steady load</p><p className="frag-v num">{fmtMs(calm.p99Ms)}</p><p className="frag-ok">Passes</p></div>
            <div><p className="frag-k">Evening peak</p><p className="frag-v num frag-bad">{fmtMs(hot.p99Ms)}</p><p className="frag-bad">Database over {Math.round((hot.util.db ?? 0) * 100)}%</p></div>
          </div>
          <p className="frag-hint">p99 for a read, from the simulator.</p>
        </Window>
      );
    }
    case 6:
      return (
        <Window title="Reason">
          <p className="frag-note">Cache the timeline per user. Writes cost more, reads stay fast. Celebrity posts are merged on read, because fanning out to millions would swamp the cache.</p>
          <p className="frag-hint">Type it, or dictate.</p>
        </Window>
      );
    case 7:
      return (
        <Window title="Reveal">
          <ol className="frag-rank">
            <li><span>Single database</span><span className="frag-bad num">fails</span></li>
            <li><span>Cache the timeline</span><span className="num">passes</span></li>
            <li className="frag-you"><span>Yours</span><span className="num">passes</span></li>
          </ol>
        </Window>
      );
    default:
      return (
        <Window title="Review and grade">
          <p className="frag-bubble">You cached timelines. What happens when an account with millions of followers posts?</p>
          <p className="frag-score"><span className="num">7 / 10</span><span className="frag-hint">on a rubric, unvalidated</span></p>
        </Window>
      );
  }
}
