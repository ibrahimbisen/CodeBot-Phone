import type { DevServer } from "@codebot/contracts/ipc";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useQueryScope } from "@/features/auth/context/mobile-session-context";
import { useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { useAppForeground } from "@/shared/lib/use-app-foreground";
import { useScreenFocusedWhile } from "@/shared/lib/use-screen-focused-while";
import { type DevServerCalls, devServerCalls } from "./dev-server-calls";
import { useRemoteToolsAccess } from "./use-remote-tools-access";

const LIST_PAUSE_MS = 4_000;
const OUTPUT_PAUSE_MS = 3_000;

function useCalls(serverId: string): () => DevServerCalls {
  const { remoteDesktopConnection } = useMobileWorkspaceActions();
  return useMemo(() => () => devServerCalls(remoteDesktopConnection(serverId)), [remoteDesktopConnection, serverId]);
}

/** The list asks again while its screen is open, and stops when the screen or the app leaves. */
export function useDevServers(serverId: string) {
  const { connected, devServers } = useRemoteToolsAccess(serverId);
  const { access } = devServers;
  const calls = useCalls(serverId);
  const client = useQueryClient();
  const scope = useQueryScope();
  const focused = useScreenFocusedWhile(true);
  const foreground = useAppForeground();
  const watching = connected && access === "allowed" && focused && foreground;
  const queryKey = ["remote-dev-servers", ...scope, serverId];
  const list = useQuery({
    queryKey,
    enabled: watching,
    retry: false,
    staleTime: 0,
    refetchInterval: LIST_PAUSE_MS,
    queryFn: () => calls().list(),
  });
  return {
    access,
    connected,
    watching,
    calls,
    list,
    /** Puts the answer of a request in the list, so that the screen does not wait for the next list. */
    changed: (server: DevServer) =>
      client.setQueryData<DevServer[]>(queryKey, (before) => [
        ...(before ?? []).filter((item) => item.id !== server.id),
        server,
      ]),
    removed: (id: string) =>
      client.setQueryData<DevServer[]>(queryKey, (before) => before?.filter((item) => item.id !== id)),
  };
}

/** The output stays in memory only while the screen shows it. */
export function useDevServerOutput(serverId: string, id: string, enabled: boolean, active: boolean) {
  const calls = useCalls(serverId);
  const scope = useQueryScope();
  return useQuery({
    queryKey: ["remote-dev-server-output", ...scope, serverId, id],
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: active ? OUTPUT_PAUSE_MS : false,
    queryFn: () => calls().logs(id),
  });
}

export function useSavedScripts(serverId: string, folder: string, enabled: boolean) {
  const calls = useCalls(serverId);
  const scope = useQueryScope();
  return useQuery({
    queryKey: ["remote-dev-server-scripts", ...scope, serverId, folder],
    enabled: enabled && folder !== "",
    retry: false,
    staleTime: 0,
    queryFn: () => calls().scripts(folder),
  });
}
