import { coordinatorText } from "@codebot/contracts/coordinator-text";
import { markdownPreviewText } from "@codebot/contracts/markdown-preview-text";
import { router } from "expo-router";
import { Typography } from "heroui-native";
import { memo } from "react";
import { View } from "react-native";
import { AvatarRing, RowTint } from "@/features/agents/components/chat-avatar-mark";
import { ChatLinkPressable } from "@/features/agents/components/chat-link-pressable";
import { useChatRowBackground } from "@/features/agents/components/chat-list-pane-context";
import { CHAT_ROW_AVATAR_SIZE, ChatRowHeading, ChatRowTime } from "@/features/agents/components/chat-row";
import { useRowClock } from "@/features/workspace/components/use-chat-attention";
import { unreadTimeLabel } from "@/features/workspace/model/chat-attention";
import { formatUpdatedAt } from "@/shared/lib/format-updated-at";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";
import { HostedChatLogo } from "./hosted-chat-logo";
import { useInvitedChat } from "./use-invited-chat";

export const InvitedChatRow = memo(function InvitedChatRow({ serverId }: { serverId: string }) {
  const { t, format, sourceText } = useText();
  const invited = useInvitedChat(serverId);
  const rowBackground = useChatRowBackground(serverId);
  const now = useRowClock((invited?.channel?.unreadCount ?? 0) > 0);
  if (!invited) return null;
  const { channel, host, name, phase } = invited;
  const offline = phase === "offline" || phase === "silent";
  const unread = (channel?.unreadCount ?? 0) > 0;
  const hostName = host?.name ?? t("guest-chat.hostFallback");
  const preview = offline
    ? t("guest-chat.row.offline", { host: hostName })
    : phase === "update"
      ? t("guest-chat.update.title")
      : channel?.lastMessage
        ? markdownPreviewText(coordinatorText(channel.lastMessage.author, channel.lastMessage.text, sourceText))
        : phase === "waiting"
          ? t("guest-chat.waiting.title", { host: hostName })
          : phase === "failed"
            ? t("guest-chat.failed.title")
            : host
              ? t("guest-chat.row.preview", { host: host.name })
              : t("guest-chat.connecting");
  const label = [
    t("guest-chat.row.label", { name, host: hostName }),
    unread ? t("mobile.channel.list.unread", { count: channel?.unreadCount ?? 0 }) : null,
    offline ? preview : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <ChatLinkPressable
      chatId={serverId}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="w-full"
      onPress={() => router.push({ pathname: "/invited-chat/[serverId]", params: { serverId } })}
    >
      {({ pressed }) => (
        <View
          className="min-h-17 w-full flex-row items-center gap-3.5 py-1"
          style={{ backgroundColor: rowBackground, opacity: pressed ? 0.58 : 1, paddingLeft: 15, paddingRight: 24 }}
        >
          {unread ? <RowTint tone="unread" /> : null}
          <View style={{ width: CHAT_ROW_AVATAR_SIZE, height: CHAT_ROW_AVATAR_SIZE }}>
            <View style={unread ? { transform: [{ scale: 0.86 }] } : undefined}>
              <HostedChatLogo
                id={channel?.id ?? invited.chat.view?.channelId ?? serverId}
                name={name}
                icon={channel?.icon}
                imageUrl={channel?.imageUrl}
                host={host}
                size={CHAT_ROW_AVATAR_SIZE}
                serverId={serverId}
                ringColor={rowBackground}
                disconnected={offline}
              />
            </View>
            {unread ? <AvatarRing size={CHAT_ROW_AVATAR_SIZE} ring="unread" /> : null}
          </View>
          <View className="min-w-0 flex-1 gap-0.5" style={offline ? { opacity: 0.6 } : undefined}>
            <ChatRowHeading
              name={name}
              title={host ? t("mobile.channel.guest.host", { name: host.name }) : ""}
              quiet={!unread}
              trailing={
                channel?.lastMessage ? (
                  <ChatRowTime
                    label={
                      (unread ? unreadTimeLabel(channel.lastMessage.at, now) : null) ??
                      formatUpdatedAt(channel.lastMessage.at, format)
                    }
                    unread={unread}
                  />
                ) : null
              }
            />
            <Typography.Paragraph className="text-text-secondary" numberOfLines={1} style={typeScale.chatDetail}>
              {preview}
            </Typography.Paragraph>
          </View>
        </View>
      )}
    </ChatLinkPressable>
  );
});
