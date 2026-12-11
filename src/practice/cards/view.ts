// Cards or list, remembered in this browser.
export const VIEW_KEY = "sdm:practice-view";
export type View = "cards" | "list";

const listeners = new Set<() => void>();
export const subscribeView = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "cards";
  } catch {
    return "cards";
  }
}
export function saveView(view: View) {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // A blocked store only forgets the choice.
  }
  listeners.forEach((l) => l());
}
