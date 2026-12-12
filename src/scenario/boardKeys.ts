// Excalidraw hears a key only while it has focus. After a click on the component bar or a setting in the
// panel, the focus is there, so "press 5" did nothing and the next drag moved a box. Controls inside
// [data-board-keys] hand the tool keys on.
const TOOLS = /^[1245678aehlprtv0]$/i; // the tools the board shows, by number or letter
const NOT_TEXT = ["button", "checkbox", "radio", "range", "submit", "reset"];
const isText = (el: HTMLElement) => el.isContentEditable || el.matches("textarea, select") || (el instanceof HTMLInputElement && !NOT_TEXT.includes(el.type));

export function boardKeys(board: HTMLElement) {
  return (e: KeyboardEvent) => {
    const from = e.target;
    const canvas = board.querySelector<HTMLElement>(".excalidraw");
    if (!canvas || !(from instanceof HTMLElement) || board.contains(from) || !from.closest("[data-board-keys]")) return;
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (isText(from)) {
      // Leaving the field saves what it holds.
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        canvas.focus();
      }
      return;
    }
    if (!TOOLS.test(e.key) || from.closest("[aria-expanded=true], [role=listbox]")) return; // an open list takes letters itself
    e.preventDefault();
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, code: e.code, bubbles: true, cancelable: true }));
  };
}
