import type { AgentTask, SidebarLayoutSnapshot } from "@codebot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { isProjectSectionId, sidebarThreads, withProjectFolders } from "./project-folders";

const layout: SidebarLayoutSnapshot = {
  revision: 1,
  sections: [{ id: "work", name: "Work" }],
  order: ["people", "work", "unassigned"],
  agentAssignments: { a: "work" },
  agentOrder: ["a", "b", "c"],
};

function task(id: string, state: AgentTask["state"], origin: AgentTask["origin"], updatedAt: string): AgentTask {
  return {
    id,
    agentId: "a",
    threadId: `thread-${id}`,
    origin,
    title: id,
    state,
    outcome: null,
    hold: null,
    activeTurnId: null,
    progress: null,
    error: null,
    queuedMessages: [],
    createdAt: updatedAt,
    updatedAt,
    closedAt: null,
  };
}

describe("project folders like the desktop sidebar", () => {
  it("puts each project after the people and moves its agents into it", () => {
    const merged = withProjectFolders(
      layout,
      [{ id: "p1", name: "Site", agentIds: ["a", "b", "gone"] }],
      ["a", "b", "c"],
    );
    expect(merged?.order).toEqual(["people", "project:p1", "work", "unassigned"]);
    expect(merged?.agentAssignments).toEqual({ a: "project:p1", b: "project:p1" });
    expect(merged?.sections[0]).toEqual({ id: "project:p1", name: "Site" });
    expect(isProjectSectionId("project:p1")).toBe(true);
    expect(isProjectSectionId("work")).toBe(false);
  });

  it("keeps the layout when there is no project", () => {
    expect(withProjectFolders(layout, [], ["a"])).toBe(layout);
  });
});

describe("threads under an agent like the desktop sidebar", () => {
  it("shows only running threads, newest first", () => {
    const threads = sidebarThreads([
      task("old-agent", "idle", "agent", "2026-12-01T00:00:00Z"),
      task("user-idle", "idle", "user", "2026-12-03T00:00:00Z"),
      task("user-running", "running", "user", "2026-12-02T00:00:00Z"),
      task("agent-running", "running", "agent", "2026-12-05T00:00:00Z"),
      task("closed", "closed", "agent", "2026-12-04T00:00:00Z"),
    ]);
    expect(threads.map((entry) => entry.id)).toEqual(["agent-running", "user-running"]);
  });
});

describe("nested projects from the places that the host keeps for each person", () => {
  const projects = [
    { id: "p1", name: "Site", agentIds: ["a"] },
    { id: "p2", name: "Docs", agentIds: ["b"] },
  ];

  it("puts a project in another project and a folder in a project", () => {
    const merged = withProjectFolders(layout, projects, ["a", "b", "c"], {
      p2: { parentId: "project:p1", beforeSectionId: null },
      "folder:work": { parentId: "project:p2", beforeSectionId: null },
    });
    expect(merged?.sections.find((section) => section.id === "project:p2")?.parentId).toBe("project:p1");
    expect(merged?.sections.find((section) => section.id === "project:p1")?.parentId).toBeUndefined();
    expect(merged?.sections.find((section) => section.id === "work")?.parentId).toBe("project:p2");
    expect(merged?.order).toEqual(["people", "project:p1", "unassigned", "project:p2", "work"]);
  });

  it("ignores a place whose parent is gone", () => {
    const merged = withProjectFolders(layout, projects, ["a"], { p1: { parentId: "project:gone", beforeSectionId: null } });
    expect(merged?.sections.find((section) => section.id === "project:p1")?.parentId).toBeUndefined();
  });
});
