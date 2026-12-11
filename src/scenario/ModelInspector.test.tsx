// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Domain, ScenarioPublic } from "@/src/contracts";
import { scenario as base, modelOf } from "@/src/review/__fixtures__/modelScenario";
import { DataModel } from "@/src/contracts";
import { EntityInspector, StoreKind } from "./ModelInspector";
import { LiveCounts } from "./ModelResults";

afterEach(cleanup);
const domain = Domain.parse(base.domain);
const stores = [{ id: "db", label: "Profiles DB" }];

describe("EntityInspector", () => {
  it("chooses the database that keeps an entity", () => {
    const onPatch = vi.fn();
    render(<EntityInspector entityId="user" domain={domain} card={{ id: "user" }} stores={stores} onPatch={onPatch} />);
    fireEvent.click(screen.getByRole("button", { name: /^Kept in/ }));
    fireEvent.click(screen.getByRole("option", { name: "Profiles DB" }));
    expect(onPatch).toHaveBeenCalledWith({ store: "db" });
    expect(screen.getByText(/About 1,000 records \(example size, ours\)/)).toBeTruthy();
  });

  it("offers the three storage choices for each relationship from the entity", () => {
    const onPatch = vi.fn();
    render(<EntityInspector entityId="position" domain={domain} card={{ id: "position", store: "db", storage: { works_at: "copied" } }} stores={stores} onPatch={onPatch} />);
    expect(screen.getByText(/many-to-one, about 1 each/)).toBeTruthy();
    expect((screen.getByRole("radio", { name: /^copied/i }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /^reference/i }));
    expect(onPatch).toHaveBeenCalledWith({ storage: { works_at: "reference" } });
  });

  it("says where to choose when no relationship starts at the entity, and when there is no database", () => {
    render(<EntityInspector entityId="org" domain={domain} card={{ id: "org" }} stores={[]} onPatch={() => {}} />);
    expect(screen.getByText(/No relationships start here/)).toBeTruthy();
    expect(screen.getByText("Add a database to the board first.")).toBeTruthy();
  });
});

describe("StoreKind", () => {
  it("sets a database's data model", () => {
    const onKind = vi.fn();
    render(<StoreKind kind="relational" onKind={onKind} />);
    fireEvent.click(screen.getByRole("button", { name: /^Data model/ }));
    fireEvent.click(screen.getByRole("option", { name: /graph/i }));
    expect(onKind).toHaveBeenCalledWith("graph");
  });
});

describe("LiveCounts", () => {
  const scenario = ScenarioPublic.parse(base);
  it("shows your counts as you go, with what is still to choose, and no references", () => {
    render(<LiveCounts model={DataModel.parse(modelOf("copied"))} scenario={scenario} warnings={["Choose how Position to Organisation is stored."]} />);
    expect(screen.getByLabelText("Still to choose").textContent).toContain("Position to Organisation");
    expect(screen.getAllByText("Yours")).toHaveLength(2);
    expect(screen.queryByText("Refer by id")).toBeNull();
  });

  it("asks for a first choice before there is anything to count", () => {
    render(<LiveCounts model={null} scenario={scenario} warnings={[]} />);
    expect(screen.getByText("Put an entity in a database to see counts.")).toBeTruthy();
  });
});
