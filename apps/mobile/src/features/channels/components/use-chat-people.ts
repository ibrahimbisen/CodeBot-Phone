import type { ChannelPerson } from "@codebot/contracts/ipc";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useChannels } from "@/features/channels/components/use-channels";
import { createChatPeople } from "@/features/invitations/model/chat-people";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";

const NO_PEOPLE: readonly ChannelPerson[] = [];

export function useChatPeople(serverId: string, channelId: string) {
  const { chatPeoplePort } = useMobileWorkspaceActions();
  const { channels, store } = useChannels(serverId);
  const channel = channels.find((item) => item.id === channelId);
  const server = useMobileWorkspaceSelector((current) => current.servers.find((item) => item.id === serverId));
  const admin = useMobileWorkspaceSelector((current) => current.canManageChannelPeople(serverId));
  const mayManage = admin && channel !== undefined && !channel.archived;
  const model = useMemo(() => {
    const port = chatPeoplePort(serverId, channelId);
    return createChatPeople({
      channelId,
      // A member without the right to invite gets the names only.
      port: mayManage ? port : { people: port.people, setPeople: port.setPeople },
      current: () => store.get(serverId).channels.find((item) => item.id === channelId)?.people ?? NO_PEOPLE,
      refreshChat: () => store.refresh(serverId),
    });
  }, [chatPeoplePort, serverId, channelId, mayManage, store]);
  const snapshot = useSyncExternalStore(model.subscribe, model.snapshot);
  useFocusEffect(
    useCallback(() => {
      void model.load();
    }, [model]),
  );
  return {
    model,
    snapshot,
    server,
    channel,
    people: channel?.people ?? NO_PEOPLE,
    canManage: mayManage && snapshot.canManage,
  };
}
