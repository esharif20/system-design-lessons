"use client";
import type { ComponentType } from "@/src/contracts/components";
import { TYPE_TONE } from "@/src/whiteboard/kit";
import { ComponentIcon, TYPE_LABEL } from "./componentMeta";

export const DRAG_TYPE = "application/x-sdm-component";

// Tone swatches match the shapes on the board: one tone per category.
export const TONE_CLASS: Record<(typeof TYPE_TONE)[ComponentType], string> = {
  neutral: "bg-[#e8ecf3]",
  compute: "bg-[#cfe2fb]",
  memory: "bg-[#c4ebe4]",
  storage: "bg-[#ddd0f3]",
  async: "bg-[#f6e9b0]",
  model: "bg-[#f6cfe3]",
};

function Item({ t, onAdd, grid }: { t: ComponentType; onAdd: (t: ComponentType) => void; grid?: boolean }) {
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)}
      onClick={() => onAdd(t)}
      className={`flex min-h-11 items-center gap-3 rounded-xl border border-neutral-200 bg-white px-2.5 py-2 text-start text-sm font-medium transition-[transform,border-color] duration-150 ease-out hover:border-[#004add] active:scale-[0.97] ${grid ? "flex-col justify-center text-center" : ""}`}
    >
      <span className={`grid size-9 shrink-0 place-items-center rounded-lg text-[#14181f] ${TONE_CLASS[TYPE_TONE[t]]}`}><ComponentIcon type={t} /></span>
      {TYPE_LABEL[t]}
    </button>
  );
}

// Desktop: a 220px column. Phone: the same buttons in a two-column grid inside a bottom sheet.
export function Palette({ palette, onAdd, sheet, rail }: { palette: readonly ComponentType[]; onAdd: (t: ComponentType) => void; sheet?: boolean; rail?: boolean }) {
  // Tablet: a 55px rail of icons; the name is the accessible label and a tooltip.
  if (rail) {
    return (
      <nav aria-label="Component bar" className="flex w-[55px] shrink-0 flex-col items-center gap-2 overflow-y-auto border-e border-neutral-200 bg-white py-3">
        {palette.map((t) => (
          <button key={t} type="button" draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)} onClick={() => onAdd(t)} aria-label={TYPE_LABEL[t]} title={TYPE_LABEL[t]} className={`grid size-11 place-items-center rounded-xl border border-neutral-200 text-[#14181f] transition-[transform,border-color] duration-150 ease-out hover:border-[#004add] active:scale-[0.97] ${TONE_CLASS[TYPE_TONE[t]]}`}>
            <ComponentIcon type={t} />
          </button>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Component bar" className={sheet ? "p-4" : "hidden w-[220px] shrink-0 flex-col gap-2 overflow-y-auto border-e border-neutral-200 bg-white p-3 lg:flex"}>
      <p className="px-1 pb-1 text-[13px] font-semibold text-neutral-600">Components</p>
      <div className={sheet ? "grid grid-cols-2 gap-2" : "flex flex-col gap-2"}>
        {palette.map((t) => <Item key={t} t={t} onAdd={onAdd} grid={sheet} />)}
      </div>
      <p className="px-1 pt-2 text-[13px] leading-snug text-neutral-600">Click or drag onto the board, then draw arrows from one box to another.</p>
    </nav>
  );
}
