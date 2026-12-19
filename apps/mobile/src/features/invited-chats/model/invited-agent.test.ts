import type { ChannelAgentState, ChatGuestView } from "@codebot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { invitedAgentActivities, invitedAgents } from "./invited-agent";

const view: ChatGuestView = {
  channelId: "c",
  memberId: "m",
  chatName: "Book club",
  hostName: "Ada",
  mayAskAgents: true,
  agents: [{ id: "a", name: "Chief" }],
};
const state = (agentId: string, kind: ChannelAgentState["state"]): ChannelAgentState => ({
  taskId: `${agentId}-${kind}`,
  agentId,
  name: agentId,
  state: kind,
});

describe("agents in a chat of another person", () => {
  it("offers agents to ask only when the host allows it", () => {
    expect(invitedAgents("s", view, [], []).mentionable.map((agent) => agent.id)).toEqual(["a"]);
    const closed = invitedAgents("s", { ...view, mayAskAgents: false }, [], [state("b", "working")]);
    expect(closed.mentionable).toEqual([]);
    expect(closed.shown.map((agent) => agent.id)).toEqual(["b", "a"]);
  });
  it("shows an agent one time, and waiting wins", () => {
    const shown = invitedAgentActivities([state("a", "working"), state("a", "approval"), state("a", "working")]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ agentId: "a", phase: "waiting", reason: "approval" });
    expect(invitedAgentActivities([state("a", "failed")])).toEqual([]);
  });
});
