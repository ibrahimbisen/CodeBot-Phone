import type { LibraryFoldersSnapshot } from "@codebot/contracts/ipc";
import { useQuery } from "@tanstack/react-query";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import type { LivePage } from "@/features/live-pages/model/live-pages-wire";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";

const NO_FOLDERS: LibraryFoldersSnapshot = { revision: 0, folders: [], placement: {} };

export function useLivePages(serverId: string) {
  const available = useMobileWorkspaceSelector((workspace) => workspace.canUseLivePages(serverId));
  const { loadLivePages, loadLivePageFolders } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  const pages = useQuery({
    queryKey: queryKeys.serverLivePages(scope, serverId),
    enabled: available,
    retry: false,
    staleTime: 0,
    queryFn: () => loadLivePages(serverId),
  });
  // The folders are only a way to sort the pages: a folders file that does not load shows the pages without folders.
  const folders = useQuery({
    queryKey: queryKeys.serverLivePageFolders(scope, serverId),
    enabled: available,
    retry: false,
    staleTime: 0,
    queryFn: () => loadLivePageFolders(serverId),
  });
  return { available, pages, folders, snapshot: folders.data ?? NO_FOLDERS };
}

export function useLivePagePreview(serverId: string, page: LivePage) {
  const { loadLivePagePreview } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  return useQuery({
    queryKey: queryKeys.serverLivePagePreview(scope, serverId, page.path, page.version),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => loadLivePagePreview(page, serverId),
  });
}

export function useLivePageDocument(serverId: string, path: string) {
  const { loadLivePage } = useMobileWorkspaceActions();
  return useQuery({
    queryKey: ["server-live-page", serverId, path],
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => loadLivePage(path, serverId),
  });
}
