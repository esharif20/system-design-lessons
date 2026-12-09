"use client";
import { describeError } from "./api";

// Better Auth's social sign-in is a POST that answers with the provider URL to go to.
async function signIn() {
  const res = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "github", callbackURL: window.location.pathname }),
  });
  const { url } = (await res.json()) as { url?: string };
  if (url) window.location.assign(url);
}

export function ErrorNotice({ error }: { error: unknown }) {
  const d = describeError(error);
  return (
    <div role="alert" className="border border-[#004add] bg-white p-3 text-sm">
      <p className="font-medium">{d.title}</p>
      <p className="mt-1 text-neutral-700">{d.body}</p>
      {d.signIn && (
        <button type="button" onClick={signIn} className="mt-2 border border-[#004add] px-3 py-1 text-[#004add]">
          Sign in with GitHub
        </button>
      )}
    </div>
  );
}
