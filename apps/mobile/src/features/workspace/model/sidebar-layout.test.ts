// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: test doubles: the stubs hold only the members the list reads.
import type { ChannelSummary, SidebarLayoutSnapshot, SidebarPlacements } from "@codebot/contracts/ipc";
import { mobileTranslateFor } from "@codebot/i18n/mobile";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/text", () => ({ currentText: () => ({ t: mobileTranslateFor("en") }) }));

import { chatMenuPlace, mobileSidebarItems, withProjectFolders } from "./sidebar-layout";
import type { MobileAgent } from "./workspace-types";

const agent = (id: string) => ({ id, name: id, title: id }) as MobileAgent;
const channel = (id: string) => ({ id, name: id, createdAt: "2026-01-01T00:00:00Z" }) as ChannelSummary;

const layout: SidebarLayoutSnapshot = {
  revision: 1,
  sections: [
    { id: "home", name: "Home" },
    { id: "work", name: "Work" },
    { id: "all", name: "All projects" },
    { id: "apps", name: "Apps", parentId: "all" },
  ],
  order: ["people", "home", "work", "all", "apps", "unassigned"],
  agentAssignments: { a1: "work", a2: "apps", g1: "work" },
  agentOrder: ["g1", "a2", "a1"],
};

const projects = ["alpha", "beta", "gamma", "delta", "site", "draft", "notes"].map((id) => ({
  id,
  name: id,
  agentIds: [] as string[],
}));

const placements: SidebarPlacements = {
  alpha: { parentId: "apps", beforeSectionId: "project:beta" },
  beta: { parentId: "apps", beforeSectionId: "project:gamma" },
  gamma: { parentId: "apps", beforeSectionId: "project:delta" },
  delta: { parentId: "apps", beforeSectionId: null },
  site: { parentId: "all", beforeSectionId: "project:notes" },
  notes: { parentId: "all", beforeSectionId: null },
  draft: { parentId: "project:site", beforeSectionId: null },
};

function rows(snapshot: SidebarLayoutSnapshot | null, channels: ChannelSummary[] = []) {
  const agents = ["a1", "a2", "a3"].map(agent);
  return mobileSidebarItems(snapshot, agents, channels).map((item) =>
    item.kind === "section"
      ? `${"-".repeat(item.depth)}[${item.title}]`
      : `${"-".repeat("depth" in item ? (item.depth ?? 0) : 0)}${item.id}`,
  );
}

describe("the agent list has the folder tree of the desktop sidebar", () => {
  it("puts each project under its own parent, in the order that the desktop saved", () => {
    const merged = withProjectFolders(layout, projects, ["a1", "a2", "a3"], placements);
    expect(rows(merged, [channel("g1")])).toEqual([
      "[Home]",
      "[Work]",
      "g1",
      "a1",
      "[All projects]",
      "-[Apps]",
      "-a2",
      "--[alpha]",
      "--[beta]",
      "--[gamma]",
      "--[delta]",
      "-[site]",
      "--[draft]",
      "-[notes]",
      "[Unassigned]",
      "a3",
    ]);
  });

  it("does not put a folder after the folder of another parent when the order is flat", () => {
    const flat: SidebarLayoutSnapshot = {
      ...layout,
      order: ["people", "all", "work", "apps", "unassigned"],
    };
    expect(rows(flat).filter((row) => row.startsWith("[") || row.startsWith("-["))).toEqual([
      "[All projects]",
      "-[Apps]",
      "[Work]",
      "[Unassigned]",
    ]);
  });
});

describe("group chats in the agent list", () => {
  it("shows a group chat at its place in the folder, between agents", () => {
    const placed: SidebarLayoutSnapshot = { ...layout, agentOrder: ["a1", "g1"] };
    expect(rows(placed, [channel("g1")]).slice(1, 4)).toEqual(["[Work]", "a1", "g1"]);
  });

  it("shows a group chat without a saved place in Unassigned, after the placed chats and before the unplaced agents", () => {
    const missing: SidebarLayoutSnapshot = { ...layout, agentAssignments: {}, agentOrder: ["a3"] };
    expect(rows(missing, [channel("g2")]).slice(-5)).toEqual(["[Unassigned]", "a3", "g2", "a1", "a2"]);
  });

  it("shows a chat in Unassigned when its folder is not in the folder order", () => {
    const lost: SidebarLayoutSnapshot = { ...layout, agentAssignments: { a1: "gone" }, agentOrder: [] };
    expect(rows(lost)).toContain("[Unassigned]");
  });
});

describe("chat places in a project", () => {
  const withProject = (chatPlaces: SidebarPlacements, agentIds: string[] = []) =>
    withProjectFolders(
      { ...layout, agentOrder: ["a1", "a3", "g1"] },
      [{ id: "alpha", name: "alpha", agentIds }],
      ["a1", "a2", "a3"],
      { alpha: { parentId: null, beforeSectionId: null }, ...chatPlaces },
      ["g1"],
    );

  it("shows a group chat in the project and keeps the order of the person", () => {
    const merged = withProject({ "chat:g1": { parentId: "project:alpha", beforeSectionId: "a3" } }, ["a1", "a3"]);
    expect(merged?.agentAssignments.g1).toBe("project:alpha");
    expect(merged?.agentOrder.filter((id) => ["a1", "g1", "a3"].includes(id))).toEqual(["a1", "g1", "a3"]);
  });

  it("ignores a place in a project that is not shown, and a place without data", () => {
    const merged = withProject({ "chat:g1": { parentId: "project:gone", beforeSectionId: null } });
    expect(merged?.agentAssignments.g1).toBe("work");
    expect(withProject({})?.agentOrder).toEqual(["a1", "a3", "g1"]);
  });
});

describe("chatMenuPlace", () => {
  const withAgent = [{ id: "site", name: "Site", agentIds: ["p1"] }];

  it("gives the project of a pinned agent in a project, not Unassigned", () => {
    const shown = withProjectFolders(layout, withAgent, ["p1"], {}, ["p1"]);
    expect(chatMenuPlace(layout, shown, "p1")).toEqual({ sectionId: "project:site", projectName: "Site" });
  });

  it("gives the project of a group chat that the desktop put in a project", () => {
    const places: SidebarPlacements = { "chat:g9": { parentId: "project:site", beforeSectionId: null } };
    const shown = withProjectFolders(layout, withAgent, ["g9"], places, ["g9"]);
    expect(chatMenuPlace(layout, shown, "g9")).toEqual({ sectionId: "project:site", projectName: "Site" });
  });

  it("gives the folder of the host when the chat is in no project", () => {
    const shown = withProjectFolders(layout, withAgent, ["a1"], {}, ["a1"]);
    expect(chatMenuPlace(layout, shown, "a1")).toEqual({ sectionId: "work", projectName: null });
  });

  it("gives Unassigned only for a chat in no folder and no project, also for an older host", () => {
    expect(chatMenuPlace(layout, layout, "free")).toEqual({ sectionId: "unassigned", projectName: null });
    expect(chatMenuPlace(null, null, "a1")).toEqual({ sectionId: "unassigned", projectName: null });
    const gone = { ...layout, agentAssignments: { a1: "deleted" } };
    expect(chatMenuPlace(gone, gone, "a1")).toEqual({ sectionId: "unassigned", projectName: null });
  });
});
