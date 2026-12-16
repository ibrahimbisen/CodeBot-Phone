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
  return { ...layout, sections: [...sections, ...serverSections], order, agentAssignments };
}

/** The desktop sidebar shows a thread that is not closed when it is running or when the user did not start it. */
export function sidebarThreads(tasks: readonly AgentTask[]): AgentTask[] {
  return tasks
    .filter((task) => task.state !== "closed" && (task.origin !== "user" || task.state === "running"))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}
