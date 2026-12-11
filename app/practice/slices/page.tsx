import type { Metadata } from "next";
import Link from "next/link";
import { LEVELS } from "@/src/contracts";
import { listSlices } from "@/src/content/slices";
import { LEVEL_LABEL } from "@/src/scenario/BriefPanel";
import { variantCount } from "@/src/scenario/variants/core";
import { VARIANTS } from "@/src/scenario/variants";
import { sliceHref } from "@/src/slices/route";

export const metadata: Metadata = { title: "Interview slices", description: "One data path of a real product per round: ask, draw, run it at scale and defend it, at mid, senior or staff level." };

// GH-93: the slices, grouped by product. Each round is offered at three levels; interview first.
export default function SlicesPage() {
  const slices = listSlices();
  const products = [...new Map(slices.map((s) => [s.product!.id, s.product!.title])).entries()];
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto grid w-full max-w-(--frame) gap-8 px-[clamp(16px,2.5vw,40px)] pb-16 pt-6 lg:pt-8">
        <header className="grid max-w-[44rem] gap-2">
          <p className="t-caption"><Link href="/practice" className="text-accent underline-offset-4 hover:underline">Practice</Link> / Interview slices</p>
          <h1 className="t-h2">Interview slices</h1>
          <p className="t-ui text-muted">A round is one data path of a product, not the whole product: the play position of a video service, the event page of a ticket sale. Ask for what the opener leaves out, draw, run it at a stated fraction of real scale, then answer the follow-ups your run sets off.</p>
          <p className="t-ui text-muted"><span className="font-medium text-ink">Mid-level</span>: paths given, hints when you stall. <span className="font-medium text-ink">Senior</span>: you choose paths and go deep. <span className="font-medium text-ink">Staff</span>: you lead, within a budget.</p>
        </header>
        <div className="grid items-start gap-6 lg:grid-cols-2 2xl:grid-cols-3">
        {products.map(([pid, title]) => (
          <section key={pid} aria-labelledby={`p-${pid}`} className="grid content-start gap-3">
            <h2 id={`p-${pid}`} className="t-h3">{title}</h2>
            <ul className="grid gap-3">
              {slices.filter((s) => s.product!.id === pid).map((s) => {
                const sid = s.slice!.id;
                const seeds = variantCount(VARIANTS[`${s.id}.mid`]);
                return (
                  <li key={s.id} className="grid gap-4 rounded-[10px] border border-grid-major bg-paper p-5">
                    <div>
                      <h3 className="t-title">{s.slice!.title}</h3>
                      <p className="t-ui mt-1 max-w-[38rem] text-muted">{s.briefMd}</p>
                      <p className="t-caption mt-2"><span className="num">{s.timeLimitMin}</span> minutes · <span className="num">{seeds}</span> variants · runs at <span className="num">1/{Math.round(1 / s.simScale!.fraction)}</span> of real scale</p>
                    </div>
                    <table className="t-ui w-full">
                      <thead><tr className="t-caption text-start"><th className="pb-1 text-start font-normal">Level</th><th className="pb-1 text-start font-normal">Interview</th><th className="pb-1 text-start font-normal">Build, open book</th></tr></thead>
                      <tbody>
                        {LEVELS.map((l) => (
                          <tr key={l} className="border-t border-grid-fine">
                            <td className="py-1.5 pe-3 font-medium">{LEVEL_LABEL[l]}</td>
                            <td className="py-1.5 pe-3"><Link href={sliceHref(pid, sid, { level: l })} className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-4 hover:underline">Start the round</Link></td>
                            <td className="py-1.5"><Link href={sliceHref(pid, sid, { level: l, mode: "build" })} className="my-1 inline-flex min-h-11 items-center rounded-lg border border-accent px-3 font-medium text-accent transition-colors hover:bg-accent hover:text-paper">Open build mode</Link></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        </div>
      </div>
    </main>
  );
}
