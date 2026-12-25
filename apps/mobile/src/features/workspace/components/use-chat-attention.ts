import { agentNotificationLevelMap } from "@codebot/contracts/ipc";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import { AgentRunningContext } from "@/features/agents/components/agent-running-badge";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import { useSyncedNotificationLevels } from "@/features/settings/model/notification-levels";
import {
  agentListWaitReason,
  useAgentListActivity,
  useAgentListUnreadCount,
  useAgentListUnreadThreads,
} from "@/features/workspace/components/use-agent-activity";
import { selectLiveState } from "@/features/workspace/components/use-live-workspace";
import {
  useMobileWorkspaceReader,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import type { MobileAgentWaitReason } from "@/features/workspace/model/agent-activity";
import { type ChannelWaitRequest, channelWaitReason } from "@/features/workspace/model/chat-attention";
import { queryKeys } from "@/features/workspace/model/query-keys";
import { showsOnline } from "@/features/workspace/model/server-status";

/** Whether the user muted this chat (notification level "nothing"): the desktop then counts it in gray. */
export function useAgentMuted(serverId: string, agentId: string): boolean {
  return useSyncedNotificationLevels((state) => {
    const levels = state.servers[serverId];
    return levels ? agentNotificationLevelMap(levels).get(agentId) === "nothing" : false;
  });
}

/** All that the marks of one agent chat need. */
export function useAgentAttention(agent: { id: string; serverId: string }) {
  const activity = useAgentListActivity(agent.id);
  const unreadCount = useAgentListUnreadCount(agent.id);
  const unreadThreads = useAgentListUnreadThreads(agent.id);
  const muted = useAgentMuted(agent.serverId, agent.id);
  const running = useContext(AgentRunningContext).counts.get(agent.id) !== undefined;
  const waitReason = agentListWaitReason(activity);
  const working = running || (activity !== undefined && activity.phase !== "waiting");
  return { activity, waitReason, working, unreadCount, unreadThreads, muted };
}

/** Whether a group chat waits for you: a question, an approval or a take over of one of its agents. */
export function useChannelWaitReason(
  serverId: string,
  threads: readonly { agentId: string; threadId: string }[] | undefined,
): MobileAgentWaitReason | undefined {
  const liveState = useMobileWorkspaceSelector(selectLiveState);
  const online = useMobileWorkspaceSelector((workspace) =>
    workspace.servers.some((server) => server.id === serverId && showsOnline(server)),
  );
  const select = useCallback(() => {
    if (!online) return undefined;
    const { activityByServer, threadWaitsByServer } = liveState.get();
    const requests: ChannelWaitRequest[] = [...(threadWaitsByServer[serverId] ?? [])];
    for (const [agentId, activity] of Object.entries(activityByServer[serverId] ?? {}))
      if (activity.phase === "waiting" && activity.reason)
        requests.push({ agentId, threadId: activity.threadId, reason: activity.reason });
    return channelWaitReason(threads, requests);
  }, [liveState, online, serverId, threads]);
  return useSyncExternalStore(liveState.subscribe, select);
}

/** When the running work of an agent started, from its queue. Older desktop apps send it too. */
export function useRunStart(serverId: string, agentId: string, turnId: string | null | undefined, enabled: boolean) {
  const queryScope = useQueryScope();
  const workspace = useMobileWorkspaceReader();
  return (
    useQuery({
      queryKey: queryKeys.runStart(queryScope, serverId, agentId, turnId ?? null),
      enabled,
      retry: false,
      staleTime: Infinity,
      // The delivery can be a moment behind the turn: ask again until the start time is there.
      refetchInterval: (query) => (query.state.data ? false : 5_000),
      queryFn: async () => {
        const queue = await workspace().loadQueue(agentId, serverId);
        const running = queue.deliveries.find(
          (delivery) => delivery.status === "starting" || delivery.status === "running",
        );
        return running?.createdAt ?? null;
      },
    }).data ?? null
  );
}

const CLOCK_MS = 30_000;
const listeners = new Set<() => void>();
let now = Date.now();
let clock: ReturnType<typeof setInterval> | undefined;

function subscribeClock(listener: () => void) {
  listeners.add(listener);
  now = Date.now();
  clock ??= setInterval(() => {
    now = Date.now();
    for (const each of listeners) each();
  }, CLOCK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(clock);
    clock = undefined;
  };
}

/** One clock for all row times ("2 min", "11 min"). It runs only while a row needs it. */
export function useRowClock(active: boolean): number {
  const subscribe = useCallback(
    (listener: () => void) => (active ? subscribeClock(listener) : () => undefined),
    [active],
  );
  const value = useSyncExternalStore(subscribe, () => now);
  useEffect(() => {
    if (!active) return;
    now = Date.now();
  }, [active]);
  return active ? value : now;
}
