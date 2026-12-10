"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { MeResponse } from "@/src/contracts";
import { NAV_LINKS } from "./links";
import { signIn, signOut } from "./auth";

export type AuthLabel = { href: string; text: string };

// What the right-hand nav control says, from the /api/me answer (null while loading or on error).
export function authButton(me: MeResponse | null): AuthLabel {
  if (me?.signedIn) return { href: "/api/auth/sign-out", text: me.login ? `@${me.login}` : "Signed in" };
  return { href: "/api/auth/sign-in/social?provider=github", text: "Sign in with GitHub" };
}

export function Nav({ initialMe }: { initialMe?: MeResponse | null } = {}) {
  const [me, setMe] = useState<MeResponse | null>(initialMe ?? null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (initialMe !== undefined) return;
    let live = true;
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => live && setMe(m))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [initialMe]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  const closeAccount = useCallback(() => {
    setAccountOpen(false);
    accountButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen && !accountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuOpen) closeMenu();
      else if (accountOpen) closeAccount();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, accountOpen, closeMenu, closeAccount]);

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [accountOpen]);

  const auth = authButton(me);
  const onAuth = (e: ReactMouseEvent) => {
    e.preventDefault();
    void (me?.signedIn ? signOut() : signIn());
  };
  const signedIn = Boolean(me?.signedIn);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-grid-major bg-paper">
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 w-full max-w-(--frame) items-center gap-3 px-[clamp(16px,2.5vw,40px)] sm:gap-6"
      >
        <Link href="/" className="wordmark shrink-0 whitespace-nowrap text-ink">
          System design<span className="text-accent">.</span>
        </Link>

        <ul className="ms-auto hidden items-center gap-2 whitespace-nowrap text-sm sm:flex md:gap-6">
          {NAV_LINKS.map((l) => (
            <li key={l.label}>
              <Link
                href={l.href}
                className="rounded-md px-1.5 py-1 text-muted transition-colors hover:text-ink"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="ms-auto flex shrink-0 items-center gap-2 sm:ms-0">
          {signedIn ? (
            <div className="relative" ref={accountRef}>
              <button
                ref={accountButtonRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((open) => !open)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-grid-major bg-[#f3f5f9] px-3 text-sm font-medium text-ink transition-colors hover:border-ink"
              >
                <span className="max-w-[120px] truncate">{auth.text}</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${accountOpen ? "rotate-180" : ""}`}
                >
                  <path
                    d="M4 6l4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {accountOpen && (
                <div
                  role="menu"
                  aria-label="Account"
                  className="absolute end-0 top-full z-50 mt-2 w-52 rounded-[10px] border border-grid-major bg-paper p-1.5 shadow-[0_8px_24px_-8px_rgba(20,24,31,0.14)]"
                >
                  <div className="border-b border-grid-fine px-3 py-2">
                    <p className="text-xs text-muted">Signed in as</p>
                    <p className="truncate text-sm font-semibold text-ink">{auth.text}</p>
                  </div>
                  <a
                    role="menuitem"
                    href={auth.href}
                    onClick={onAuth}
                    className="mt-1 flex w-full items-center rounded-[8px] px-3 py-2 text-sm font-medium text-bad transition-colors hover:bg-[#f3f5f9]"
                  >
                    Sign out
                  </a>
                </div>
              )}
            </div>
          ) : (
            <a
              href={auth.href}
                    onClick={onAuth}
              className="inline-flex h-9 items-center whitespace-nowrap rounded-[10px] bg-ink px-3 text-sm font-medium text-paper transition-colors hover:bg-accent sm:px-3.5"
            >
              {auth.text}
            </a>
          )}

          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-sheet"
            onClick={() => setMenuOpen(true)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-grid-major bg-paper text-ink transition-colors hover:border-ink sm:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" className="h-4 w-4 shrink-0">
              <path
                d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-50 sm:hidden">
          <div
            aria-hidden="true"
            onClick={closeMenu}
            className="fixed inset-0 bg-ink/30"
          />
          <div
            id="mobile-nav-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            className="fixed inset-y-0 end-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-paper p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-grid-fine pb-4">
              <Link href="/" onClick={closeMenu} className="wordmark text-ink">
                System design<span className="text-accent">.</span>
              </Link>
              <button
                type="button"
                aria-label="Close menu"
                onClick={closeMenu}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-grid-major text-ink transition-colors hover:border-ink"
              >
                <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" className="h-4 w-4 shrink-0">
                  <path
                    d="M4.5 4.5l9 9M13.5 4.5l-9 9"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            <ul className="mt-4 flex flex-col gap-1">
              {NAV_LINKS.map((l) => (
                <li key={l.label}>
                  <Link
                    href={l.href}
                    onClick={closeMenu}
                    className="flex min-h-11 items-center rounded-[10px] px-3 text-base font-medium text-ink transition-colors hover:bg-[#f3f5f9]"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-auto border-t border-grid-fine pt-4">
              {signedIn ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-muted">Signed in as</p>
                    <p className="truncate text-sm font-semibold text-ink">{auth.text}</p>
                  </div>
                  <a
                    href={auth.href}
                    onClick={onAuth}
                    className="inline-flex h-9 shrink-0 items-center rounded-[10px] border border-grid-major px-3 text-sm font-medium text-bad transition-colors hover:border-bad"
                  >
                    Sign out
                  </a>
                </div>
              ) : (
                <a
                  href={auth.href}
                    onClick={onAuth}
                  className="flex min-h-11 w-full items-center justify-center rounded-[10px] bg-ink px-4 text-sm font-medium text-paper transition-colors hover:bg-accent"
                >
                  {auth.text}
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
