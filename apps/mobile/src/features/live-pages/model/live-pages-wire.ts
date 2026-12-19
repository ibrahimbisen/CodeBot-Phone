import {
  type LibraryFolder,
  type LibraryFoldersSnapshot,
  type LivePage,
  type LivePagePreview,
  type LivePagesList,
  normalizeLibraryFolders,
  parseLivePageFoldersFile,
  parseLivePagePreview,
  parseLivePagesList,
} from "@codebot/contracts/ipc";
import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";

export type { LivePage, LivePagePreview, LivePagesList };

/** The owner of the folders that the desktop saves in the Cloud Sync file. */
export const LIVE_PAGE_FOLDER_OWNER = "live-pages";

export interface LivePageDocument {
  kind: "app" | "doc";
  html: string;
}

function invalid(): never {
  throw new Error("Invalid Live Pages answer.");
}

export function decodeLivePagesList(value: unknown): LivePagesList {
  return parseLivePagesList(value) ?? invalid();
}

export function decodeLivePagePreview(value: unknown): LivePagePreview {
  return parseLivePagePreview(value) ?? invalid();
}

export function decodeLivePageDocument(value: unknown): LivePageDocument {
  if (!isDynamicRecord(value) || !isString(value.html) || (value.kind !== "app" && value.kind !== "doc")) invalid();
  return { kind: value.kind, html: value.html };
}

/** The folders of the Cloud Sync file `/.codebot-live-page-folders.json` (no file: no folders). */
export function decodeLivePageFolders(value: unknown): LibraryFoldersSnapshot {
  const file = parseLivePageFoldersFile(value) ?? invalid();
  if (file.text === null) return { revision: 0, folders: [], placement: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(file.text);
  } catch {
    return invalid();
  }
  if (!isDynamicRecord(parsed)) return invalid();
  const folders: LibraryFolder[] = [];
  if (Array.isArray(parsed.folders)) {
    for (const item of parsed.folders) {
      if (!isDynamicRecord(item) || !isString(item.id) || !isString(item.name)) continue;
      const id = item.id.trim();
      const name = item.name.trim();
      if (id === "" || name === "") continue;
      const parentId = isString(item.parentId) && item.parentId.trim() !== "" ? item.parentId.trim() : undefined;
      folders.push(
        parentId === undefined
          ? { id, agentId: LIVE_PAGE_FOLDER_OWNER, name }
          : { id, agentId: LIVE_PAGE_FOLDER_OWNER, name, parentId },
      );
    }
  }
  const placement: Record<string, string> = {};
  if (isDynamicRecord(parsed.placement)) {
    for (const [path, folderId] of Object.entries(parsed.placement)) {
      if (path !== "" && isString(folderId) && folderId !== "") placement[path] = folderId;
    }
  }
  return normalizeLibraryFolders({ revision: 0, folders, placement });
}

/** The pages of one place (`null` is the top), then the folders directly in it. */
export function livePagesIn(
  pages: readonly LivePage[],
  snapshot: LibraryFoldersSnapshot,
  folderId: string | null,
): { folders: LibraryFolder[]; pages: LivePage[] } {
  const known = new Set(snapshot.folders.map((folder) => folder.id));
  const placeOf = (page: LivePage): string | null => {
    const id = snapshot.placement[page.path];
    return id !== undefined && known.has(id) ? id : null;
  };
  return {
    folders: snapshot.folders.filter((folder) => (folder.parentId ?? null) === folderId),
    pages: pages.filter((page) => placeOf(page) === folderId),
  };
}

export function newestFirst(pages: readonly LivePage[]): LivePage[] {
  return [...pages].sort((a, b) => b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name));
}

export function searchLivePages(pages: readonly LivePage[], search: string): LivePage[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return [...pages];
  return pages.filter(
    (page) => page.name.toLowerCase().includes(wanted) || (!page.mine && page.ownerName.toLowerCase().includes(wanted)),
  );
}

/** The route of the Live Pages list. A folder is its own screen on the stack, so back goes up one step. */
export function livePagesRoute(serverId: string, folderId: string | null) {
  return {
    pathname: "/server-live-pages" as const,
    params: folderId === null ? { serverId } : { serverId, folderId },
  };
}
