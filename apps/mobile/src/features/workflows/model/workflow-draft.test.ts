import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-crypto", () => ({ randomUUID: () => "new" }));

const { draftChanged, draftFrom, draftGraph, useWorkflowDraft } = await import("./workflow-draft");

function draft() {
  const current = useWorkflowDraft.getState().draft;
  if (!current) throw new Error("No draft");
  return current;
}

beforeEach(() => useWorkflowDraft.getState().start(draftFrom("server", null, "First")));

describe("a save of a workflow draft", () => {
  it("leaves nothing to save when nothing changed", () => {
    const sent = draft();
    useWorkflowDraft.getState().setTitle("Second");
    useWorkflowDraft.getState().saved("flow", { revision: 1, graph: draftGraph(sent), title: "Second" });
    expect(draft()).toMatchObject({ workflowId: "flow", baseRevision: 1 });
    expect(draftChanged(draft())).toBe(false);
  });

  it("keeps a change that the user made while the save ran as not saved", () => {
    const sent = draft();
    useWorkflowDraft.getState().setFields("trigger-start", { trigger: "schedule" });
    useWorkflowDraft.getState().saved("flow", { revision: 1, graph: draftGraph(sent), title: "First" });
    expect(draftChanged(draft())).toBe(true);
    expect(draft().graph.nodes[0]?.fields.trigger).toBe("schedule");
  });

  it("does not touch the draft of another workflow", () => {
    useWorkflowDraft.getState().saved("flow", { revision: 1, title: "First" });
    useWorkflowDraft.getState().saved("other", { revision: 9, title: "Other" });
    expect(draft()).toMatchObject({ workflowId: "flow", baseRevision: 1, savedTitle: "First" });
  });
});
