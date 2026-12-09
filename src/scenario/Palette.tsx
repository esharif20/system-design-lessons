"use client";
import type { ComponentType } from "@/src/contracts/components";
import { ComponentIcon, TYPE_LABEL } from "./componentMeta";

export const DRAG_TYPE = "application/x-sdm-component";

export function Palette({ palette, onAdd }: { palette: readonly ComponentType[]; onAdd: (t: ComponentType) => void }) {
  return (
    <nav aria-label="Components" className="flex shrink-0 gap-1 overflow-x-auto border-b border-neutral-300 bg-white/90 p-2 md:w-44 md:flex-col md:overflow-x-visible md:border-b-0 md:border-r">
      <p className="hidden px-1 pb-1 font-mono md:block text-[11px] uppercase tracking-wide text-neutral-500">Components</p>
      {palette.map((t) => (
        <button
          key={t}
          type="button"
          draggable
          onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)}
          onClick={() => onAdd(t)}
          className="flex shrink-0 items-center gap-2 border border-neutral-300 bg-white px-2 py-2 text-left text-sm transition-colors hover:border-[#004add] hover:text-[#004add]"
        >
          <ComponentIcon type={t} />
          {TYPE_LABEL[t]}
        </button>
      ))}
      <p className="hidden px-1 pt-2 text-xs md:block text-neutral-500">Click or drag onto the board. Draw arrows from one box to another.</p>
    </nav>
  );
}
