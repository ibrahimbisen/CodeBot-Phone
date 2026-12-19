import type { ChannelAgentState, ChannelMessage, ChatGuestView } from "@codebot/contracts/ipc";
import type { MobileAgentActivity } from "@/features/workspace/model/agent-activity";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";

function invitedAgent(serverId: string, id: string, name: string): MobileAgent {
  return {
    id,
    serverId,
    name,
    title: "",
    description: "",
    preview: "",
    updatedLabel: "",
    updatedAt: null,
    avatarSeed: id,
    avatarHue: null,
    avatarColor: null,
  };
}

export function invitedAgents(
  serverId: string,
  view: ChatGuestView | null,
  messages: readonly ChannelMessage[],
  states: readonly ChannelAgentState[],
): { shown: MobileAgent[]; mentionable: MobileAgent[] } {
  const names = new Map<string, string>();
  for (const { author } of messages) if (author.kind === "agent") names.set(author.id, author.name);
  for (const state of states) names.set(state.agentId, state.name);
  for (const agent of view?.agents ?? []) names.set(agent.id, agent.name);
  return {
    shown: [...names].map(([id, name]) => invitedAgent(serverId, id, name)),
    mentionable: view?.mayAskAgents ? view.agents.map(({ id, name }) => invitedAgent(serverId, id, name)) : [],
  };
}

export function invitedAgentActivities(states: readonly ChannelAgentState[]): MobileAgentActivity[] {
  const activities = new Map<string, MobileAgentActivity>();
  for (const { agentId, state } of states) {
    if (state === "failed" || activities.get(agentId)?.phase === "waiting") continue;
    activities.set(agentId, {
      agentId,
      turnId: null,
      detail: null,
      ...(state === "approval" ? { phase: "waiting", reason: "approval" } : { phase: "working" }),
    });
  }
  return [...activities.values()];
}
