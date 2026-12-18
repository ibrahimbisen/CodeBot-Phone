import type { AgentTask, SidebarLayoutSnapshot, SidebarPlacements, SidebarSection } from "@codebot/contracts/ipc";
import { SIDEBAR_PEOPLE_SECTION_ID } from "@codebot/contracts/ipc";
import type { SidebarProject } from "./workspace-types";

const PROJECT_SECTION_PREFIX = "project:";

/** The section id of a project folder, the same as on the desktop. */
export function projectSectionId(projectId: string): string {
  return `${PROJECT_SECTION_PREFIX}${projectId}`;
}

/** A project folder is not a folder of the host: it cannot be renamed, moved or deleted from the agent list. */
export function isProjectSectionId(sectionId: string | null): boolean {
  return sectionId?.startsWith(PROJECT_SECTION_PREFIX) === true;
}

/** The key of the place of a server folder that the user put in a project. */
export function folderPlacementKey(sectionId: string): string {
  return `folder:${sectionId}`;
}

interface WaitingFolder {
  sectionId: string;
  beforeSectionId: string | null;
}

function insertBefore(order: string[], folder: WaitingFolder): void {
  const index = folder.beforeSectionId === null ? -1 : order.indexOf(folder.beforeSectionId);
  order.splice(index >= 0 ? index : order.length, 0, folder.sectionId);
}

const CHAT_PLACEMENT_PREFIX = "chat:";

/**
 * The place of a chat in a project (`chat:<chat id>`), kept with the person's places on the host. Copy of
 * `mergeChatPlacements` of the Mac app (src/renderer/src/features/sidebar/chat-project-placement.ts). A group chat with
 * a place shows in that project and the chats of the project follow the person's own order. A place in a project that
 * is gone or hidden is ignored. It is layout only and never grants access.
 */
function mergeChatPlacements(
  base: SidebarLayoutSnapshot,
  projectSectionIds: ReadonlySet<string>,
  channelIds: ReadonlySet<string>,
  placements: SidebarPlacements,
): SidebarLayoutSnapshot {
  const placed = new Map<string, { sectionId: string; beforeId: string | null }>();
  for (const [key, place] of Object.entries(placements)) {
    if (!key.startsWith(CHAT_PLACEMENT_PREFIX)) continue;
    if (!place?.parentId || !projectSectionIds.has(place.parentId)) continue;
    placed.set(key.slice(CHAT_PLACEMENT_PREFIX.length), { sectionId: place.parentId, beforeId: place.beforeSectionId });
  }
  if (placed.size === 0) return base;
  const assignments = { ...base.agentAssignments };
  for (const [chatId, place] of placed) {
    if (channelIds.has(chatId)) assignments[chatId] = place.sectionId;
  }
  const baseIndex = new Map(base.agentOrder.map((id, index) => [id, index]));
  const members = new Map<string, string[]>();
  for (const [chatId, sectionId] of Object.entries(assignments)) {
    if (!projectSectionIds.has(sectionId)) continue;
    members.set(sectionId, [...(members.get(sectionId) ?? []), chatId]);
  }
  const grouped = new Set<string>();
  const ordered: string[] = [];
  for (const [sectionId, ids] of members) {
    const rank = (id: string) => baseIndex.get(id) ?? Number.MAX_SAFE_INTEGER;
    const list = ids.filter((id) => placed.get(id)?.sectionId !== sectionId).sort((a, b) => rank(a) - rank(b));
    let waiting = ids.filter((id) => placed.get(id)?.sectionId === sectionId).sort((a, b) => rank(a) - rank(b));
    while (waiting.length > 0) {
      const ready = waiting.filter((id) => {
        const beforeId = placed.get(id)?.beforeId ?? null;
        return beforeId === null || list.includes(beforeId) || !waiting.includes(beforeId);
      });
      const batch = ready.length > 0 ? ready : waiting.slice(0, 1);
      for (const id of batch) {
        const beforeId = placed.get(id)?.beforeId ?? null;
        const at = beforeId === null ? -1 : list.indexOf(beforeId);
        list.splice(at >= 0 ? at : list.length, 0, id);
      }
      waiting = waiting.filter((id) => !batch.includes(id));
    }
    for (const id of list) grouped.add(id);
    ordered.push(...list);
  }
  return {
    ...base,
    agentAssignments: assignments,
    agentOrder: [...base.agentOrder.filter((id) => !grouped.has(id)), ...ordered],
  };
}

/**
 * The desktop shows each project as a folder and puts the agents of the project in it. This does the same with the
 * layout of the host. The host keeps the place of each project folder (its parent folder or project, and its position)
 * for each person (`sidebar-placements-v1`), so a project that you nested on the desktop is nested here too. A project
 * without a saved place goes at the top, after the people.
 */
export function withProjectFolders(
  layout: SidebarLayoutSnapshot | null,
  projects: readonly SidebarProject[],
  agentIds: readonly string[],
  placements: SidebarPlacements = {},
  channelIds: readonly string[] = [],
): SidebarLayoutSnapshot | null {
  if (!layout || projects.length === 0) return layout;
  const known = new Set(agentIds);
  const agentAssignments = { ...layout.agentAssignments };
  const serverSectionIds = new Set(layout.sections.map((section) => section.id));
  const shown = projects.filter((project) => !serverSectionIds.has(projectSectionId(project.id)));
  const projectSectionIds = new Set(shown.map((project) => projectSectionId(project.id)));
  const parentOf = (sectionId: string, parentId: string | null | undefined) =>
    parentId && parentId !== sectionId && (serverSectionIds.has(parentId) || projectSectionIds.has(parentId))
      ? parentId
      : null;
  const order = [...layout.order];
  const sections: SidebarSection[] = [];
  const unplaced: string[] = [];
  let waiting: WaitingFolder[] = [];
  for (const project of shown) {
    const sectionId = projectSectionId(project.id);
    const placement = placements[project.id];
    const parentId = parentOf(sectionId, placement?.parentId);
    sections.push(parentId ? { id: sectionId, name: project.name, parentId } : { id: sectionId, name: project.name });
    if (placement) waiting.push({ sectionId, beforeSectionId: placement.beforeSectionId });
    else unplaced.push(sectionId);
    for (const agentId of project.agentIds) if (known.has(agentId)) agentAssignments[agentId] = sectionId;
  }
  const serverSections = layout.sections.map((section) => {
    const placement = placements[folderPlacementKey(section.id)];
    const parentId = placement?.parentId;
    if (!placement || !parentId || !projectSectionIds.has(parentId)) return section;
    const at = order.indexOf(section.id);
    if (at >= 0) order.splice(at, 1);
    waiting.push({ sectionId: section.id, beforeSectionId: placement.beforeSectionId });
    return { ...section, parentId };
  });
  order.splice(order[0] === SIDEBAR_PEOPLE_SECTION_ID ? 1 : 0, 0, ...unplaced);
  while (waiting.length > 0) {
    const ready = waiting.filter((folder) => folder.beforeSectionId === null || order.includes(folder.beforeSectionId));
    const batch = ready.length > 0 ? ready : waiting.slice(0, 1);
    for (const folder of batch) insertBefore(order, folder);
    waiting = waiting.filter((folder) => !batch.includes(folder));
  }
  return mergeChatPlacements(
    { ...layout, sections: [...sections, ...serverSections], order, agentAssignments },
    projectSectionIds,
    new Set(channelIds),
    placements,
  );
}

/** The desktop sidebar shows a thread under its agent only while the agent works in it (commit 5e12b87b7). */
export function sidebarThreads(tasks: readonly AgentTask[]): AgentTask[] {
  return tasks
    .filter((task) => task.state === "running")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}
