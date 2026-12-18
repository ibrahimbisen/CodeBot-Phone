import type { AgentRuntimeSnapshot } from "@codebot/contracts/ipc";

/** The running subagents of each agent, as the host reports them: `null` when the agent has a subagent turn without a count. */
export type SubagentCounts = Record<string, number | null>;

export function subagentCountsOf(turns: AgentRuntimeSnapshot["subagentTurns"]): SubagentCounts {
  const counts: SubagentCounts = {};
  for (const turn of turns ?? []) counts[turn.agentId] = turn.running ?? null;
  return counts;
}

export function sameSubagentCounts(left: SubagentCounts | undefined, right: SubagentCounts): boolean {
  if (!left) return Object.keys(right).length === 0;
  const keys = Object.keys(right);
  return keys.length === Object.keys(left).length && keys.every((key) => left[key] === right[key]);
}

/**
 * The number on the badge of an agent row, like the desktop sidebar: the running subagents plus the running threads
 * that the person started. Without a subagent turn, only the threads count. Nothing to show gives `undefined`.
 */
export function agentBadgeCount(
  reported: number | null | undefined,
  loadedSubagents: number,
  runningThreads: number,
): number | undefined {
  if (reported === 0 && runningThreads === 0) return undefined;
  if (reported !== undefined) return (reported ?? loadedSubagents) + runningThreads;
  return runningThreads > 0 ? runningThreads : undefined;
}
