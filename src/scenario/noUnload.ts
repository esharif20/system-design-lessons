// Excalidraw registers an `unload` listener, which browsers that are retiring that event refuse with a
// permissions-policy console error. `pagehide` is what they offer instead, so it is swapped in.
type Listens = Pick<Window, "addEventListener" | "removeEventListener"> & { __noUnload?: boolean };

export function swapUnload(target: Listens): void {
  if (target.__noUnload) return;
  target.__noUnload = true;
  const add = target.addEventListener.bind(target);
  const remove = target.removeEventListener.bind(target);
  const swap = (type: string) => (type === "unload" ? "pagehide" : type);
  target.addEventListener = ((type: string, fn: EventListener, o?: AddEventListenerOptions | boolean) => add(swap(type), fn, o)) as Window["addEventListener"];
  target.removeEventListener = ((type: string, fn: EventListener, o?: EventListenerOptions | boolean) => remove(swap(type), fn, o)) as Window["removeEventListener"];
}

if (typeof window !== "undefined") swapUnload(window as Listens);
