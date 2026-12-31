import * as Crypto from "expo-crypto";
import { useEffect, useMemo } from "react";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { currentText } from "@/shared/lib/text";
import { useAppForeground } from "@/shared/lib/use-app-foreground";
import { terminalSessions } from "../model/terminal-sessions";

const SEPARATOR = "\n";

/** Keeps the open terminals for the signed-in account, so that a terminal continues when its screen closes. */
export function TerminalSessionsHost() {
  const { remoteDesktopConnection } = useMobileWorkspaceActions();
  const foreground = useAppForeground();
  const online = useMobileWorkspaceSelector((workspace) =>
    workspace.servers
      .filter((server) => server.state === "online" && !server.reconnecting)
      .map((server) => server.id)
      .join(SEPARATOR),
  );
  const onlineIds = useMemo(() => new Set(online.split(SEPARATOR)), [online]);
  useEffect(() => {
    terminalSessions.connect({
      connection: remoteDesktopConnection,
      createKey: () => Crypto.randomUUID(),
      gapText: () => currentText().t("mobile.remoteTools.terminal.gap"),
    });
  }, [remoteDesktopConnection]);
  useEffect(() => terminalSessions.setOnline(onlineIds), [onlineIds]);
  useEffect(() => terminalSessions.setForeground(foreground), [foreground]);
  useEffect(() => () => terminalSessions.clear(), []);
  return null;
}
