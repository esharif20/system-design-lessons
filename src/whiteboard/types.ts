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
// An entity card on a data-model board (ADR 0009), in customData.sdmEntity. `id` is a domain entity
// id; `store` is the sdm id of the database component it is kept in; `storage` holds, for each domain
// relationship from this entity, how it is stored. A database component's kind is its sdm `storeKind`.
export type SdmEntityData = {
  id: string;
  store?: string;
  storage?: Record<string, "embedded" | "reference" | "copied">;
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
