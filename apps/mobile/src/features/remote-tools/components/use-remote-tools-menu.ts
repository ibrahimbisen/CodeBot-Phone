import { router } from "expo-router";
import { useMobileWorkspaceSelector } from "@/features/workspace/context/mobile-workspace-context";
import type { MenuAction } from "@/shared/components/menu-view";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { useRemoteToolsAccess } from "../model/use-remote-tools-access";

const TERMINAL = "remote-terminal";
const DEV_SERVERS = "remote-dev-servers";

interface RemoteToolsMenu {
  actions: MenuAction[];
  run: (id: string) => void;
}

function useFolderMenu(
  serverId: string,
  folder: string | null,
  devServerParams: { folder?: string; agentId?: string },
): RemoteToolsMenu {
  const { t } = useText();
  const { terminals, devServers } = useRemoteToolsAccess(serverId, folder !== null);
  return {
    actions:
      folder === null
        ? []
        : [
            ...(terminals.row === "enabled"
              ? [{ id: TERMINAL, title: t("mobile.remoteTools.terminal.open"), image: "terminal" as const }]
              : []),
            ...(devServers.row === "enabled"
              ? [{ id: DEV_SERVERS, title: t("mobile.remoteTools.devServers.title"), image: "macwindow" as const }]
              : []),
          ],
    run: (id) => {
      if (folder === null || (id !== TERMINAL && id !== DEV_SERVERS)) return;
      void haptics.impact("soft");
      if (id === TERMINAL)
        router.push({ pathname: "/server-terminal", params: { serverId, ...(folder ? { cwd: folder } : {}) } });
      else router.push({ pathname: "/server-dev-servers", params: { serverId, ...devServerParams } });
    },
  };
}

/** The terminal and the dev servers in the menu of a chat. They open in the folder of the agent. */
export function useRemoteToolsMenu(serverId: string, chat: { agentId: string } | null): RemoteToolsMenu {
  const folder = useMobileWorkspaceSelector((workspace) =>
    chat
      ? (workspace.agents.find((agent) => agent.id === chat.agentId && agent.serverId === serverId)?.workspacePath ??
        "")
      : null,
  );
  return useFolderMenu(serverId, folder, {
    ...(folder ? { folder } : {}),
    ...(chat ? { agentId: chat.agentId } : {}),
  });
}

/** The same tools in the menu of a project of the agent list. */
export function useProjectToolsMenu(serverId: string, folder: string | null): RemoteToolsMenu {
  return useFolderMenu(serverId, folder, folder ? { folder } : {});
}
