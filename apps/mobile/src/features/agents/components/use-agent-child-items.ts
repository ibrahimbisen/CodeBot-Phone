import type { AgentTasksSnapshot, ConversationMessage, SidebarPlacements } from "@codebot/contracts/ipc";
import { type QueryObserverResult, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import { selectLiveState } from "@/features/workspace/components/use-live-workspace";
import {
  useMobileWorkspaceReader,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";
import { type MobileAgentChildItem, sidebarThreads } from "@/features/workspace/model/sidebar-layout";
import { agentBadgeCount } from "@/features/workspace/model/subagent-counts";
import type { SidebarProject } from "@/features/workspace/model/workspace-types";

const NO_CHILDREN: readonly MobileAgentChildItem[] = [];
const NO_PROJECTS: readonly SidebarProject[] = [];
const NO_PLACEMENTS: SidebarPlacements = {};
/**
 * The phone does not receive the `projects-changed` event yet, so it reads the projects again now and then, when an
 * agent or the layout changes, and when the app comes to the front.
 */
const PROJECTS_REFRESH_MS = 20_000;
const TASKS_STALE_MS = 60_000;

interface RunningSubagents {
  agentId: string;
  messageId: string;
  running: number;
  title: string;
}

function taskSnapshots(results: QueryObserverResult<AgentTasksSnapshot>[]) {
  return results.map((result) => result.data);
}

/** The messages of a chat with subagents that still run, newest first. */
function runningSubagents(agentId: string, messages: readonly ConversationMessage[]): RunningSubagents[] {
  const groups: RunningSubagents[] = [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const running = message?.subagents?.filter((subagent) => subagent.status === "running") ?? [];
    if (!message || running.length === 0) continue;
    groups.push({ agentId, messageId: message.id, running: running.length, title: running[0]?.title ?? "" });
  }
  return groups;
}

/**
 * The rows under each agent of the home list, like the desktop sidebar: the open threads of the agent (from the
 * thread list of the host, kept up to date by `agent-tasks-changed`) and the subagents that run in a chat this phone
 * has loaded.
 */
export function useAgentChildItems(
  serverId: string,
  agentIds: readonly string[],
  online: boolean,
  expanded: ReadonlySet<string>,
): { children: (agentId: string) => readonly MobileAgentChildItem[]; badges: ReadonlyMap<string, number> } {
  const queryScope = useQueryScope();
  const workspace = useMobileWorkspaceReader();
  const tasksEnabled = useMobileWorkspaceSelector((current) => online && current.canUseTasks(serverId));
  const snapshots = useQueries({
    queries: agentIds.map((agentId) => ({
      queryKey: queryKeys.agentTasks(queryScope, serverId, agentId),
      queryFn: () => workspace().loadAgentTasks(agentId, serverId),
      enabled: tasksEnabled,
      staleTime: TASKS_STALE_MS,
      retry: false,
    })),
    combine: taskSnapshots,
  });
  const liveState = useMobileWorkspaceSelector(selectLiveState);
  const conversationStore = useMobileWorkspaceSelector((current) => current.conversationStore);
  const readSubagents = useCallback(
    () =>
      online
        ? JSON.stringify(
            agentIds.flatMap((agentId) => runningSubagents(agentId, conversationStore.get(agentId)?.messages ?? [])),
          )
        : "[]",
    [online, agentIds, conversationStore],
  );
  const subagentsKey = useSyncExternalStore(liveState.subscribe, readSubagents);
  const readReported = useCallback(
    () => (online ? JSON.stringify(liveState.get().subagentCountsByServer[serverId] ?? {}) : "{}"),
    [online, liveState, serverId],
  );
  const reportedKey = useSyncExternalStore(liveState.subscribe, readReported);
  return useMemo(() => {
    const children = new Map<string, MobileAgentChildItem[]>();
    const add = (agentId: string, item: MobileAgentChildItem) => {
      const list = children.get(agentId) ?? [];
      list.push(item);
      children.set(agentId, list);
    };
    const reported: Record<string, number | null> = JSON.parse(reportedKey);
    const groups: RunningSubagents[] = JSON.parse(subagentsKey);
    const loaded = new Map<string, number>();
    for (const group of groups) {
      loaded.set(group.agentId, (loaded.get(group.agentId) ?? 0) + group.running);
      add(group.agentId, { kind: "subagents", id: `${group.agentId}:${group.messageId}`, ...group });
    }
    const runningThreads = new Map<string, number>();
    if (tasksEnabled)
      snapshots.forEach((snapshot, index) => {
        const agentId = agentIds[index];
        if (!snapshot || snapshot.agentId !== agentId) return;
        const running = snapshot.tasks.filter((task) => task.origin === "user" && task.state === "running").length;
        if (running > 0) runningThreads.set(agentId, running);
        for (const task of sidebarThreads(snapshot.tasks))
          add(agentId, { kind: "thread", id: `${agentId}:${task.id}`, agentId, task });
      });
    const badges = new Map<string, number>();
    for (const agentId of agentIds) {
      const count = agentBadgeCount(reported[agentId], loaded.get(agentId) ?? 0, runningThreads.get(agentId) ?? 0);
      if (count !== undefined) badges.set(agentId, count);
      // The host counts subagents of chats this phone has not opened. One row stands for them and opens the chat.
      const rest = (reported[agentId] ?? 0) - (loaded.get(agentId) ?? 0);
      if (rest > 0)
        add(agentId, { kind: "subagents", id: `${agentId}:rest`, agentId, messageId: "", running: rest, title: "" });
    }
    return {
      children: (agentId: string) => (expanded.has(agentId) ? (children.get(agentId) ?? NO_CHILDREN) : NO_CHILDREN),
      badges,
    };
  }, [agentIds, snapshots, subagentsKey, reportedKey, tasksEnabled, expanded]);
}

/**
 * The projects of the host that are not archived. The desktop shows each one as a folder of its agents. A member
 * that may not read the projects gets none.
 */
export function useSidebarProjects(serverId: string, online: boolean): readonly SidebarProject[] {
  const queryScope = useQueryScope();
  const workspace = useMobileWorkspaceReader();
  const enabled = useMobileWorkspaceSelector((current) => online && current.canUseProjects(serverId));
  const projects = useQuery({
    queryKey: queryKeys.sidebarProjects(queryScope, serverId),
    queryFn: () => workspace().loadSidebarProjects(serverId),
    enabled,
    staleTime: PROJECTS_REFRESH_MS / 2,
    refetchInterval: PROJECTS_REFRESH_MS,
    retry: false,
  }).data;
  return enabled && projects ? projects : NO_PROJECTS;
}

/**
 * Where this person put the projects on the desktop (a project in a folder or in another project). The host keeps it
 * for each person, so the phone shows the same nesting. Without it, the projects stay at the top.
 */
export function useSidebarPlacements(serverId: string, online: boolean): SidebarPlacements {
  const queryScope = useQueryScope();
  const workspace = useMobileWorkspaceReader();
  const enabled = useMobileWorkspaceSelector((current) => online && current.canUseProjects(serverId));
  const placements = useQuery({
    queryKey: queryKeys.sidebarPlacements(queryScope, serverId),
    queryFn: () => workspace().loadSidebarPlacements(serverId),
    enabled,
    staleTime: PROJECTS_REFRESH_MS / 2,
    refetchInterval: PROJECTS_REFRESH_MS,
    retry: false,
  }).data;
  return enabled && placements ? placements : NO_PLACEMENTS;
}
