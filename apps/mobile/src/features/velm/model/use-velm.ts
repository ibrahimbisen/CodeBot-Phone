import { useQuery } from "@tanstack/react-query";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";

/** The host sends no Velm events, so the list asks again at this interval while the screen is open. */
const REFRESH_MS = 15_000;

export function useVelmBoards(serverId: string) {
  const available = useMobileWorkspaceSelector((workspace) => workspace.canUseVelm(serverId));
  const { loadVelmBoards } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  const boards = useQuery({
    queryKey: queryKeys.serverVelmBoards(scope, serverId),
    enabled: available,
    retry: false,
    staleTime: 0,
    refetchInterval: REFRESH_MS,
    queryFn: () => loadVelmBoards(serverId),
  });
  return { available, boards };
}

export function useVelmBoardPicture(serverId: string, id: string) {
  const { loadVelmBoard } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  return useQuery({
    queryKey: queryKeys.serverVelmBoard(scope, serverId, id),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => loadVelmBoard(id, serverId),
  });
}
