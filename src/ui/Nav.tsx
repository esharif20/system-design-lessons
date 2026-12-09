"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { MeResponse } from "@/src/contracts";
import { NAV_LINKS } from "./links";

export type AuthLabel = { href: string; text: string };

// What the right-hand nav button says, from the /api/me answer (null while loading or on error).
export function authButton(me: MeResponse | null): AuthLabel {
  if (me?.signedIn) return { href: "/api/auth/sign-out", text: me.login ? `@${me.login}` : "Signed in" };
  return { href: "/api/auth/sign-in/social?provider=github", text: "Sign in with GitHub" };
}

export function Nav() {
  const [me, setMe] = useState<MeResponse | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => live && setMe(m))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const auth = authButton(me);
  return (
    <header className="sticky top-3 z-50 px-3">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-5xl items-center gap-6 border border-grid-major bg-paper/90 px-4 py-2 backdrop-blur"
      >
        <Link href="/" className="font-semibold tracking-tight">
          System design<span className="text-accent">.</span>
        </Link>
        <ul className="ml-auto hidden items-center gap-5 text-sm sm:flex">
          {NAV_LINKS.map((l) => (
            <li key={l.label}>
              <Link href={l.href} className="text-muted transition-colors hover:text-ink">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <a
          href={auth.href}
          className="ml-auto border border-ink bg-ink px-3 py-1.5 text-sm font-medium text-paper transition-colors hover:bg-accent hover:border-accent sm:ml-0"
        >
          {auth.text}
        </a>
      </nav>
    </header>
  );
}
