import { EMPTY_PEOPLE_DIRECTORY } from "@codebot/contracts/chat-invitations";
import { useQuery } from "@tanstack/react-query";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import { useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";

export function usePeopleDirectory(enabled: boolean) {
  const { invitationService } = useMobileWorkspaceActions();
  const query = useQuery({
    queryKey: queryKeys.peopleDirectory(useQueryScope()),
    enabled,
    retry: false,
    staleTime: 0,
    queryFn: () => invitationService.directory(),
  });
  return {
    people: (query.data ?? EMPTY_PEOPLE_DIRECTORY).people,
    loading: enabled && query.isPending,
    error: query.error,
    retry: () => void query.refetch(),
  };
}
