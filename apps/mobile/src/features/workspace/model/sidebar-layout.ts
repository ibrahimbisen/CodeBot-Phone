import type { AgentTask, ChannelSummary, SidebarLayoutAction, SidebarLayoutSnapshot } from "@codebot/contracts/ipc";
import {
  SIDEBAR_UNASSIGNED_SECTION_ID,
  sidebarFolderAncestors,
  sidebarFolderParents,
  sidebarFolderPath,
  sidebarFolderTreeOrder,
} from "@codebot/contracts/ipc";
import type { MobileTranslate } from "@codebot/i18n/mobile";
import { currentText } from "@/shared/lib/text";
import { isProjectSectionId } from "./project-folders";
import type { MobileAgent } from "./workspace-types";

/**
 * The desktop name of the folder of the agents that are in no folder (`sidebar.section.unassigned`). The mobile catalog
 * has no key for it: packages/ are copies of the Mac app repository, so a key needs a change there. English only.
 */
const UNASSIGNED_FOLDER_TITLE = "Unassigned";

export { isProjectSectionId, projectSectionId, sidebarThreads, withProjectFolders } from "./project-folders";

export type MobileSidebarItem =
  | { kind: "waiting"; id: string; count: number }
  | { kind: "unread"; id: string; count: number }
  | {
      kind: "section";
      id: string;
      name: string;
      title: string;
      parentName: string | null;
      ancestorIds: readonly string[];
      custom: boolean;
      empty: boolean;
      /** How many folders hold this one. The desktop indents each level by one step. */
      depth: number;
      /** The chats in this folder and the folders in it, shown as "(n)" when the folder is closed. */
      chatCount: number;
      /** A project folder: it has a project record and a working folder. */
      project: boolean;
    }
  | { kind: "agent"; id: string; agent: MobileAgent; depth?: number }
  | { kind: "channel"; id: string; channel: ChannelSummary; depth?: number }
  | { kind: "thread"; id: string; agentId: string; task: AgentTask; depth?: number }
  | {
      kind: "subagents";
      id: string;
      agentId: string;
      messageId: string;
      running: number;
      title: string;
      depth?: number;
    };

/** The rows under an agent row: its open threads and its running subagents (like the desktop sidebar). */
export type MobileAgentChildItem = Extract<MobileSidebarItem, { kind: "thread" | "subagents" }>;

type MobileChatItem = Extract<MobileSidebarItem, { kind: "agent" | "channel" }>;

export type MobileChatOrder = "manual" | "recent" | "unread-group" | "unread-first";

export const MOBILE_CHAT_ORDERS = [
  "manual",
  "recent",
  "unread-group",
  "unread-first",
] as const satisfies readonly MobileChatOrder[];

export function mobileChatOrderSortsSections(order: MobileChatOrder): boolean {
  return order === "recent" || order === "unread-first";
}

function chatActivity(chat: MobileChatItem): number {
  const at = chat.kind === "agent" ? chat.agent.updatedAt : (chat.channel.lastMessage?.at ?? chat.channel.createdAt);
  const time = at ? Date.parse(at) : Number.NaN;
  return Number.isNaN(time) ? 0 : time;
}

function byRecent<Item extends MobileChatItem>(chats: readonly Item[]): Item[] {
  return [...chats].sort((a, b) => chatActivity(b) - chatActivity(a));
}

function chatItems(layout: SidebarLayoutSnapshot | null, agents: MobileAgent[], channels: ChannelSummary[]) {
  const chats: MobileChatItem[] = [
    ...channels.map((channel) => ({ kind: "channel" as const, id: channel.id, channel })),
    ...agents.map((agent) => ({ kind: "agent" as const, id: agent.id, agent })),
  ];
  if (!layout) return chats;
  const positions = new Map(layout.agentOrder.map((id, index) => [id, index]));
  return chats.sort((a, b) => (positions.get(a.id) ?? positions.size) - (positions.get(b.id) ?? positions.size));
}

export function mobileSidebarItems(
  layout: SidebarLayoutSnapshot | null,
  agents: MobileAgent[],
  channels: ChannelSummary[],
  collapsedSectionIds: ReadonlySet<string> = new Set(),
  t: MobileTranslate = currentText().t,
  order: {
    recent?: boolean;
    unreadFirst?: ReadonlySet<string> | null;
    aside?: ReadonlySet<string> | null;
    children?: (agentId: string) => readonly MobileAgentChildItem[];
  } = {},
): MobileSidebarItem[] {
  const { recent, unreadFirst, aside, children } = order;
  const withChildren = (group: readonly MobileSidebarItem[]): MobileSidebarItem[] =>
    children
      ? group.flatMap((item): MobileSidebarItem[] => (item.kind === "agent" ? [item, ...children(item.id)] : [item]))
      : [...group];
  const sorted = chatItems(layout, agents, channels);
  const chats = unreadFirst
    ? [
        ...byRecent(sorted.filter((chat) => unreadFirst.has(chat.id))),
        ...byRecent(sorted.filter((chat) => !unreadFirst.has(chat.id))),
      ]
    : recent
      ? byRecent(sorted)
      : sorted;
  if (!layout) return withChildren(aside ? chats.filter((chat) => !aside.has(chat.id)) : chats);
  const names = new Map(layout.sections.map((section) => [section.id, section.name]));
  const ordered = new Set(layout.order);
  const groups = new Map<string, MobileSidebarItem[]>();
  for (const chat of chats) {
    const assigned = layout.agentAssignments[chat.id];
    const sectionId = assigned && names.has(assigned) && ordered.has(assigned) ? assigned : SIDEBAR_UNASSIGNED_SECTION_ID;
    const group = groups.get(sectionId) ?? [];
    group.push(chat);
    groups.set(sectionId, group);
  }
  const parents = sidebarFolderParents(layout);
  const unassignedTitle =
    layout.sections.length > 0 ? UNASSIGNED_FOLDER_TITLE : t("mobile.workspace.section.agents");
  // The desktop draws the folders as a tree: each folder is followed by the folders in it. A flat `order` may put a
  // folder in a folder after other folders (a project placed in a folder), so build the tree order the same way.
  return sidebarFolderTreeOrder(layout.order, parents).flatMap((id) => {
    const ancestorIds = sidebarFolderAncestors(parents, id);
    if (ancestorIds.some((ancestorId) => collapsedSectionIds.has(ancestorId))) return [];
    const all = groups.get(id) ?? [];
    const group = aside ? all.filter((chat) => !aside.has(chat.id)) : all;
    const named = names.has(id);
    const custom = named && !isProjectSectionId(id);
    const title = named
      ? names.get(id)
      : id === SIDEBAR_UNASSIGNED_SECTION_ID
        ? unassignedTitle
        : undefined;
    if (title === undefined || (id === SIDEBAR_UNASSIGNED_SECTION_ID && group.length === 0)) return [];
    const parentId = parents.get(id);
    const depth = ancestorIds.length;
    const chatCount = layout.order.reduce(
      (total, otherId) =>
        otherId === id || sidebarFolderAncestors(parents, otherId).includes(id)
          ? total + (groups.get(otherId) ?? []).filter((chat) => !aside?.has(chat.id)).length
          : total,
      0,
    );
    const indented = (items: MobileSidebarItem[]): MobileSidebarItem[] =>
      depth === 0 ? items : items.map((item) => ({ ...item, depth }) as MobileSidebarItem);
    return [
      {
        kind: "section" as const,
        id,
        name: named ? sidebarFolderPath(layout, parents, id).join(" / ") : title,
        title,
        parentName: (parentId && names.get(parentId)) ?? null,
        ancestorIds,
        custom,
        empty: all.length === 0 && ![...parents.values()].includes(id),
        depth,
        chatCount,
        project: isProjectSectionId(id),
      },
      ...(collapsedSectionIds.has(id) ? [] : indented(withChildren(group))),
    ];
  });
}

export function mobileWaitingItems(
  layout: SidebarLayoutSnapshot | null,
  agents: MobileAgent[],
  children?: (agentId: string) => readonly MobileAgentChildItem[],
): MobileSidebarItem[] {
  if (agents.length === 0) return [];
  const positions = new Map(layout?.agentOrder.map((id, index) => [id, index]));
  const sorted = [...agents].sort(
    (a, b) => (positions.get(a.id) ?? positions.size) - (positions.get(b.id) ?? positions.size),
  );
  return [
    { kind: "waiting", id: "needs-you", count: sorted.length },
    ...sorted.flatMap((agent) => [{ kind: "agent" as const, id: agent.id, agent }, ...(children?.(agent.id) ?? [])]),
  ];
}

export function mobileUnreadItems(
  layout: SidebarLayoutSnapshot | null,
  agents: MobileAgent[],
  channels: ChannelSummary[],
): MobileSidebarItem[] {
  const chats = byRecent(chatItems(layout, agents, channels));
  if (chats.length === 0) return [];
  return [{ kind: "unread", id: "unread", count: chats.length }, ...chats];
}

/**
 * The place of one chat for its menu: its folder of the host or the project that holds it. `shown` is the layout of
 * the list (with the project folders and the places of group chats). A pinned chat is not in the list, so its menu
 * is the only place that tells its folder: it must not say "Unassigned" for a chat in a project.
 */
export function chatMenuPlace(
  host: SidebarLayoutSnapshot | null | undefined,
  shown: SidebarLayoutSnapshot | null | undefined,
  chatId: string,
): { sectionId: string; projectName: string | null } {
  const placed = shown?.agentAssignments[chatId];
  if (shown && placed && isProjectSectionId(placed) && shown.sections.some((section) => section.id === placed)) {
    const name = sidebarFolderPath(shown, sidebarFolderParents(shown), placed).join(" / ");
    if (name) return { sectionId: placed, projectName: name };
  }
  const assigned = host?.agentAssignments[chatId];
  return assigned !== undefined && host?.sections.some((section) => section.id === assigned)
    ? { sectionId: assigned, projectName: null }
    : { sectionId: SIDEBAR_UNASSIGNED_SECTION_ID, projectName: null };
}

export function moveSidebarChat(
  layout: SidebarLayoutSnapshot,
  action: Extract<SidebarLayoutAction, { type: "move-agent" }>,
): SidebarLayoutSnapshot {
  const agentOrder = layout.agentOrder.filter((id) => id !== action.agentId);
  const index = action.beforeAgentId === null ? -1 : agentOrder.indexOf(action.beforeAgentId);
  agentOrder.splice(index < 0 ? agentOrder.length : index, 0, action.agentId);
  const agentAssignments = { ...layout.agentAssignments };
  if (action.sectionId === null) delete agentAssignments[action.agentId];
  else agentAssignments[action.agentId] = action.sectionId;
  return { ...layout, agentAssignments, agentOrder };
}
