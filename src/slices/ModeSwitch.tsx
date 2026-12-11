// GH-93: one slice, two modes. Interview first: ask, draw, run, defend. Build: open book, run until it holds.
import Link from "next/link";

export type Mode = "interview" | "build";

export function ModeSwitch({ mode, interviewHref, buildHref }: { mode: Mode; interviewHref: string; buildHref: string }) {
  const item = (m: Mode, href: string, label: string) =>
    m === mode ? (
      <span aria-current="page" className="flex min-h-9 items-center rounded-md bg-paper px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgb(20_24_31/0.12)]">{label}</span>
    ) : (
      <Link href={href} className="flex min-h-9 items-center rounded-md px-3 text-sm font-medium text-muted transition-colors hover:text-ink">{label}</Link>
    );
  return (
    <nav aria-label="Mode" className="flex gap-0.5 rounded-lg bg-[#eef2f8] p-0.5">
      {item("interview", interviewHref, "Interview")}
      {item("build", buildHref, "Build")}
    </nav>
  );
}
