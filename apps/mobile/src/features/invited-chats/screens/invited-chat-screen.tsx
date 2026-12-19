import type { ChannelAgentState, ChannelMessage } from "@codebot/contracts/ipc";
import { sourceText as englishText } from "@codebot/i18n/source";
import { Stack, useLocalSearchParams } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import Clock from "lucide-react-native/icons/clock-3";
import MessageCircle from "lucide-react-native/icons/message-circle";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { useChannel } from "@/features/channels/components/use-channels";
import { ChannelChat } from "@/features/channels/screens/channel-chat-screen";
import { useLeaveChat } from "@/features/chat/components/use-leave-chat";
import type { HostedChatParts } from "@/features/chat/model/chat-target";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { showsOnline } from "@/features/workspace/model/server-status";
import type { MenuAction } from "@/shared/components/menu-view";
import { haptics } from "@/shared/lib/haptics";
import { currentText, useText } from "@/shared/lib/text";
import { InvitedChatAccessory } from "../components/invited-chat-accessory";
import { useInvitedChat } from "../components/use-invited-chat";
import { invitedAgentActivities, invitedAgents } from "../model/invited-agent";
import type { InvitedChatPhase } from "../model/invited-chat";

const RECONNECT_MS = 30_000;
const NO_STATES: readonly ChannelAgentState[] = [];
const NO_MESSAGES: readonly ChannelMessage[] = [];

type Invited = NonNullable<ReturnType<typeof useInvitedChat>>;

function useLeaveInvitedChat(serverId: string, name: string) {
  const { leaveInvitedChat } = useMobileWorkspaceActions();
  const closeScreen = useLeaveChat();
  const [leaving, setLeaving] = useState(false);
  const leave = (failed: "guest-chat.leave.failed" | "guest-chat.removed.failed") => {
    if (leaving) return;
    setLeaving(true);
    leaveInvitedChat(serverId).then(closeScreen, () => {
      setLeaving(false);
      void haptics.notification("error");
      Alert.alert(currentText().t(failed));
    });
  };
  const ask = () => {
    const { t } = currentText();
    Alert.alert(t("guest-chat.leave.title", { name }), t("guest-chat.leave.description"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("guest-chat.leave.confirm"),
        style: "destructive",
        onPress: () => leave("guest-chat.leave.failed"),
      },
    ]);
  };
  return { leaving, ask, takeOut: () => leave("guest-chat.removed.failed") };
}

export function InvitedChatScreen() {
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  return <InvitedChat key={serverId} serverId={serverId} />;
}

function InvitedChat({ serverId }: { serverId: string }) {
  const invited = useInvitedChat(serverId);
  const loading = useMobileWorkspaceSelector((current) => current.serverDirectoryState === "loading");
  const reconnectServer = useMobileWorkspaceSelector((current) => current.reconnectServer);
  const offline = invited?.phase === "offline";
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(() => void reconnectServer(serverId).catch(() => undefined), RECONNECT_MS);
    return () => clearInterval(timer);
  }, [offline, reconnectServer, serverId]);
  if (!invited) return <InvitedChatNotice serverId={serverId} phase={loading ? "connecting" : "removed"} name="" />;
  const { chat, channel, phase, host } = invited;
  const channelId = chat.view?.channelId;
  if (channelId && channel && (phase === "ready" || phase === "offline" || phase === "connecting"))
    return <OpenInvitedChat serverId={serverId} channelId={channelId} invited={invited} />;
  return <InvitedChatNotice serverId={serverId} phase={phase} name={invited.name} hostName={host?.name} />;
}

function OpenInvitedChat({
  serverId,
  channelId,
  invited,
}: {
  serverId: string;
  channelId: string;
  invited: Invited;
}) {
  const { t } = useText();
  const { server, chat, host, name, phase } = invited;
  const { page } = useChannel(serverId, channelId);
  const online = showsOnline(server);
  const states = online ? (page?.agentStates ?? NO_STATES) : NO_STATES;
  const messages = page?.messages ?? NO_MESSAGES;
  const { view, people, typing } = chat;
  const agents = useMemo(() => invitedAgents(serverId, view, messages, states), [serverId, view, messages, states]);
  const activities = useMemo(() => invitedAgentActivities(states), [states]);
  const { ask } = useLeaveInvitedChat(serverId, name);
  const hostName = host?.name ?? t("guest-chat.hostFallback");
  const selfId = view?.memberId ?? null;
  const peopleIds = page?.channel.people ?? invited.channel?.people ?? [];
  const names = new Map(people.map((person) => [person.memberId, person.name]));
  for (const { author } of messages)
    if (author.kind === "member" && !names.has(author.id)) names.set(author.id, author.name);
  const nameOf = (memberId: string) => names.get(memberId) ?? t("mobile.chat.speaker.memberFallback");
  const chatOf = t("chat-invitations.chat.header", { name: hostName.split(" ")[0] || hostName });
  const menu: MenuAction[] = [
    {
      id: "people",
      title: t("guest-chat.people.title"),
      image: "person.2",
      subactions: peopleIds.map(({ memberId }) => ({
        id: `person:${memberId}`,
        title: memberId === selfId ? t("mobile.channel.guest.you") : nameOf(memberId),
        ...(memberId === host?.memberId ? { subtitle: t("mobile.channel.guest.hostRole") } : {}),
      })),
    },
    {
      id: "leave",
      title: t("guest-chat.rail.leave"),
      image: "rectangle.portrait.and.arrow.right",
      attributes: { destructive: true },
    },
  ];
  const parts: HostedChatParts = {
    host,
    subtitle: peopleIds.length
      ? t("mobile.channel.guest.header", {
          chat: chatOf,
          people: t("mobile.channel.guest.people", { count: peopleIds.length }),
        })
      : chatOf,
    menu: {
      label: t("guest-chat.rail.actions"),
      actions: menu.filter((action) => action.id !== "people" || peopleIds.length > 0),
      onPressAction: (id) => {
        if (id === "leave") ask();
      },
    },
    accessory: (
      <InvitedChatAccessory
        serverId={serverId}
        channelId={channelId}
        hostName={hostName}
        offline={phase === "offline"}
        connecting={phase === "connecting"}
        typingNames={typing.filter((memberId) => memberId !== selfId).map(nameOf)}
        states={states}
        agentHint={
          agents.mentionable.length > 0 && page !== undefined && !messages.some(({ author }) => author.kind === "agent")
        }
      />
    ),
  };
  return (
    <ChannelChat
      channelId={channelId}
      serverId={serverId}
      questionAgentId={null}
      guest={{ memberId: selfId, agents: agents.shown, mentionable: agents.mentionable, activities, parts }}
    />
  );
}

function InvitedChatNotice({
  serverId,
  phase,
  name,
  hostName,
}: {
  serverId: string;
  phase: InvitedChatPhase;
  name: string;
  hostName?: string;
}) {
  const { t, sourceText } = useText();
  const muted = String(useThemeColor("muted"));
  const reconnectServer = useMobileWorkspaceSelector((current) => current.reconnectServer);
  const closeScreen = useLeaveChat();
  const { leaving, takeOut } = useLeaveInvitedChat(serverId, name);
  const host = hostName ?? t("guest-chat.hostFallback");
  const connecting = phase === "connecting" || phase === "ready";
  const Icon = phase === "offline" || phase === "silent" ? WifiOff : phase === "waiting" ? Clock : MessageCircle;
  const text: { title: string; body?: string } = connecting
    ? { title: t("guest-chat.connecting") }
    : phase === "offline"
      ? { title: t("guest-chat.offline.title", { host }), body: t("guest-chat.offline.body") }
      : phase === "silent"
        ? { title: t("guest-chat.silent.title", { host }), body: t("guest-chat.silent.body") }
        : phase === "waiting"
          ? { title: t("guest-chat.waiting.title", { host }), body: t("guest-chat.waiting.body") }
          : phase === "removed"
            ? { title: t("guest-chat.removed.title") }
            : phase === "update"
              ? { title: t("guest-chat.update.title"), body: sourceText(englishText("error.chat.guestAppUpdate")) }
              : { title: t("guest-chat.failed.title"), body: t("guest-chat.failed.body") };
  return (
    <View className="flex-1 items-center justify-center gap-5 bg-background px-8">
      <Stack.Screen options={{ title: name }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="chevron.backward"
          accessibilityLabel={t("common.back")}
          onPress={() => closeScreen()}
        />
      </Stack.Toolbar>
      {connecting ? (
        <ActivityIndicator color={muted} />
      ) : (
        <View className="size-16 items-center justify-center rounded-3xl bg-control">
          <Icon color={muted} size={28} strokeWidth={1.6} />
        </View>
      )}
      <View className="items-center gap-1.5" accessibilityLiveRegion="polite">
        <Typography.Heading type="h4" align="center">
          {text.title}
        </Typography.Heading>
        {text.body ? (
          <Typography.Paragraph align="center" className="text-text-secondary">
            {text.body}
          </Typography.Paragraph>
        ) : null}
      </View>
      {connecting || phase === "update" ? null : phase === "removed" ? (
        <Button size="md" variant="secondary" isDisabled={leaving} onPress={takeOut}>
          <Button.Label>{t("guest-chat.removed.button")}</Button.Label>
        </Button>
      ) : (
        <Button
          size="md"
          variant="secondary"
          onPress={() => void reconnectServer(serverId).catch(() => undefined)}
        >
          <Button.Label>{t("common.tryAgain")}</Button.Label>
        </Button>
      )}
    </View>
  );
}
