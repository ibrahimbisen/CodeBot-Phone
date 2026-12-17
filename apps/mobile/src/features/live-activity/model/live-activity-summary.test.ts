import { mobileTranslateFor } from "@codebot/i18n/mobile";
import type { AgentRuntimeSnapshot } from "@codebot/contracts/ipc";
import { liveActivitySummaryAgents, liveActivitySummaryProps } from "@codebot/team-client/live-activity-summary";
import { describe, expect, it } from "vitest";

const t = mobileTranslateFor("en");

describe("liveActivitySummaryProps", () => {
  it("counts agents, subagents and servers, and lists agents with their server", () => {
    const props = liveActivitySummaryProps(
      [
        {
          name: "Studio",
          agents: [
            { name: "Ada", subagents: 2 },
            { name: "Bo", subagents: 0 },
          ],
        },
        { name: "Laptop", agents: [{ name: "Cy", subagents: 1 }] },
        { name: "Idle box", agents: [] },
      ],
      { t, scope: "all", idle: "end" },
    );
    expect(props?.label).toBe("Everything working");
    expect(props?.title).toBe("3 agents working");
    expect(props?.detail).toBe("3 subagents · 2 servers");
    expect(props?.compact).toBe("3");
    expect(props?.rows).toEqual([
      { name: "Ada", text: "Studio · 2 subagents" },
      { name: "Bo", text: "Studio" },
      { name: "Cy", text: "Laptop · 1 subagent" },
    ]);
  });

  it("names the agent and server when one agent works", () => {
    const props = liveActivitySummaryProps([{ name: "Studio", agents: [{ name: "Ada", subagents: 0 }] }], {
      t,
      scope: "server",
      idle: "end",
    });
    expect(props?.label).toBe("Studio");
    expect(props?.title).toBe("1 agent working");
    expect(props?.detail).toBe("Ada · Studio");
  });

  it("ends or shows all idle when nothing works", () => {
    const servers = [{ name: "Studio", agents: [] }];
    expect(liveActivitySummaryProps(servers, { t, scope: "all", idle: "end" })).toBeNull();
    const idle = liveActivitySummaryProps(servers, { t, scope: "all", idle: "idle" });
    expect(idle?.title).toBe("All idle");
    expect(idle?.compact).toBe("0");
  });
});

describe("liveActivitySummaryAgents", () => {
  it("counts working agents and subagents, and leaves out agents that wait", () => {
    const snapshot = {
      agents: [
        { id: "a", name: "Ada" },
        { id: "b", name: "Bo" },
        { id: "c", name: "Cy" },
        { id: "d", name: "Di" },
      ],
      activeTurns: [
        { agentId: "a", threadId: "t", turnId: "1" },
        { agentId: "b", threadId: "t", turnId: "2" },
      ],
      work: [{ agentId: "d", status: "failed" }],
      pendingApprovals: [{ agentId: "b" }],
      pendingBrowserTakeovers: [],
      pendingPrompts: [],
      subagentTurns: [
        { agentId: "a", turnId: "1", running: 3 },
        { agentId: "c", turnId: "9" },
      ],
    } as unknown as AgentRuntimeSnapshot;
    expect(liveActivitySummaryAgents(snapshot)).toEqual([
      { id: "a", name: "Ada", subagents: 3 },
      { id: "c", name: "Cy", subagents: 1 },
    ]);
  });
});
