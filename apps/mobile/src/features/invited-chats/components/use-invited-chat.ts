import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useChannelList } from "@/features/channels/components/use-channels";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { invitedChatHost, invitedChatName, invitedChatPhase } from "../model/invited-chat";

export function useInvitedChat(serverId: string) {
  const { invitedChats } = useMobileWorkspaceActions();
  const server = useMobileWorkspaceSelector((current) => current.invitedServers.find((item) => item.id === serverId));
  const chat = useSyncExternalStore(
    invitedChats.subscribe,
    useCallback(() => invitedChats.get(serverId), [invitedChats, serverId]),
  );
  const channels = useChannelList(serverId);
  const channel = channels.find((item) => item.id === chat.view?.channelId) ?? channels[0];
  if (!server) return null;
  return {
    server,
    chat,
    channel,
    phase: invitedChatPhase(server, chat),
    host: invitedChatHost(chat),
    name: channel?.name ?? chat.view?.chatName ?? invitedChatName(server.name),
  };
}

export function useListedInvitedChats(): string[] {
  const { invitedChats } = useMobileWorkspaceActions();
  const servers = useMobileWorkspaceSelector((current) => current.invitedServers);
  const shown = useSyncExternalStore(
    invitedChats.subscribe,
    useCallback(
      () =>
        servers
          .filter((server) => invitedChats.get(server.id).failure !== "removed")
          .map((server) => server.id)
          .join("\n"),
      [invitedChats, servers],
    ),
  );
  return useMemo(() => (shown ? shown.split("\n") : []), [shown]);
}
