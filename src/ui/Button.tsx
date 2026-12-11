// The one primary button (Neon whole-app review §3): blueprint blue, rounded-lg, a soft shadow and a
// press scale. Links and buttons share the class, so every primary action looks the same; change it
// here and it changes everywhere.
import type { ButtonHTMLAttributes } from "react";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-accent font-semibold text-white shadow-[0_1px_2px_rgb(20_24_31/0.16),0_4px_12px_-6px_rgb(0_74_221/0.45)] transition-[background-color,transform,box-shadow] duration-150 ease-out hover:bg-accent-hover active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none motion-reduce:transition-none";
const SIZE = { md: "min-h-11 px-5 text-sm", lg: "min-h-12 px-6 text-base" } as const;

export const primary = (size: keyof typeof SIZE = "md", extra = "") => `${BASE} ${SIZE[size]} ${extra}`.trim();

// Active state for segmented choices and pills, in the same blue.
export const ACTIVE_CHOICE = "bg-accent text-white";

export function Button({ size = "md", className = "", type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { size?: keyof typeof SIZE }) {
  return <button type={type} className={primary(size, className)} {...rest} />;
}
