import type { AgentTask, SidebarLayoutSnapshot, SidebarSection } from "@codebot/contracts/ipc";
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

/**
 * The desktop shows each project as a folder and puts the agents of the project in it. This does the same with the
 * layout of the host. The desktop keeps the place of a project folder (its parent folder and its position) only on
 * that computer, so here a project folder goes at the top, after the people, like a project without a saved place.
 */
export function withProjectFolders(
  layout: SidebarLayoutSnapshot | null,
  projects: readonly SidebarProject[],
  agentIds: readonly string[],
): SidebarLayoutSnapshot | null {
  if (!layout || projects.length === 0) return layout;
  const known = new Set(agentIds);
  const agentAssignments = { ...layout.agentAssignments };
  const sections: SidebarSection[] = [];
  const projectIds: string[] = [];
  for (const project of projects) {
    const sectionId = projectSectionId(project.id);
    if (layout.sections.some((section) => section.id === sectionId)) continue;
    sections.push({ id: sectionId, name: project.name });
    projectIds.push(sectionId);
    for (const agentId of project.agentIds) if (known.has(agentId)) agentAssignments[agentId] = sectionId;
  }
  const order = [...layout.order];
  order.splice(order[0] === SIDEBAR_PEOPLE_SECTION_ID ? 1 : 0, 0, ...projectIds);
  return { ...layout, sections: [...sections, ...layout.sections], order, agentAssignments };
}

/** The desktop sidebar shows a thread that is not closed when it is running or when the user did not start it. */
export function sidebarThreads(tasks: readonly AgentTask[]): AgentTask[] {
  return tasks
    .filter((task) => task.state !== "closed" && (task.origin !== "user" || task.state === "running"))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}
