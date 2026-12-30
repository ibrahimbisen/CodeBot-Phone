import { REMOTE_DEV_SERVERS_ROUTES } from "@codebot/contracts/team-protocol/remote-dev-servers-v1";
import { REMOTE_TERMINALS_ROUTES } from "@codebot/contracts/team-protocol/remote-terminals-v1";
import { useQuery } from "@tanstack/react-query";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { type ServerRowState, serverRowState } from "@/features/workspace/model/server-row-state";
import { callHost, hostCallFailure } from "./host-calls";
import { type RemoteToolAccess, remoteToolAccess } from "./remote-tools-access";

const PROBE_FRESH_MS = 5 * 60_000;

interface RemoteTool {
  access: RemoteToolAccess;
  row: ServerRowState;
}

/** Each tool shows only when the host has it and this person may use it. An old host shows nothing. */
export function useRemoteToolsAccess(
  serverId: string,
  enabled = true,
): { connected: boolean; terminals: RemoteTool; devServers: RemoteTool } {
  const { remoteDesktopConnection } = useMobileWorkspaceActions();
  const scope = useQueryScope();
  const server = useMobileWorkspaceSelector((workspace) => workspace.servers.find((item) => item.id === serverId));
  const connected = server?.state === "online" && !server.reconnecting;
  const terminals = useMobileWorkspaceSelector((workspace) =>
    serverRowState(workspace, serverId, (checks) => checks.canUseRemoteTerminals(serverId)),
  );
  const devServers = useMobileWorkspaceSelector((workspace) =>
    serverRowState(workspace, serverId, (checks) => checks.canUseRemoteDevServers(serverId)),
  );
  const role = server?.role;
  const answer = useQuery({
    queryKey: ["remote-tools-access", ...scope, serverId],
    enabled: enabled && connected && role === "admin" && (terminals === "enabled" || devServers === "enabled"),
    retry: false,
    staleTime: PROBE_FRESH_MS,
    queryFn: async () => {
      const path = terminals === "enabled" ? REMOTE_TERMINALS_ROUTES.list : REMOTE_DEV_SERVERS_ROUTES.list;
      try {
        await callHost(remoteDesktopConnection(serverId), path, () => true);
        return "allowed" as const;
      } catch (error) {
        if (hostCallFailure(error) === "forbidden") return "forbidden" as const;
        throw error;
      }
    },
  });
  const tool = (row: ServerRowState): RemoteTool => {
    const access = remoteToolAccess({ supported: row !== "hidden", role, probe: answer.data ?? "unknown" });
    return { access, row: access === "allowed" ? row : "hidden" };
  };
  return { connected, terminals: tool(terminals), devServers: tool(devServers) };
}
