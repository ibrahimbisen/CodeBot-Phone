import type { DevServer } from "@codebot/contracts/ipc";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { useBrowserFeature } from "@/features/browser/components/use-browser-feature";
import { NO_AGENT_ID } from "@/features/browser/model/browser-tabs";
import {
  useMobileWorkspaceReader,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { devServerCalls } from "./dev-server-calls";
import { hostFailureText } from "./terminal-status";

/** Opens the page of a dev server in the browser of the server, and shows that browser on the phone. */
export function useOpenDevServer(serverId: string, chatAgentId: string | undefined) {
  const { t } = useText();
  const workspace = useMobileWorkspaceReader();
  const browserAllowed = useBrowserFeature();
  const browserView = useMobileWorkspaceSelector((current) => current.browserViewSupport(serverId).view);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  const open = async (server: DevServer, port: number) => {
    if (pending.current) return;
    pending.current = true;
    setOpening(server.id);
    setError(null);
    try {
      const { agents, conversationStore, remoteDesktopConnection } = workspace();
      const agentId = [chatAgentId, server.agentId].find((id) =>
        agents.some((agent) => agent.id === id && agent.serverId === serverId),
      );
      const threadId = agentId ? conversationStore.get(agentId)?.threadId : null;
      const tabId = await devServerCalls(remoteDesktopConnection(serverId)).open({
        id: server.id,
        port,
        ...(agentId ? { agentId } : {}),
        ...(threadId ? { threadId } : {}),
      });
      router.push({
        pathname: "/browser/[agentId]",
        params: { agentId: agentId ?? NO_AGENT_ID, serverId, tabId, name: server.name },
      });
    } catch (failure) {
      void haptics.notification("error");
      setError(
        hostFailureText(failure, t, {
          offline: t("mobile.remoteTools.devServers.offline"),
          failed: t("mobile.remoteTools.devServers.openFailed"),
        }),
      );
    } finally {
      pending.current = false;
      setOpening(null);
    }
  };
  return { canOpen: browserAllowed && browserView, open, opening, error };
}
