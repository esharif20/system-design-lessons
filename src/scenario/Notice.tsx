"use client";
import { describeError } from "./api";
import { signIn } from "@/src/ui/auth";

export function ErrorNotice({ error }: { error: unknown }) {
  const d = describeError(error);
  return (
    <div role="alert" className="border border-[#004add] bg-white p-3 text-sm">
      <p className="font-medium">{d.title}</p>
      <p className="mt-1 text-neutral-700">{d.body}</p>
      {d.signIn && (
        <button type="button" onClick={() => void signIn()} className="mt-2 border border-[#004add] px-3 py-1 text-[#004add]">
          Sign in with GitHub
        </button>
      )}
    </div>
  );
}
