// The slice of an Excalidraw element we read. Structural, so tests and the editor both fit and this
// module never imports the (heavy, browser-only) Excalidraw package.
export type SdmShapeData = {
  id: string;
  type: string;
  profile: string;
  params?: Record<string, number>;
  label?: string;
};
export type SdmEdgeData = {
  id: string;
  protocol?: string;
  ops?: string[];
  fanout?: number;
  order?: number;
  async?: boolean;
  missOf?: string;
};
export type CanvasElement = {
  id: string;
  type: string;
  isDeleted?: boolean;
  containerId?: string | null;
  customData?: { sdm?: unknown } & Record<string, unknown>;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};
