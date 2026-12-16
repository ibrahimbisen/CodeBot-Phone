import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";
import { velmRefreshDelay } from "./velm-wire";

export function useVelmBoards(serverId: string) {
  const available = useMobileWorkspaceSelector((workspace) => workspace.canUseVelm(serverId));
  const { loadVelmBoards } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  const visible = useIsFocused();
  const boards = useQuery({
    queryKey: queryKeys.serverVelmBoards(scope, serverId),
    enabled: available,
    retry: false,
    staleTime: 0,
    // Only while the screen is visible, and slower after each error.
    refetchInterval: (query) => velmRefreshDelay(visible, query.state.fetchFailureCount),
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
